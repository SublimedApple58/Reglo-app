/**
 * Redis finto in memoria per i test di Aula: imita il sottoinsieme del client Upstash che usiamo
 * (`set` con `nx`/`ex`, `get` che restituisce il JSON già decodificato, hash, set, contatori).
 * Il tempo è quello di `Date.now()`, così i test lo spostano con `jest.setSystemTime`.
 */
type Entry = { value: unknown; expiresAt: number | null };

export function createFakeRedis() {
  const data = new Map<string, Entry>();

  const alive = (key: string): Entry | undefined => {
    const e = data.get(key);
    if (!e) return undefined;
    if (e.expiresAt !== null && e.expiresAt <= Date.now()) {
      data.delete(key);
      return undefined;
    }
    return e;
  };
  const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const hash = (key: string): Record<string, unknown> => {
    const e = alive(key);
    if (e) return e.value as Record<string, unknown>;
    const fresh: Record<string, unknown> = {};
    data.set(key, { value: fresh, expiresAt: null });
    return fresh;
  };
  const set = (key: string): Set<string> => {
    const e = alive(key);
    if (e) return e.value as Set<string>;
    const fresh = new Set<string>();
    data.set(key, { value: fresh, expiresAt: null });
    return fresh;
  };

  const client = {
    async get<T = unknown>(key: string): Promise<T | null> {
      const e = alive(key);
      return e ? (clone(e.value) as T) : null;
    },
    async set(
      key: string,
      value: unknown,
      opts?: { nx?: boolean; ex?: number; px?: number },
    ): Promise<"OK" | null> {
      if (opts?.nx && alive(key)) return null;
      const ttlMs = opts?.ex ? opts.ex * 1000 : opts?.px ?? null;
      data.set(key, { value: clone(value), expiresAt: ttlMs ? Date.now() + ttlMs : null });
      return "OK";
    },
    async del(...keys: string[]): Promise<number> {
      let n = 0;
      for (const k of keys) if (alive(k) && data.delete(k)) n++;
      return n;
    },
    async exists(...keys: string[]): Promise<number> {
      return keys.filter((k) => alive(k)).length;
    },
    async expire(key: string, seconds: number): Promise<number> {
      const e = alive(key);
      if (!e) return 0;
      e.expiresAt = Date.now() + seconds * 1000;
      return 1;
    },
    async pexpire(key: string, ms: number): Promise<number> {
      const e = alive(key);
      if (!e) return 0;
      e.expiresAt = Date.now() + ms;
      return 1;
    },
    async ttl(key: string): Promise<number> {
      const e = alive(key);
      if (!e) return -2;
      return e.expiresAt === null ? -1 : Math.ceil((e.expiresAt - Date.now()) / 1000);
    },
    async incr(key: string): Promise<number> {
      const e = alive(key);
      const next = (Number(e?.value ?? 0) || 0) + 1;
      data.set(key, { value: next, expiresAt: e?.expiresAt ?? null });
      return next;
    },
    async hget<T = unknown>(key: string, field: string): Promise<T | null> {
      const e = alive(key);
      const v = e ? (e.value as Record<string, unknown>)[field] : undefined;
      return v === undefined ? null : (clone(v) as T);
    },
    async hset(key: string, values: Record<string, unknown>): Promise<number> {
      const h = hash(key);
      let added = 0;
      for (const [f, v] of Object.entries(values)) {
        if (!(f in h)) added++;
        h[f] = clone(v);
      }
      return added;
    },
    async hsetnx(key: string, field: string, value: unknown): Promise<number> {
      const h = hash(key);
      if (field in h) return 0;
      h[field] = clone(value);
      return 1;
    },
    async hincrby(key: string, field: string, by: number): Promise<number> {
      const h = hash(key);
      const next = (Number(h[field] ?? 0) || 0) + by;
      h[field] = next;
      return next;
    },
    async hgetall<T = Record<string, unknown>>(key: string): Promise<T | null> {
      const e = alive(key);
      if (!e) return null;
      const h = e.value as Record<string, unknown>;
      return Object.keys(h).length ? (clone(h) as T) : null;
    },
    async hlen(key: string): Promise<number> {
      const e = alive(key);
      return e ? Object.keys(e.value as Record<string, unknown>).length : 0;
    },
    async hdel(key: string, ...fields: string[]): Promise<number> {
      const e = alive(key);
      if (!e) return 0;
      const h = e.value as Record<string, unknown>;
      let n = 0;
      for (const f of fields) if (f in h && delete h[f]) n++;
      return n;
    },
    async sadd(key: string, ...members: string[]): Promise<number> {
      const s = set(key);
      let n = 0;
      for (const m of members) if (!s.has(m) && s.add(m)) n++;
      return n;
    },
    async srem(key: string, ...members: string[]): Promise<number> {
      const e = alive(key);
      if (!e) return 0;
      const s = e.value as Set<string>;
      let n = 0;
      for (const m of members) if (s.delete(m)) n++;
      return n;
    },
    async smembers(key: string): Promise<string[]> {
      const e = alive(key);
      return e ? [...(e.value as Set<string>)] : [];
    },
    async scard(key: string): Promise<number> {
      const e = alive(key);
      return e ? (e.value as Set<string>).size : 0;
    },
    /** Solo per i test. */
    _keys: () => [...data.keys()].filter((k) => alive(k)),
  };
  return client;
}

export type FakeRedis = ReturnType<typeof createFakeRedis>;
