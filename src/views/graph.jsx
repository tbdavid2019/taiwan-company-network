import { flushSync } from "react-dom";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toBlob } from "html-to-image";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Compass,
  ExternalLink,
  Landmark,
  LoaderCircle,
  MapPin,
  Minus,
  Network,
  Plus,
  Printer,
  RefreshCw,
  Share2,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";

import Header from "components/Headers/Header.jsx";
import GraphShareDialog from "@/components/GraphShareDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { analyzeCompanyNode } from "@/lib/clefClient";
import { buildGraphShareUrl, uploadGraphToBox } from "@/lib/boxShare";
import { loadCompanyAliases, loadCompanyDetails, loadGraph } from "@/lib/companyData";
import { nodeSelectedOnPointerEnd, pointerMovementExceedsThreshold } from "@/lib/graphInteraction";
import { layoutReadableGraph } from "@/lib/graphReadableLayout";
import { calculateNodeRadii } from "@/lib/graphNodeSizing";
import { graphShareFileName, graphShareText } from "@/lib/graphShare";
import { calculatePinchViewport, clampZoom, companyPageTitle } from "@/lib/graphViewport";
import { fetchCompanyTenderIntel, formatTwdCompact, taiwanTenderCompanyUrl } from "@/lib/pccIntel";
import { computeCompanyAgeYears, fetchTwCompanyRecord, formatTwAmount, normalizeTaxId } from "@/lib/twcompanyClient";
import { useCompany } from "context/CompanyContext";

const VIEW_OPTIONS = [
  { id: "both", label: "全部關係", hint: "All direct relationships", icon: Network },
  { id: "invest", label: "上游", hint: "Direct incoming", icon: ArrowDownLeft },
  { id: "outvest", label: "下游", hint: "Direct outgoing", icon: ArrowUpRight },
];

function formatCapital(value) {
  if (value === undefined || value === null || value === "") return "—";
  return new Intl.NumberFormat("zh-TW").format(Number(value));
}

function firstConnectedEntity(network) {
  return Object.keys(network).find((name) => network[name]?.in?.length || network[name]?.out?.length) || Object.keys(network)[0] || "";
}

function makeGraphData(network, root, mode, details, expandedNodes, listingsByName = new Map()) {
  const nodes = [];
  const edges = [];
  const nodeIds = new Set();
  const edgeIds = new Set();

  const ensureNode = (id) => {
    if (!id || nodeIds.has(id)) return;
    nodeIds.add(id);
    const listings = listingsByName.get(id) || [];
    nodes.push({
      id,
      data: {
        name: id,
        kind: details[id] ? "company" : "entity",
        isRoot: id === root,
        listing: listings[0] || null,
        upstreamCount: network[id]?.in?.length || 0,
        downstreamCount: network[id]?.out?.length || 0,
      },
    });
  };

  const addNeighbours = (source, direction) => {
    ensureNode(source);
    (network[source]?.[direction] || []).forEach((target) => {
      ensureNode(target);
      const edge = direction === "in" ? { source: target, target: source } : { source, target };
      const id = `${edge.source}::${edge.target}`;
      if (!edgeIds.has(id)) {
        edgeIds.add(id);
        edges.push({ id, ...edge });
      }
    });
  };

  ensureNode(root);
  if (mode === "both") {
    addNeighbours(root, "in");
    addNeighbours(root, "out");
  }
  if (mode === "invest") addNeighbours(root, "in");
  if (mode === "outvest") addNeighbours(root, "out");
  expandedNodes.forEach((nodeId) => {
    if (nodeId === root || !nodeIds.has(nodeId)) return;
    if (mode === "both") {
      addNeighbours(nodeId, "in");
      addNeighbours(nodeId, "out");
    } else {
      addNeighbours(nodeId, mode === "invest" ? "in" : "out");
    }
  });

  const nodeRadii = calculateNodeRadii(nodes, details);
  return {
    nodes: nodes.map((node) => ({
      ...node,
      data: { ...node.data, radius: nodeRadii.get(node.id) },
    })),
    edges,
  };
}

function EntityAiDecision({ capital, connections, name }) {
  const [analysis, setAnalysis] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!name) {
      setAnalysis(null);
      setIsLoading(false);
      return;
    }

    let active = true;
    setIsLoading(true);

    analyzeCompanyNode({
      name,
      capital,
      inDegree: connections?.incoming?.length || 0,
      outDegree: connections?.outgoing?.length || 0,
      upstreamSamples: connections?.incoming || [],
      downstreamSamples: connections?.outgoing || [],
    })
      .then((result) => {
        if (active) setAnalysis(result);
      })
      .catch(() => {
        if (active) setAnalysis(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [name, capital, connections]);

  if (isLoading) {
    return (
      <div className="rounded-xl border border-border/70 bg-[#fffdf9] p-3.5 space-y-2">
        <div className="flex items-center text-base">
          <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
            <Sparkles className="size-3.5 animate-pulse text-[#d97757]" />
            結構角色分析中…
          </span>
        </div>
        <Skeleton className="h-5 w-3/4 rounded" />
      </div>
    );
  }

  if (!analysis?.role) return null;

  const { role, strategicLevel } = analysis;

  return (
    <div className="rounded-xl border border-border/70 bg-[#fffdf9] p-3.5 space-y-2.5">
      <div className="flex items-center gap-1.5 text-base font-medium text-foreground">
        <Sparkles className="size-3.5 text-[#d97757]" />
        <span>結構角色洞察</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-base font-medium ${role.accentClass}`}
        >
          {role.label}
        </span>
        {role.probability !== null && (
          <span className="font-mono text-base text-muted-foreground">
            {role.probability}%
          </span>
        )}
      </div>

      <p className="text-base leading-snug text-muted-foreground">
        {role.reason || role.description}
      </p>

      {strategicLevel && (
        <div className="flex items-center justify-between border-t border-border/50 pt-2 text-base">
          <span className="text-muted-foreground">網絡戰略等級</span>
          <span className="flex items-center gap-1.5 font-medium text-foreground">
            <span className="font-mono text-muted-foreground">Lv.{Math.round(strategicLevel.score)}</span>
            <span>{strategicLevel.label}</span>
          </span>
        </div>
      )}
    </div>
  );
}

function EntityTenderIntelligence({ detailsLoaded = true, info, name }) {
  const tenderIntelUrl = taiwanTenderCompanyUrl({ id: info?.id, name });
  const [intel, setIntel] = useState(null);
  const [intelState, setIntelState] = useState("idle");

  useEffect(() => {
    let active = true;
    if (!info?.id && !name) {
      setIntel(null);
      setIntelState("idle");
      return undefined;
    }
    if (!info?.id && !detailsLoaded) {
      setIntelState("loading");
      return undefined;
    }
    setIntelState("loading");
    fetchCompanyTenderIntel({ id: info?.id, name })
      .then((record) => {
        if (!active) return;
        setIntel(record);
        setIntelState(record ? "ready" : "empty");
      })
      .catch(() => {
        if (!active) return;
        setIntel(null);
        setIntelState("error");
      });
    return () => {
      active = false;
    };
  }, [detailsLoaded, info?.id, name]);

  const stats = intel?.stats;
  const topRivals = Array.isArray(intel?.rivals) ? intel.rivals.slice(0, 2) : [];

  return (
    <div className="rounded-xl border border-border/70 bg-[#fffdf9] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-base font-medium text-foreground">
          <Landmark className="size-3.5 text-[#2f7d6d]" />
          <span>政府標案與勝率情報</span>
        </div>
        <span
          className="cursor-help font-mono text-xs text-muted-foreground/80"
          title="資料來源：政府電子採購網決標資料統計索引"
        >
          PCC Intel
        </span>
      </div>

      {intelState === "loading" && (
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <LoaderCircle className="size-3.5 animate-spin" />
          <span>查詢統編標案勝率中...</span>
        </div>
      )}

      {intelState === "ready" && stats && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg border border-border/60 bg-background px-2.5 py-1.5">
              <div className="text-xs text-muted-foreground">決標勝率</div>
              <div className="font-mono text-base font-semibold text-[#18765f]">
                {stats.win_rate != null ? `${stats.win_rate}%` : "-"}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  ({stats.wins ?? 0}勝 / {stats.losses ?? 0}負)
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-border/60 bg-background px-2.5 py-1.5">
              <div className="text-xs text-muted-foreground">單一投標率</div>
              <div className="font-mono text-base font-semibold text-foreground">
                {stats.single_bid_rate != null ? `${stats.single_bid_rate}%` : "-"}
              </div>
            </div>
            <div className="rounded-lg border border-border/60 bg-background px-2.5 py-1.5">
              <div className="text-xs text-muted-foreground">累計得標金額</div>
              <div className="font-mono text-sm font-semibold text-foreground">
                {formatTwdCompact(stats.total_award_amount)}
              </div>
            </div>
            <div className="rounded-lg border border-border/60 bg-background px-2.5 py-1.5">
              <div className="text-xs text-muted-foreground">平均底價落點</div>
              <div className="font-mono text-sm font-semibold text-foreground">
                {stats.floor_ratio_avg != null ? `${stats.floor_ratio_avg}%` : "未公開"}
              </div>
            </div>
          </div>

          {topRivals.length > 0 && (
            <div className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">同場競爭對手：</span>
              {topRivals
                .map((r) => `${r.name} (我${r.my_wins}/他${r.their_wins})`)
                .join(" · ")}
            </div>
          )}
        </div>
      )}

      {intelState !== "ready" && intelState !== "loading" && (
        <p className="text-sm leading-snug text-muted-foreground">
          {intelState === "empty"
            ? "近期統計分片尚無此公司決標紀錄，可前往台灣標案平台追蹤公開招標與得標紀錄。"
            : "查詢政府投標得標金額、主要承辦機關、同場競爭對手與底價落點分析。"}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <a
          aria-label={`在 taiwan-tender 查看 ${name} 的完整標案勝率與競爭情報`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#2f7d6d]/30 bg-[#e7f6f1] px-2.5 py-1.5 text-sm font-medium text-[#18765f] shadow-xs transition hover:bg-[#d8efe8]"
          href={tenderIntelUrl}
          rel="noreferrer"
          target="_blank"
        >
          <span>{intelState === "ready" ? "完整競爭情報與逐案明細" : "台灣標案平台查詢"}</span>
          <ExternalLink className="size-3.5" />
        </a>

        {info?.id && (
          <span className="font-mono text-xs text-muted-foreground/70" title="公司統一編號">
            統編 {info.id}
          </span>
        )}
      </div>
    </div>
  );
}

function EntityTwCompanyRegistry({ info }) {
  const taxId = normalizeTaxId(info?.id);
  const [state, setState] = useState({ key: "", status: "idle", record: null });

  useEffect(() => {
    if (!taxId) return;
    let active = true;
    const key = taxId;
    setState({ key, status: "loading", record: null });
    fetchTwCompanyRecord(taxId)
      .then((record) => {
        if (!active) return;
        setState({ key, status: record ? "ready" : "empty", record });
      })
      .catch(() => {
        if (!active) return;
        setState({ key, status: "empty", record: null });
      });
    return () => {
      active = false;
    };
  }, [taxId]);

  if (!taxId) return null;
  if (state.key === taxId && state.status === "loading") {
    return (
      <div className="rounded-xl border border-border/60 bg-muted/20 px-3.5 py-2.5 text-sm text-muted-foreground">
        載入完整登記 / 財政部稅籍資料…
      </div>
    );
  }
  if (state.key !== taxId || state.status !== "ready" || !state.record) return null;

  const rec = state.record;
  const ageYears = computeCompanyAgeYears(rec.founded || info?.設立);
  const statusText = rec.status || "";
  const isInactive = /解散|廢止|撤銷|歇業|停業/.test(statusText);
  const directors = Array.isArray(rec.directors) ? rec.directors : [];
  const taxIndustries = Array.isArray(rec.tax_industries) ? rec.tax_industries : [];

  return (
    <div className="rounded-xl border border-border/70 bg-muted/15 p-3.5 space-y-2.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-foreground">經濟部 / 財政部完整登記檔</span>
        {statusText && (
          <Badge variant={isInactive ? "destructive" : "secondary"}>
            {statusText}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {(rec.founded || info?.設立) && (
          <div>
            設立：{rec.founded || info?.設立}
            {ageYears !== null ? ` (${ageYears} 年)` : ""}
          </div>
        )}
        {(rec.updated || info?.變更) && (
          <div>變更：{rec.updated || info?.變更}</div>
        )}
        {rec.paid_in_capital ? (
          <div>實收：{formatTwAmount(rec.paid_in_capital)}</div>
        ) : null}
        {rec.use_invoice !== undefined && rec.use_invoice !== null && rec.use_invoice !== "" && (
          <div>統一發票：{rec.use_invoice === true || rec.use_invoice === "Y" ? "使用" : "免用"}</div>
        )}
      </div>

      {taxIndustries.length > 0 && (
        <div className="space-y-1">
          <div className="text-xs text-muted-foreground">財政部稅籍營業項目</div>
          <div className="flex flex-wrap gap-1">
            {taxIndustries.slice(0, 4).map((item, idx) => (
              <span
                key={`${item}-${idx}`}
                className="rounded-md border border-border/60 bg-background px-2 py-0.5 text-xs text-foreground"
              >
                {item}
              </span>
            ))}
          </div>
        </div>
      )}

      {directors.length > 0 && (
        <div className="space-y-1 border-t border-border/50 pt-2">
          <div className="text-xs text-muted-foreground">董監事明細 ({directors.length})</div>
          <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
            {directors.slice(0, 8).map((d, idx) => (
              <div key={`${d.name || idx}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-foreground">
                  {d.title ? `${d.title} ` : ""}
                  {d.name || "—"}
                  {d.rep ? ` (${d.rep})` : ""}
                </span>
                {d.shares !== undefined && d.shares !== null && (
                  <span className="shrink-0 font-mono text-muted-foreground">
                    {Number(d.shares).toLocaleString()} 股
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ListingStockPill({ listing, showAlias = false }) {
  if (!listing) return null;
  const isTpex = listing.market === "TPEx";
  const isTwse = listing.market === "TWSE";
  return (
    <Badge
      className={`shrink-0 font-mono text-xs ${
        isTpex
          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
          : "border-[#DDC58B] bg-[#FFF0CC] text-[#9A3412]"
      }`}
      variant="outline"
    >
      {isTpex ? "上櫃" : isTwse ? "上市" : listing.market || "掛牌"} {listing.code}
      {showAlias && listing.alias ? ` ${listing.alias}` : ""}
    </Badge>
  );
}

function EntityDetails({ connections, details, detailsLoaded = true, listingsByName, name }) {
  const info = details?.[name];
  const listings = listingsByName?.get(name) || [];
  const ageYears = computeCompanyAgeYears(info?.設立);
  const businessItems = Array.isArray(info?.營業項目) ? info.營業項目 : [];
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#FFF0CC] text-[#9A3412]">
          {info ? <Building2 className="size-4" /> : <Compass className="size-4" />}
        </span>
        <div className="min-w-0">
          <p className="break-words text-base font-semibold leading-6">{name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge variant="outline">{info ? "Company record" : "Network entity"}</Badge>
            {listings.map((listing) => (
              <ListingStockPill key={`${listing.market}-${listing.code}`} listing={listing} showAlias />
            ))}
            {info?.id && (
              <span className="font-mono text-xs text-muted-foreground">統編 {String(info.id).padStart(8, "0")}</span>
            )}
          </div>
          {listings.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
              <a
                className="inline-flex items-center gap-1 font-medium text-[#9A3412] hover:underline"
                href="https://stockdata.david888.com/"
                rel="noreferrer"
                target="_blank"
              >
                股市籌碼與走勢分析
                <ExternalLink className="size-3" />
              </a>
            </div>
          )}
        </div>
      </div>
      <EntityAiDecision
        capital={info?.資本總額}
        connections={connections}
        name={name}
      />
      {info ? (
        <div className="space-y-2.5 text-base">
          <div className="flex items-start gap-2"><span className="w-24 shrink-0 text-muted-foreground">Capital</span><span className="font-medium">NT$ {formatCapital(info.資本總額)}</span></div>
          {info.實收資本額 ? (
            <div className="flex items-start gap-2"><span className="w-24 shrink-0 text-muted-foreground">實收資本</span><span className="font-medium">NT$ {formatCapital(info.實收資本額)}</span></div>
          ) : null}
          <div className="flex items-start gap-2"><UserRound className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span className="break-words">{info.代表人姓名 || "Representative unavailable"}</span></div>
          <div className="flex items-start gap-2"><MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span className="break-words">{info.公司所在地 || "Address unavailable"}</span></div>
          {info.設立 && (
            <div className="flex items-start gap-2 text-sm">
              <span className="w-24 shrink-0 text-muted-foreground">核准設立</span>
              <span>{info.設立}{ageYears !== null ? ` (${ageYears} 年)` : ""}</span>
            </div>
          )}
          {info.變更 && (
            <div className="flex items-start gap-2 text-sm">
              <span className="w-24 shrink-0 text-muted-foreground">最後變更</span>
              <span>{info.變更}</span>
            </div>
          )}
          {info.機關 && (
            <div className="flex items-start gap-2 text-sm">
              <span className="w-24 shrink-0 text-muted-foreground">登記機關</span>
              <span className="break-words">{info.機關}</span>
            </div>
          )}
          {businessItems.length > 0 && (
            <div className="space-y-1 pt-0.5">
              <div className="text-xs text-muted-foreground">主要營業項目</div>
              <div className="flex flex-wrap gap-1">
                {businessItems.map((item, idx) => (
                  <span
                    key={`${item}-${idx}`}
                    className="rounded-md border border-border/60 bg-muted/30 px-2 py-0.5 text-xs text-foreground"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : <p className="text-base leading-6 text-muted-foreground">This node is present in the relationship index but has no company detail record.</p>}
      <EntityTwCompanyRegistry info={info} />
      <EntityTenderIntelligence
        detailsLoaded={detailsLoaded}
        info={info}
        name={name}
      />
    </div>
  );
}

function ExpansionEntityList({ icon: Icon, label, listingsByName, names, tone }) {
  const [showAll, setShowAll] = useState(false);
  const visibleNames = showAll ? names : names.slice(0, 8);
  const listedCount = useMemo(
    () => names.filter((n) => (listingsByName?.get(n)?.length || 0) > 0).length,
    [listingsByName, names],
  );

  useEffect(() => setShowAll(false), [names]);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3 text-base">
        <span className="flex items-center gap-1.5 font-medium"><Icon className={`size-3.5 ${tone}`} />{label}</span>
        <div className="flex items-center gap-1.5">
          {listedCount > 0 && (
            <Badge className="border-[#DDC58B] bg-[#FFF0CC] text-xs text-[#9A3412]" variant="outline">
              上市櫃 {listedCount}
            </Badge>
          )}
          <Badge variant="secondary">{names.length}</Badge>
        </div>
      </div>
      {names.length === 0 ? <p className="text-base text-muted-foreground">No direct entities in this direction.</p> : (
        <>
          <ul className="space-y-1.5">
            {visibleNames.map((name) => {
              const listing = listingsByName?.get(name)?.[0];
              return (
                <li className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2 py-1.5 text-base" key={name}>
                  <span className="min-w-0 truncate">{name}</span>
                  <ListingStockPill listing={listing} />
                </li>
              );
            })}
          </ul>
          {names.length > 8 && <Button className="mt-2 h-7 px-2 text-base" onClick={() => setShowAll((value) => !value)} variant="ghost">{showAll ? "Show less" : `Show all ${names.length}`}</Button>}
        </>
      )}
    </div>
  );
}

function LocalRelationshipMap({ data, onNodeClick, onZoomChange, zoom }) {
  const width = 1200;
  const height = 720;
  const center = { x: width / 2, y: height / 2 };
  const root = data.nodes.find((node) => node.data?.isRoot) || data.nodes[0];
  const nodesById = new Map(data.nodes.map((node) => [node.id, node]));
  const svgRef = useRef(null);
  const [viewportAspect, setViewportAspect] = useState(2);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const beforePrint = () => flushSync(() => setPrinting(true));
    const afterPrint = () => setPrinting(false);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, []);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height && !window.matchMedia("print").matches) setViewportAspect(width / height);
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const dragRef = useRef(null);
  const gestureRef = useRef(null);
  const pointersRef = useRef(new Map());
  const [draggedPositions, setDraggedPositions] = useState({});
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const readableLayout = useMemo(() => layoutReadableGraph(data.nodes, center, printing ? 281 / 152 : viewportAspect), [data.nodes, viewportAspect, printing]);
  const defaultPositions = readableLayout.positions;

  useEffect(() => {
    setDraggedPositions({});
    setPan({ x: 0, y: 0 });
  }, [root?.id]);
  useEffect(() => { panRef.current = pan; }, [pan]);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  const positions = new Map(defaultPositions);
  Object.entries(printing ? {} : draggedPositions).forEach(([id, position]) => {
    if (positions.has(id)) positions.set(id, position);
  });
  const viewBox = readableLayout.viewBox;
  const viewportPosition = (event) => {
    const matrix = svgRef.current?.getScreenCTM();
    if (!matrix) return null;
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  };
  const graphPosition = (point) => ({
    x: center.x + (point.x - center.x - panRef.current.x) / zoomRef.current,
    y: center.y + (point.y - center.y - panRef.current.y) / zoomRef.current,
  });
  const pointerPair = () => [...pointersRef.current.values()].slice(0, 2);
  const distance = ([first, second]) => Math.hypot(second.x - first.x, second.y - first.y);
  const midpoint = ([first, second]) => ({ x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 });
  const startPointer = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = viewportPosition(event);
    if (!point) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointersRef.current.set(event.pointerId, point);
    const nodeId = event.target.closest?.("[data-node-id]")?.dataset.nodeId;

    if (pointersRef.current.size === 1) {
      if (nodeId) {
        dragRef.current = {
          id: nodeId,
          point: graphPosition(point),
          pointerStart: { x: event.clientX, y: event.clientY },
          origin: positions.get(nodeId),
          moved: false,
        };
      } else {
        gestureRef.current = { type: "pan", point, origin: panRef.current, moved: false };
      }
      return;
    }

    const pair = pointerPair();
    dragRef.current = null;
    gestureRef.current = {
      type: "pinch",
      startDistance: distance(pair),
      startMidpoint: midpoint(pair),
      startPan: panRef.current,
      startZoom: zoomRef.current,
      moved: true,
    };
  };
  const movePointer = (event) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    const viewportPoint = viewportPosition(event);
    if (!viewportPoint) return;
    pointersRef.current.set(event.pointerId, viewportPoint);

    if (pointersRef.current.size >= 2 && gestureRef.current?.type === "pinch") {
      const pair = pointerPair();
      const nextViewport = calculatePinchViewport({
        center,
        currentDistance: distance(pair),
        currentMidpoint: midpoint(pair),
        startDistance: gestureRef.current.startDistance,
        startMidpoint: gestureRef.current.startMidpoint,
        startPan: gestureRef.current.startPan,
        startZoom: gestureRef.current.startZoom,
      });
      panRef.current = nextViewport.pan;
      zoomRef.current = nextViewport.zoom;
      setPan(nextViewport.pan);
      onZoomChange(nextViewport.zoom);
      return;
    }

    const drag = dragRef.current;
    if (drag) {
      if (!drag.moved && !pointerMovementExceedsThreshold({
        current: { x: event.clientX, y: event.clientY },
        start: drag.pointerStart,
      })) return;
      drag.moved = true;
      const point = graphPosition(viewportPoint);
      const deltaX = point.x - drag.point.x;
      const deltaY = point.y - drag.point.y;
      setDraggedPositions((current) => ({ ...current, [drag.id]: { x: drag.origin.x + deltaX, y: drag.origin.y + deltaY } }));
      return;
    }

    const gesture = gestureRef.current;
    if (gesture?.type !== "pan") return;
    const deltaX = viewportPoint.x - gesture.point.x;
    const deltaY = viewportPoint.y - gesture.point.y;
    if (Math.hypot(deltaX, deltaY) > 2) gesture.moved = true;
    const nextPan = { x: gesture.origin.x + deltaX, y: gesture.origin.y + deltaY };
    panRef.current = nextPan;
    setPan(nextPan);
  };
  const endPointer = (event) => {
    const drag = dragRef.current;
    pointersRef.current.delete(event.pointerId);
    const selectedNodeId = nodeSelectedOnPointerEnd({
      cancelled: event.type === "pointercancel",
      drag,
      remainingPointerCount: pointersRef.current.size,
    });
    dragRef.current = null;

    if (pointersRef.current.size === 1) {
      const point = [...pointersRef.current.values()][0];
      gestureRef.current = { type: "pan", point, origin: panRef.current, moved: true };
      return;
    }

    gestureRef.current = null;
    if (selectedNodeId) onNodeClick(selectedNodeId);
  };

  return (
    <svg aria-label="Company relationship graph" className="relationship-svg h-full w-full cursor-grab active:cursor-grabbing" onPointerCancel={endPointer} onPointerDown={startPointer} onPointerMove={movePointer} onPointerUp={endPointer} ref={svgRef} role="img" style={{ touchAction: "none" }} viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}>
      <defs>
        <marker id="relationship-arrow" markerHeight="10" markerUnits="userSpaceOnUse" markerWidth="10" orient="auto" refX="9" refY="5">
          <path d="M0,0 L10,5 L0,10 Z" fill="#786f66" />
        </marker>
        <pattern id="david888-watermark" height="120" patternTransform="rotate(-18)" patternUnits="userSpaceOnUse" width="210">
          <text fill="#6f6258" fillOpacity="0.06" fontFamily="JetBrains Mono, Gen Jyuu Gothic, sans-serif" fontSize="22" fontWeight="700" letterSpacing="3" x="18" y="64">DAVID888</text>
        </pattern>
      </defs>
      <rect aria-hidden="true" fill="url(#david888-watermark)" height={viewBox.height} width={viewBox.width} x={viewBox.x} y={viewBox.y} />
      <g className="relationship-transform" transform={`translate(${pan.x} ${pan.y}) translate(${center.x} ${center.y}) scale(${zoom}) translate(${-center.x} ${-center.y})`}>
      {data.nodes.map((node) => {
        if (!node.data?.isRoot) return null;
        const position = positions.get(node.id);
        if (!position) return null;
        const nodeRadius = node.data?.radius || 22;
        return (
          <circle
            cx={position.x}
            cy={position.y}
            data-node-id={node.id}
            fill="#f3d3c7"
            key={`halo-${node.id}`}
            r={nodeRadius + 12}
          />
        );
      })}
      {data.edges.map((edge) => {
        const source = positions.get(edge.source);
        const target = positions.get(edge.target);
        if (!source || !target) return null;
        const dx = target.x - source.x;
        const dy = target.y - source.y;
        const distance = Math.hypot(dx, dy) || 1;
        const sourceRadius = nodesById.get(edge.source)?.data?.radius || (nodesById.get(edge.source)?.data?.isRoot ? 22 : 16);
        const targetRadius = nodesById.get(edge.target)?.data?.radius || (nodesById.get(edge.target)?.data?.isRoot ? 22 : 16);
        return <line key={edge.id} markerEnd="url(#relationship-arrow)" stroke="#b7aba0" strokeWidth="2" x1={source.x + (dx / distance) * sourceRadius} x2={target.x - (dx / distance) * targetRadius} y1={source.y + (dy / distance) * sourceRadius} y2={target.y - (dy / distance) * targetRadius} />;
      })}
      {data.nodes.map((node) => {
        const position = positions.get(node.id);
        if (!position) return null;
        const isRoot = node.data?.isRoot;
        const isCompany = node.data?.kind === "company";
        const fill = isRoot ? "#d97757" : isCompany ? "#2f7d6d" : "#877666";
        const label = String(node.data?.name || node.id);
        const geometry = readableLayout.geometries.get(node.id);
        const { radius: nodeRadius, fontSize, lineHeight, lines: labelLines, upstreamWidth, downstreamWidth } = geometry;
        const listing = node.data?.listing;
        const upstreamCount = node.data?.upstreamCount || 0;
        const downstreamCount = node.data?.downstreamCount || 0;
        const badgeY = position.y - nodeRadius - 23;
        const badgeLeft = position.x - (upstreamWidth + downstreamWidth + 5) / 2;
        return (
          <g
            className="graph-node cursor-grab active:cursor-grabbing"
            aria-label={label}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onNodeClick(node.id);
              }
            }}
            data-node-id={node.id}
            key={node.id}
          >
            {listing && (
              <circle
                cx={position.x}
                cy={position.y}
                fill="none"
                r={nodeRadius + 5}
                stroke="#FFB010"
                strokeDasharray={listing.market === "TPEx" ? "5 3" : undefined}
                strokeWidth="2.5"
              />
            )}
            <circle cx={position.x} cy={position.y} fill={fill} r={nodeRadius} stroke="#fff" strokeWidth="3" />
            {listing && (
              <g transform={`translate(${position.x} ${position.y + nodeRadius - 2})`}>
                <rect fill="#2B251A" height="15" rx="7.5" stroke="#FFB010" strokeWidth="1" width="52" x="-26" y="0" />
                <text fill="#FFB010" fontFamily="JetBrains Mono, Gen Jyuu Gothic, sans-serif" fontSize="9.5" fontWeight="700" textAnchor="middle" x="0" y="10.5">
                  {listing.market === "TPEx" ? "櫃" : listing.market === "TWSE" ? "市" : ""}{listing.code}
                </text>
              </g>
            )}
            <g transform={`translate(${badgeLeft} ${badgeY})`}>
              <rect fill="#eef2ff" height="18" rx="9" stroke="#c7d2fe" width={upstreamWidth} />
              <text fill="#4f46e5" fontFamily="JetBrains Mono, Gen Jyuu Gothic, sans-serif" fontSize="11" fontWeight="500" textAnchor="middle" x={upstreamWidth / 2} y="13">上 {upstreamCount}</text>
            </g>
            <g transform={`translate(${badgeLeft + upstreamWidth + 5} ${badgeY})`}>
              <rect fill="#e7f6f1" height="18" rx="9" stroke="#a7e3d3" width={downstreamWidth} />
              <text fill="#18765f" fontFamily="JetBrains Mono, Gen Jyuu Gothic, sans-serif" fontSize="11" fontWeight="500" textAnchor="middle" x={downstreamWidth / 2} y="13">下 {downstreamCount}</text>
            </g>
            <text fill={isRoot ? "#9a3412" : "#3f3933"} fontFamily="JetBrains Mono, Gen Jyuu Gothic, sans-serif" fontSize={fontSize} paintOrder="stroke" stroke="#faf8f5" strokeWidth="3" strokeLinejoin="round" fontWeight={isRoot ? 600 : 500} textAnchor="middle" x={position.x} y={position.y + nodeRadius + (listing ? 24 : 12) + fontSize}>{labelLines.map((line, index) => <tspan dy={index === 0 ? 0 : lineHeight} key={index} x={position.x}>{line}</tspan>)}</text>
          </g>
        );
      })}
      </g>
    </svg>
  );
}

function resolveCompanyFromQuery(requested, graphData, detailData, aliasData) {
  const trimmed = String(requested || "").trim();
  if (!trimmed) return "";
  if (graphData?.[trimmed] || detailData?.[trimmed]) return trimmed;
  const directAlias = aliasData?.[trimmed]?.[0]?.name || aliasData?.[trimmed.toUpperCase()]?.[0]?.name;
  if (directAlias) return directAlias;
  return trimmed;
}

function NetworkGraph() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { rememberCompany, setCompanyDetails, setSelectedCompany } = useCompany();
  const graphShareRef = useRef(null);
  const shareRequestIdRef = useRef(0);
  const [network, setNetwork] = useState({});
  const [details, setDetails] = useState({});
  const [detailsLoaded, setDetailsLoaded] = useState(false);
  const [aliases, setAliases] = useState({});
  const [company, setCompany] = useState("");
  const [mode, setMode] = useState("both");
  const [expandedNodes, setExpandedNodes] = useState(() => new Set());
  const [activeNode, setActiveNode] = useState("");
  const [localZoom, setLocalZoom] = useState(1);
  const [localMapResetKey, setLocalMapResetKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);
  const [shareMessage, setShareMessage] = useState("");
  const [shareDialogState, setShareDialogState] = useState({
    isOpen: false,
    blob: null,
    imageUrl: null,
    shareUrl: null,
    uploadError: null,
    isUploading: false,
  });
  const [error, setError] = useState("");
  const requestedCompany = searchParams.get("company") || location.state?.company;
  const requestedCompanyRef = useRef(requestedCompany);
  requestedCompanyRef.current = requestedCompany;

  useEffect(() => {
    let active = true;
    loadGraph().then((graphData) => {
      if (!active) return;
      setNetwork(graphData);
      const latestReq = requestedCompanyRef.current;
      setCompany(latestReq || firstConnectedEntity(graphData));
      setIsLoading(false);
      loadCompanyDetails()
        .then((detailData) => active && setDetails(detailData))
        .catch(() => {})
        .finally(() => active && setDetailsLoaded(true));
      loadCompanyAliases().then((aliasData) => active && setAliases(aliasData)).catch(() => {});
    }).catch((loadError) => {
      if (active) {
        setError(loadError.message || "Unable to load the network dataset.");
        setIsLoading(false);
      }
    });
    return () => { active = false; };
  }, []);

  const listingsByName = useMemo(() => {
    const index = new Map();
    Object.entries(aliases).forEach(([lookup, records]) => {
      (records || []).forEach(({ code, market, name }) => {
        if (!code || !name) return;
        const current = index.get(name) || [];
        let existing = current.find((r) => r.code === code && r.market === market);
        if (!existing) {
          existing = { code, market, alias: lookup !== code ? lookup : null };
          current.push(existing);
        } else if (!existing.alias && lookup !== code) {
          existing.alias = lookup;
        }
        index.set(name, current);
      });
    });
    index.forEach((records) => records.sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true })));
    return index;
  }, [aliases]);

  useEffect(() => {
    if (!Object.keys(network).length) return;
    if (requestedCompany) {
      setCompany(resolveCompanyFromQuery(requestedCompany, network, details, aliases));
    } else {
      setCompany((prev) => prev || firstConnectedEntity(network));
    }
  }, [aliases, details, network, requestedCompany]);

  useEffect(() => {
    shareRequestIdRef.current += 1;
    setExpandedNodes(new Set());
    setLocalZoom(1);
    setActiveNode(company || "");
    setShareMessage("");
    setShareDialogState((curr) => (curr.isOpen ? { ...curr, isOpen: false, isUploading: false } : curr));
  }, [company, mode]);

  useEffect(() => {
    setSelectedCompany(company || null);
    setCompanyDetails(company ? details[company] || null : null);
    if (company) rememberCompany(company, details[company] || null);
  }, [company, details, rememberCompany, setCompanyDetails, setSelectedCompany]);

  useEffect(() => {
    document.title = companyPageTitle(company || requestedCompany);
    return () => { document.title = companyPageTitle(""); };
  }, [company, requestedCompany]);

  const graphData = useMemo(
    () => makeGraphData(network, company, mode, details, expandedNodes, listingsByName),
    [company, details, expandedNodes, listingsByName, mode, network],
  );

  useEffect(() => {
    setShareMessage("");
  }, [graphData]);

  const currentView = VIEW_OPTIONS.find((option) => option.id === mode);
  const toggleExpandedNode = useCallback((id) => {
    setExpandedNodes((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const selectExpansionNode = useCallback((id) => {
    setActiveNode(id);
    toggleExpandedNode(id);
  }, [toggleExpandedNode]);
  const activeNodeConnections = useMemo(() => {
    if (!activeNode) return null;
    const node = network[activeNode] || { in: [], out: [] };
    return {
      incoming: mode === "outvest" ? [] : node.in || [],
      outgoing: mode === "invest" ? [] : node.out || [],
    };
  }, [activeNode, mode, network]);

  const zoom = (factor) => setLocalZoom((current) => clampZoom(current * factor));
  const resetGraph = () => {
    setExpandedNodes(new Set());
    setLocalZoom(1);
    setLocalMapResetKey((current) => current + 1);
  };

  const shareGraph = async () => {
    if (isSharing) return;
    setShareMessage("");

    if (!graphShareRef.current) return;
    const requestId = ++shareRequestIdRef.current;
    setIsSharing(true);

    try {
      await document.fonts?.ready;
      const blob = await toBlob(graphShareRef.current, {
        backgroundColor: "#faf8f5",
        cacheBust: true,
        filter: (node) => node?.dataset?.shareExclude !== "true",
        pixelRatio: Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)),
      });
      if (shareRequestIdRef.current !== requestId) return;
      if (!blob) throw new Error("Unable to create graph image.");

      const pageUrl = typeof window !== "undefined" ? window.location.href : buildGraphShareUrl(company);

      // Open share dialog with local preview
      setShareDialogState({
        isOpen: true,
        blob,
        imageUrl: null,
        shareUrl: null,
        uploadError: null,
        isUploading: true,
      });

      // Background upload to 888box
      const boxResult = await uploadGraphToBox({
        blob,
        fileName: graphShareFileName(company),
        company,
        pageUrl,
      });
      if (shareRequestIdRef.current !== requestId) return;

      if (boxResult.success) {
        setShareDialogState((curr) => (
          curr.isOpen
            ? {
                ...curr,
                imageUrl: boxResult.imageUrl,
                shareUrl: boxResult.shareUrl,
                isUploading: false,
              }
            : curr
        ));
      } else {
        setShareDialogState((curr) => (
          curr.isOpen
            ? {
                ...curr,
                uploadError: boxResult.error,
                isUploading: false,
              }
            : curr
        ));
      }
    } catch (shareError) {
      if (shareRequestIdRef.current === requestId && shareError?.name !== "AbortError") {
        setShareMessage("無法產生分享圖片，請稍後再試。");
      }
    } finally {
      if (shareRequestIdRef.current === requestId) {
        setIsSharing(false);
      }
    }
  };

  if (isLoading) return <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 text-muted-foreground"><LoaderCircle className="size-8 animate-spin text-[#9A3412]" /><p className="text-base">Loading relationship data…</p></div>;
  if (error) return <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-6 text-base text-destructive">{error}</div>;

  const rootNodeEdges = network[company] || { in: [], out: [] };
  const hasOppositeEdges =
    (mode === "invest" && (rootNodeEdges.out?.length || 0) > 0) ||
    (mode === "outvest" && (rootNodeEdges.in?.length || 0) > 0);
  const emptyGraphDescription = hasOppositeEdges
    ? `${company} 在「${currentView?.label}」方向沒有關聯，可切換至「All relationships」查看另一側法人紀錄。`
    : details[company]
      ? `${company} 已有公司登記資料，但目前關係索引沒有可連出的法人代表紀錄，因此沒有邊可以畫出。`
      : `目前索引中查無「${company}」的登記或法人代表關聯紀錄，請確認公司完整登記名稱或股票代號。`;

  return (
    <div className="company-network-page fade-in">
      <div className="relationship-heading"><Header actions={<div className="flex flex-wrap gap-2"><Button onClick={() => navigate("/index")} variant="outline"><ArrowLeft />Back to index</Button><Button disabled={isSharing} onClick={shareGraph}><Share2 />{isSharing ? "產生中…" : "分享"}</Button><Button onClick={() => window.print()} variant="outline"><Printer />列印</Button></div>} title={company || "Relationship graph"} /></div>
      {shareMessage && <p aria-live="polite" className="mb-3 text-right text-base text-muted-foreground">{shareMessage}</p>}
      <div className={`relationship-grid grid gap-5 ${activeNode ? "xl:grid-cols-[minmax(0,1fr)_20rem]" : ""}`}>
        <Card className="relationship-card min-w-0 overflow-hidden" ref={graphShareRef}>
          <CardHeader className="border-b border-border/70 bg-muted/20 px-5 py-4 sm:px-6">
            <form
              className="mb-4 flex flex-wrap gap-2"
              data-share-exclude="true"
              onSubmit={(e) => e.preventDefault()}
              tooldescription="Switch the company relationship graph direction between all relationships, upstream incoming links, and downstream outgoing links"
              toolname="switch_relationship_view"
            >
              {VIEW_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = option.id === mode;
                return (
                  <Button
                    className="gap-2"
                    key={option.id}
                    onClick={() => setMode(option.id)}
                    size="sm"
                    toolparamdescription={`View ${option.label} (${option.hint})`}
                    type="button"
                    variant={active ? "default" : "outline"}
                  >
                    <Icon className="size-3.5" />
                    {option.label}
                  </Button>
                );
              })}
            </form>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Network className="size-4 text-[#9A3412]" />
                  {company} · {currentView?.label}
                </CardTitle>
                <p className="mt-1 text-base text-muted-foreground">
                  {graphData.nodes.length} nodes · {graphData.edges.length} links · 圓球大小為此視圖中的相對資本額
                </p>
              </div>
              <Badge className="hidden sm:inline-flex" variant="outline">
                {currentView?.hint}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0"><div className="relationship-canvas relative h-[560px] w-full overflow-hidden bg-[#FFF9E8] md:h-[640px]">
            {graphData.edges.length > 0 && (
              <div className="local-map-shell absolute inset-0 z-[1] p-3 sm:p-5">
                <LocalRelationshipMap
                  data={graphData}
                  key={`${company}-${mode}-${localMapResetKey}`}
                  onNodeClick={selectExpansionNode}
                  onZoomChange={setLocalZoom}
                  zoom={localZoom}
                />
              </div>
            )}
            {graphData.edges.length === 0 && (
              <div className="absolute inset-0 z-10 flex items-center justify-center p-6">
                <div className="max-w-sm rounded-2xl border border-border/80 bg-background/95 p-6 text-center shadow-sm">
                  <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-[#FFF0CC] text-[#9A3412]"><Building2 className="size-5" /></span>
                  <p className="mt-3 text-base font-semibold">尚無可視化的法人關係</p>
                  <p className="mt-2 text-base leading-6 text-muted-foreground">{emptyGraphDescription}</p>
                </div>
              </div>
            )}

          </div>
            <div className="relationship-toolbar flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-[#FFFDF7] px-4 py-2" data-share-exclude="true">
              <div className="flex flex-wrap items-center gap-2 text-base text-muted-foreground"><span className="size-2 rounded-full bg-[#d97757]" /> Focus <span className="size-2 rounded-full bg-[#2f7d6d]" /> Company <span className="size-2 rounded-full bg-[#877666]" /> Entity <span className="inline-block size-2.5 rounded-full border-2 border-[#FFB010]" /> 上市櫃 <span>· 拖曳移動、雙指縮放</span></div>
              <div className="flex gap-1"><Button aria-label="Zoom out" onClick={() => zoom(0.8)} size="icon" variant="ghost"><Minus /></Button><Button aria-label="Reset graph expansion" onClick={resetGraph} size="icon" variant="ghost"><RefreshCw /></Button><Button aria-label="Zoom in" onClick={() => zoom(1.2)} size="icon" variant="ghost"><Plus /></Button></div>
            </div>
          </CardContent>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-[#FFFDF7] px-5 py-3 text-base text-muted-foreground"><span>資料為公司／法人關係索引，不代表已驗證持股、控制或投資關係。</span><span>taiwan-company-network.david888.com</span></div>
        </Card>
        <aside className="relationship-details space-y-5">
          {activeNode && activeNodeConnections && (
            <Card>
              <CardHeader className="flex flex-row items-start justify-between px-5 pb-3 pt-5">
                <div>
                  <CardTitle className="text-base">
                    {activeNode === company ? "焦點實體" : "已選取實體"}
                  </CardTitle>
                  <p className="text-base leading-6 text-muted-foreground">
                    {activeNode === company ? "目前關係圖的核心公司與結構分析。" : "點擊圖譜節點開啟之實體資訊與關聯。"}
                  </p>
                </div>
                <Button
                  aria-label="關閉側邊欄"
                  className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={() => setActiveNode("")}
                  size="icon"
                  variant="ghost"
                >
                  <X className="size-4" />
                </Button>
              </CardHeader>
              <CardContent className="space-y-4 px-5 pb-5">
                <EntityDetails connections={activeNodeConnections} details={details} detailsLoaded={detailsLoaded} listingsByName={listingsByName} name={activeNode} />
                <Separator />
                <ExpansionEntityList icon={ArrowDownLeft} label="Upstream entities" listingsByName={listingsByName} names={activeNodeConnections.incoming} tone="text-[#9A3412]" />
                <ExpansionEntityList icon={ArrowUpRight} label="Downstream entities" listingsByName={listingsByName} names={activeNodeConnections.outgoing} tone="text-teal-700" />
              </CardContent>
            </Card>
          )}
        </aside>
      </div>
      <GraphShareDialog
        blob={shareDialogState.blob}
        company={company}
        imageUrl={shareDialogState.imageUrl}
        isOpen={shareDialogState.isOpen}
        isUploading={shareDialogState.isUploading}
        onClose={() => {
          shareRequestIdRef.current += 1;
          setShareDialogState((curr) => ({ ...curr, isOpen: false, isUploading: false }));
        }}
        pageUrl={typeof window !== "undefined" ? window.location.href : buildGraphShareUrl(company)}
        shareUrl={shareDialogState.shareUrl}
        uploadError={shareDialogState.uploadError}
      />
    </div>
  );
}

export default NetworkGraph;
