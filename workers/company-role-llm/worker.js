const ALLOWED_ROLES = new Set([
  "holding_parent",
  "joint_venture",
  "operating_subsidiary",
  "investment_vehicle",
  "standalone",
]);

const ALLOWED_ORIGINS = new Set([
  "https://taiwan-company-network.david888.com",
  "https://tbdavid2019.github.io",
]);

function resolveCorsOrigin(origin) {
  if (!origin) return "https://taiwan-company-network.david888.com";
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return origin;
  return "";
}

function buildCorsHeaders(origin) {
  const allowedOrigin = resolveCorsOrigin(origin);
  const headers = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allowedOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedOrigin;
  }
  return headers;
}

function normalizeState(body) {
  const rawState = body?.state && typeof body.state === "object" ? body.state : body;
  const name = String(rawState?.name || "").trim();
  const capitalRaw = rawState?.capital;
  const capital =
    capitalRaw !== undefined && capitalRaw !== null && !Number.isNaN(Number(capitalRaw))
      ? Number(capitalRaw)
      : null;

  const sanitizeSamples = (items) =>
    (Array.isArray(items) ? items : [])
      .map((item) => String(item || "").trim())
      .filter(Boolean)
      .slice(0, 5);

  return {
    name,
    capital,
    in_degree: Math.max(0, Math.round(Number(rawState?.in_degree ?? rawState?.inDegree ?? 0) || 0)),
    out_degree: Math.max(0, Math.round(Number(rawState?.out_degree ?? rawState?.outDegree ?? 0) || 0)),
    upstream_samples: sanitizeSamples(rawState?.upstream_samples ?? rawState?.upstreamSamples),
    downstream_samples: sanitizeSamples(rawState?.downstream_samples ?? rawState?.downstreamSamples),
  };
}

function extractJsonObject(content) {
  const trimmed = String(content || "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function clamp(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function normalizeInferenceToClef(parsed, modelName) {
  const rawRole = String(
    parsed?.role ?? parsed?.role_id ?? parsed?.roleId ?? parsed?.choice ?? "standalone",
  ).trim();
  const roleId = ALLOWED_ROLES.has(rawRole) ? rawRole : "standalone";
  const confidence = Math.round(clamp(parsed?.confidence, 0.05, 0.99, 0.72) * 100) / 100;
  const rawLevel = clamp(parsed?.strategic_level ?? parsed?.strategicLevel, 0, 4, 1);
  const strategicScore = Math.round(rawLevel * 10) / 10;
  const reason = typeof parsed?.reason === "string" ? parsed.reason.trim().slice(0, 120) : "";

  return {
    model: modelName,
    provider: "llm.glsoft.ai",
    answers: {
      role: {
        type: "choice",
        choice: roleId,
        confidence,
        probabilities: { [roleId]: confidence },
        ...(reason ? { reason } : {}),
      },
      strategic_level: {
        type: "score",
        score: strategicScore,
        confidence,
      },
    },
  };
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function buildMessages(state) {
  const capitalText = state.capital !== null ? `${state.capital.toLocaleString("en-US")} NTD` : "未揭露";
  const upstreamText = state.upstream_samples.length > 0 ? state.upstream_samples.join("、") : "無";
  const downstreamText = state.downstream_samples.length > 0 ? state.downstream_samples.join("、") : "無";

  return [
    {
      role: "system",
      content:
        "你是台灣企業集團股權架構分析師。請只回傳單一合法 JSON 物件，不要任何 Markdown 或額外說明。" +
        "Schema 必須為: {\"role\": \"holding_parent|joint_venture|operating_subsidiary|investment_vehicle|standalone\", \"confidence\": 0.0~1.0, \"strategic_level\": 0~4, \"reason\": \"45字內繁體中文說明\"}。",
    },
    {
      role: "user",
      content: [
        `公司名稱：${state.name}`,
        `資本額：${capitalText}`,
        `上游法人/董事股東數(in_degree)：${state.in_degree}`,
        `下游轉投資/關聯事業數(out_degree)：${state.out_degree}`,
        `上游樣本：${upstreamText}`,
        `下游樣本：${downstreamText}`,
        "",
        "角色定義：",
        "- holding_parent：集團旗艦／母公司，擁有較多下游轉投資或子公司、處於控制或營運母體核心",
        "- joint_venture：同業合資企業，由多家大型企業／法人共同出資設立",
        "- operating_subsidiary：營運子公司，有明確單一或少數上游母體支持之事業實體",
        "- investment_vehicle：投資控股載體，名義或功能主要為控股、家族投資或資產配置單位",
        "- standalone：獨立營運實體，無複雜上下游控股／轉投資架構",
        "",
        "strategic_level 定義（0~4）：0=邊陲節點, 1=一般關聯企業, 2=重要轉投資事業, 3=核心營運樞紐, 4=集團旗艦核心。",
      ].join("\n"),
    },
  ];
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const corsHeaders = buildCorsHeaders(origin);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json(
        { ok: true, service: "company-role-llm", model: env.LLM_MODEL || "group/lite" },
        { headers: corsHeaders },
      );
    }

    if (
      request.method !== "POST" ||
      (url.pathname !== "/" && url.pathname !== "/v1/role" && url.pathname !== "/v1/systemone")
    ) {
      return Response.json({ error: "Not found" }, { status: 404, headers: corsHeaders });
    }

    if (!env.GLSOFT_LLM_API_KEY) {
      console.error(JSON.stringify({ message: "missing GLSOFT_LLM_API_KEY secret" }));
      return Response.json({ error: "LLM gateway key not configured" }, { status: 500, headers: corsHeaders });
    }

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > 16384) {
      return Response.json({ error: "Payload too large" }, { status: 413, headers: corsHeaders });
    }

    let body;
    try {
      const rawText = await request.text();
      if (rawText.length > 16384) {
        return Response.json({ error: "Payload too large" }, { status: 413, headers: corsHeaders });
      }
      body = JSON.parse(rawText);
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
    }

    const state = normalizeState(body);
    if (!state.name) {
      return Response.json({ error: "Missing company name" }, { status: 400, headers: corsHeaders });
    }

    const llmBaseUrl = String(env.LLM_BASE_URL || "https://llm.glsoft.ai/v1").replace(/\/+$/, "");
    const llmModel = String(env.LLM_MODEL || "group/lite");

    const cache = caches.default;
    const cacheHash = await sha256Hex(JSON.stringify({ model: llmModel, state }));
    const cacheKey = new Request(`https://company-role-llm.internal/cache/v1/${cacheHash}`, {
      method: "GET",
    });

    const cached = await cache.match(cacheKey);
    if (cached) {
      const hitHeaders = new Headers(cached.headers);
      for (const [k, v] of Object.entries(corsHeaders)) {
        hitHeaders.set(k, v);
      }
      hitHeaders.set("X-Role-Cache", "HIT");
      return new Response(cached.body, { status: cached.status, headers: hitHeaders });
    }

    try {
      const upstreamResponse = await fetch(`${llmBaseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.GLSOFT_LLM_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: llmModel,
          response_format: { type: "json_object" },
          messages: buildMessages(state),
          temperature: 0.1,
          max_tokens: 400,
        }),
        signal: AbortSignal.timeout(12000),
      });

      if (!upstreamResponse.ok) {
        const errSnippet = (await upstreamResponse.text()).slice(0, 300);
        console.error(
          JSON.stringify({
            message: "upstream llm error",
            status: upstreamResponse.status,
            company: state.name,
            detail: errSnippet,
          }),
        );
        return Response.json(
          { error: `Upstream LLM returned ${upstreamResponse.status}` },
          { status: 502, headers: corsHeaders },
        );
      }

      const completion = await upstreamResponse.json();
      const content = completion?.choices?.[0]?.message?.content;
      const parsed = extractJsonObject(content);
      if (!parsed) {
        console.error(
          JSON.stringify({
            message: "failed to parse LLM JSON output",
            company: state.name,
            content: String(content || "").slice(0, 200),
          }),
        );
        return Response.json({ error: "Invalid LLM JSON output" }, { status: 502, headers: corsHeaders });
      }

      const normalized = normalizeInferenceToClef(parsed, llmModel);
      console.log(
        JSON.stringify({
          message: "role inferred",
          company: state.name,
          role: normalized.answers.role.choice,
          level: normalized.answers.strategic_level.score,
          model: llmModel,
        }),
      );

      const responseBody = JSON.stringify(normalized);
      const cacheResponse = new Response(responseBody, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
        },
      });
      ctx.waitUntil(cache.put(cacheKey, cacheResponse.clone()));

      return new Response(responseBody, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
          "X-Role-Cache": "MISS",
          ...corsHeaders,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error(JSON.stringify({ message: "worker inference exception", company: state.name, error: msg }));
      return Response.json({ error: "Role inference failed" }, { status: 502, headers: corsHeaders });
    }
  },
};
