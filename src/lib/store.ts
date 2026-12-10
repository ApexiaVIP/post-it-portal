/**
 * Vercel KV wrapper, date-keyed.
 */
import { kv } from "@vercel/kv";
import {
  type ManualData, emptyManualData, kvKeyForDate, londonDateIso,
} from "./schema";

const memoryStore: Map<string, unknown> = new Map();
const hasKv = Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);

/**
 * Read a day's manual data with retries. A transient KV failure used to
 * be swallowed silently and returned as an empty day — which is how the
 * 10 Aug 2026 POST IT emails showed 0 deals / quotes / fact finds in the
 * daily rows while the weekly rows (a second read moments later) were
 * correct. Now: up to 3 attempts with a short backoff, and every failure
 * is logged via console.error so Vercel keeps the evidence.
 */
export async function loadManualDataFor(isoDate: string): Promise<ManualData> {
  const key = kvKeyForDate(isoDate);
  if (!hasKv) {
    return (memoryStore.get(key) as ManualData | undefined) ?? emptyManualData();
  }
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const raw = await kv.get<ManualData>(key);
      return raw ?? emptyManualData();
    } catch (e) {
      lastErr = e;
      console.error(`[store] kv.get failed (attempt ${attempt}/3)`, { key, error: e instanceof Error ? e.message : String(e) });
      if (attempt < 3) await new Promise((r) => setTimeout(r, 150 * attempt));
    }
  }
  console.error(`[store] kv.get gave up after 3 attempts, returning EMPTY day`, { key, error: lastErr instanceof Error ? lastErr.message : String(lastErr) });
  return emptyManualData();
}

export async function saveManualDataFor(isoDate: string, data: ManualData): Promise<void> {
  const key = kvKeyForDate(isoDate);
  if (hasKv) {
    await kv.set(key, data);
  } else {
    memoryStore.set(key, data);
  }
}

// Convenience: today's London date.
export async function loadManualData(): Promise<ManualData> {
  return loadManualDataFor(londonDateIso());
}
export async function saveManualData(data: ManualData): Promise<void> {
  return saveManualDataFor(londonDateIso(), data);
}

/**
 * POST IT Closes per adviser for many days in a few round trips (the Sales
 * Booked Reconciliation reads up to a year of days). Days with no POST IT
 * entry come back as null. A failed batch is retried once, then read day
 * by day through loadManualDataFor so a blip can't zero a whole period.
 */
export async function loadClosesFor(isoDates: string[]): Promise<Record<string, Record<string, number> | null>> {
  const out: Record<string, Record<string, number> | null> = {};
  const pick = (m: ManualData | null): Record<string, number> | null => {
    if (!m || !m.daily) return null;
    return Object.fromEntries(
      Object.entries(m.daily).map(([a, f]) => [a, Number((f as Record<string, number>)?.Closes ?? 0) || 0]),
    );
  };
  if (!hasKv) {
    for (const d of isoDates) out[d] = pick((memoryStore.get(kvKeyForDate(d)) as ManualData | undefined) ?? null);
    return out;
  }
  for (let i = 0; i < isoDates.length; i += 60) {
    const chunk = isoDates.slice(i, i + 60);
    let rows: (ManualData | null)[] | null = null;
    for (let attempt = 1; attempt <= 2 && !rows; attempt++) {
      try {
        rows = await kv.mget<(ManualData | null)[]>(...chunk.map(kvKeyForDate));
      } catch (e) {
        console.error(`[store] kv.mget failed (attempt ${attempt}/2)`, { from: chunk[0], error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (rows) {
      chunk.forEach((d, j) => { out[d] = pick(rows![j] ?? null); });
    } else {
      for (const d of chunk) {
        const m = await loadManualDataFor(d);
        out[d] = m.updatedAt === new Date(0).toISOString() ? null : pick(m);
      }
    }
  }
  return out;
}
