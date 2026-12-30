export const TWCOMPANY_PROBE_BASE =
  "https://raw.githubusercontent.com/tbdavid2019/twcompany-actions-probe/main";

const shardCache = new Map();

/**
 * Normalize a Taiwan unified business tax ID (統編) into an 8-digit zero-padded string,
 * or return null if invalid.
 */
export function normalizeTaxId(value) {
  if (value === null || value === undefined) return null;
  const digits = String(value).replace(/\D/g, "");
  if (!digits || digits.length > 8) return null;
  return digits.padStart(8, "0");
}

export function shardPrefixForTaxId(taxId) {
  const normalized = normalizeTaxId(taxId);
  return normalized ? normalized.slice(0, 3) : null;
}

export async function gunzipJson(response) {
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} (${response.statusText || "error"})`);
  }
  const contentType = (response.headers?.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    return response.json();
  }
  const buf = new Uint8Array(await response.arrayBuffer());
  const isGzip = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  if (isGzip && typeof DecompressionStream === "function") {
    const ds = new DecompressionStream("gzip");
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    const text = await new Response(stream).text();
    return JSON.parse(text);
  }
  return JSON.parse(new TextDecoder("utf-8").decode(buf));
}

/**
 * Fetch full Taiwan company / tax registry record from twcompany-actions-probe
 * sharded by 3-digit tax ID prefix (`data/by_prefix/XXX.json.gz`).
 * Returns null gracefully on 404 or missing/unreachable shard.
 */
export async function fetchTwCompanyRecord(taxId, options = {}) {
  const normalized = normalizeTaxId(taxId);
  if (!normalized) return null;

  const base = (options.baseUrl || TWCOMPANY_PROBE_BASE).replace(/\/+$/, "");
  const prefix = normalized.slice(0, 3);
  const cacheKey = `${base}|${prefix}`;
  const fetcher = options.fetchImpl || globalThis.fetch;
  if (typeof fetcher !== "function") return null;

  let shardPromise = shardCache.get(cacheKey);
  if (!shardPromise || options.noCache) {
    const url = `${base}/data/by_prefix/${prefix}.json.gz`;
    shardPromise = (async () => {
      try {
        const res = await fetcher(url);
        if (res.status === 404) return null;
        return await gunzipJson(res);
      } catch {
        shardCache.delete(cacheKey);
        return null;
      }
    })();
    if (!options.noCache) {
      shardCache.set(cacheKey, shardPromise);
    }
  }

  const shard = await shardPromise;
  if (!shard || typeof shard !== "object") return null;
  const records = shard.records && typeof shard.records === "object" ? shard.records : shard;
  const entry = records[normalized] || null;
  if (!entry) return null;
  return {
    taxId: normalized,
    ...entry,
  };
}

export function clearTwCompanyCache() {
  shardCache.clear();
}

export function computeCompanyAgeYears(foundedDateStr, referenceDate = new Date()) {
  if (!foundedDateStr || typeof foundedDateStr !== "string") return null;
  const m = foundedDateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(dt.getTime())) return null;
  const diffMs = referenceDate.getTime() - dt.getTime();
  if (diffMs < 0) return 0;
  return Math.floor((diffMs / (1000 * 60 * 60 * 24 * 365.25)) * 10) / 10;
}

export function formatTwAmount(amount) {
  if (amount === null || amount === undefined || amount === "") return null;
  const num = Number(amount);
  if (!Number.isFinite(num)) return String(amount);
  if (num >= 1e8) return `NT$ ${Number((num / 1e8).toFixed(2))} 億`;
  if (num >= 1e4) return `NT$ ${Math.round(num / 1e4).toLocaleString()} 萬`;
  return `NT$ ${num.toLocaleString()}`;
}
