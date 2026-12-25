export const PCC_INTEL_BASE =
  "https://raw.githubusercontent.com/tbdavid2019/pcc-actions-probe/intel-latest/data/intel/by_id";

export const TAIWAN_TENDER_URL = "https://tbdavid2019.github.io/taiwan-tender/";

const shardCache = new Map();
const inFlightCache = new Map();

export function intelCompanyKey({ id, name } = {}) {
  const cleanId = String(id || "").trim();
  if (/^\d{8}$/.test(cleanId)) return cleanId;
  const cleanName = String(name || "").trim();
  return cleanName ? `NAME:${cleanName}` : "";
}

export function shardForCompanyKey(key) {
  const s = String(key || "").trim();
  const match = s.match(/^(\d{2})\d{6}$/);
  return match ? match[1] : "other";
}

export function taiwanTenderCompanyUrl({ id, name } = {}) {
  const key = intelCompanyKey({ id, name });
  if (!key) return TAIWAN_TENDER_URL;
  return `${TAIWAN_TENDER_URL}?tab=intel&company=${encodeURIComponent(key)}`;
}

export function formatTwdCompact(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "-";
  if (num >= 100_000_000) return `${(num / 100_000_000).toFixed(2)} 億`;
  if (num >= 10_000) return `${Math.round(num / 10_000).toLocaleString("zh-TW")} 萬`;
  return `${num.toLocaleString("zh-TW")} 元`;
}

async function decodeJsonOrGzip(res) {
  const contentType = (res.headers?.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    return res.json();
  }
  if (typeof DecompressionStream === "function" && res.body) {
    try {
      const ds = new DecompressionStream("gzip");
      const text = await new Response(res.body.pipeThrough(ds)).text();
      return JSON.parse(text);
    } catch {
      // Fallback to plain JSON text
    }
  }
  return JSON.parse(await res.text());
}

async function fetchShardJson(shard) {
  const gzUrl = `${PCC_INTEL_BASE}/${shard}.json.gz`;
  const rawUrl = `${PCC_INTEL_BASE}/${shard}.json`;
  if (shardCache.has(gzUrl)) return shardCache.get(gzUrl);
  if (inFlightCache.has(gzUrl)) return inFlightCache.get(gzUrl);

  const req = (async () => {
    let res = await fetch(gzUrl);
    if (res.status === 404) {
      res = await fetch(rawUrl);
    }
    if (!res.ok) {
      if (res.status === 404) return { data: {} };
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await decodeJsonOrGzip(res);
    shardCache.set(gzUrl, data);
    return data;
  })().finally(() => {
    inFlightCache.delete(gzUrl);
  });

  inFlightCache.set(gzUrl, req);
  return req;
}

export async function fetchCompanyTenderIntel({ id, name } = {}) {
  const key = intelCompanyKey({ id, name });
  if (!key) return null;
  const shard = shardForCompanyKey(key);
  const payload = await fetchShardJson(shard);
  return payload?.data?.[key] || null;
}
