// Minimal Monid REST client: discover -> inspect -> run (with polling),
// plus a record/replay cache so a demo run can be replayed offline.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const BASE = process.env.MONID_BASE_URL ?? "https://api.monid.ai";
const TERMINAL = ["COMPLETED", "FAILED", "BLOCKED", "STOPPED", "TIMED_OUT"];

export type JsonSchema = {
  type?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  description?: string;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  items?: JsonSchema;
};

export type Inspected = {
  provider: string;
  endpoint: string;
  description?: string;
  input?: { pathParams?: JsonSchema; queryParams?: JsonSchema; body?: JsonSchema };
  price?: { type: string; amount?: { value: number } };
  notes?: string[];
};

export type ClientOptions = {
  apiKey?: string;
  cacheDir: string;
  mode: "live" | "record" | "replay";
};

export class MonidError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function createClient(opts: ClientOptions) {
  const runsDir = join(opts.cacheDir, "runs");
  let calls = 0;      // live runs sent to Monid (what the free quota counts)
  let requested = 0;  // every run the recipe made, including ones answered from saved responses

  async function api(method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
    if (!opts.apiKey) throw new MonidError("MONID_API_KEY is not set (see .env.example)", 401);
    const res = await fetch(BASE + path, {
      method,
      headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    const text = await res.text();
    let data: any;
    try { data = JSON.parse(text); } catch { data = { message: text }; }
    if (res.status >= 400 && !(path === "/v1/run" && data?.runId)) {
      throw new MonidError(`${method} ${path} -> ${res.status}: ${data?.message ?? text}`, res.status);
    }
    return { status: res.status, data };
  }

  async function cached<T>(kind: string, key: unknown, live: () => Promise<T>): Promise<T> {
    const id = kind + "-" + createHash("sha256").update(JSON.stringify(key)).digest("hex").slice(0, 16);
    const file = join(runsDir, id + ".json");
    if (opts.mode === "replay") {
      try { return JSON.parse(await readFile(file, "utf8")) as T; }
      catch { throw new MonidError(`replay: no recorded response for ${kind} ${JSON.stringify(key)}`, 404); }
    }
    if (opts.mode === "record") {
      // record mode reuses anything already saved, so reruns only spend calls on new inputs
      try { return JSON.parse(await readFile(file, "utf8")) as T; } catch { /* not saved yet */ }
    }
    const value = await live();
    if (opts.mode === "record") {
      await mkdir(runsDir, { recursive: true });
      await writeFile(file, JSON.stringify(value, null, 2));
    }
    return value;
  }

  return {
    get callCount() { return calls; },
    get requestedCount() { return requested; },

    discover(query: string, limit = 20): Promise<any[]> {
      return cached("discover", { query, limit }, async () =>
        (await api("POST", "/v1/discover", { query, limit, minScore: 0.05 })).data.results ?? []);
    },

    inspect(provider: string, endpoint: string): Promise<Inspected> {
      return cached("inspect", { provider, endpoint }, async () =>
        (await api("POST", "/v1/inspect", { provider, endpoint })).data);
    },

    /** Runs an endpoint and returns its `output`, polling async runs to completion. */
    run(provider: string, endpoint: string, input: Record<string, unknown>): Promise<unknown> {
      requested++;
      return cached("run", { provider, endpoint, input }, async () => {
        calls++;
        let { status, data } = await api("POST", "/v1/run", { provider, endpoint, input });
        if (status === 202 && data.runId) {
          const started = Date.now();
          while (!TERMINAL.includes(data.status)) {
            if (Date.now() - started > 180_000) throw new MonidError(`run ${data.runId} still pending after 3 min`, 408);
            await new Promise((r) => setTimeout(r, 2500));
            data = (await api("GET", `/v1/runs/${data.runId}`)).data;
          }
        }
        if (data.status !== "COMPLETED") {
          throw new MonidError(`${provider}${endpoint} ${data.status}: ${data.reason ?? "no output"}`, 502);
        }
        const http = data.providerResponse?.httpStatus ?? 200;
        if (http === 404) return null; // "nothing found" is an empty result, not a failure
        if (http >= 400) {
          throw new MonidError(`${provider}${endpoint} provider HTTP ${http}: ${JSON.stringify(data.providerResponse?.error ?? {}).slice(0, 300)}`, http);
        }
        return data.output;
      });
    },
  };
}

export type Monid = ReturnType<typeof createClient>;
