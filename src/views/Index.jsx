import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  Building2,
  Database,
  Network,
  Search,
  TrendingUp,
  X,
} from "lucide-react";

import Header from "components/Headers/Header.jsx";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { loadCompanyAliases, loadCompanyDetails, loadGraph } from "@/lib/companyData";
import { useImeGuard } from "@/lib/ime";
import { useCompany } from "context/CompanyContext";

const zhCollator = new Intl.Collator("zh-Hant");
const codeCollator = new Intl.Collator("en", { numeric: true });
const VALID_MARKET_FILTERS = new Set(["all", "listed", "TWSE", "TPEx"]);

function NetworkStat({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/70 px-4 py-3">
      <span className="flex size-9 items-center justify-center rounded-lg bg-[#FFF0CC] text-[#9A3412]">
        <Icon className="size-4" />
      </span>
      <div>
        <p className="text-lg font-semibold tracking-tight">{value.toLocaleString()}</p>
        <p className="text-base text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function ListingBadge({ listing }) {
  if (!listing) return null;
  const isTpex = listing.market === "TPEx";
  const isTwse = listing.market === "TWSE";
  return (
    <Badge
      className={`shrink-0 font-mono text-sm ${
        isTpex
          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
          : "border-[#DDC58B] bg-[#FFF0CC] text-[#9A3412]"
      }`}
      variant="outline"
    >
      {isTpex ? "上櫃" : isTwse ? "上市" : listing.market || "掛牌"} {listing.code}
    </Badge>
  );
}

function CompanyCard({ aliases, listing, name, connected, hasCompanyRecord, onClick }) {
  return (
    <button
      className="group flex w-full items-center justify-between gap-4 rounded-xl border border-border/70 bg-card px-4 py-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onClick}
      type="button"
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate text-base font-medium text-foreground">{name || "Unnamed entity"}</span>
          <ListingBadge listing={listing} />
        </span>
        <span className="mt-1 flex items-center gap-1.5 text-base text-muted-foreground">
          <span className={`size-1.5 rounded-full ${connected ? "bg-emerald-500" : "bg-[#DDC58B]"}`} />
          {connected ? "Connected entity" : hasCompanyRecord ? "Company record" : "Indexed entity"}
        </span>
        {aliases.length > 0 && (
          <span className="mt-1 block truncate text-base text-[#9A3412]">{aliases.join(" · ")}</span>
        )}
      </span>
      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition group-hover:text-[#9A3412]" />
    </button>
  );
}

const MARKET_FILTERS = [
  { id: "all", label: "全部實體" },
  { id: "listed", label: "僅看上市櫃" },
  { id: "TWSE", label: "上市 TWSE" },
  { id: "TPEx", label: "上櫃 TPEx" },
];

function CompanyList() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { setCompanyDetails, setSelectedCompany } = useCompany();
  const [graph, setGraph] = useState({});
  const [details, setDetails] = useState({});
  const [aliases, setAliases] = useState({});
  const [query, setQuery] = useState(() => searchParams.get("query") || "");
  const [marketFilter, setMarketFilter] = useState(() => {
    const raw = searchParams.get("market") || "all";
    return VALID_MARKET_FILTERS.has(raw) ? raw : "all";
  });
  const [visibleCount, setVisibleCount] = useState(24);
  const [isLoading, setIsLoading] = useState(true);
  const [aliasesLoading, setAliasesLoading] = useState(true);
  const [error, setError] = useState("");
  const deferredQuery = useDeferredValue(query);
  const ime = useImeGuard();

  useEffect(() => {
    const next = new URLSearchParams();
    if (query.trim()) next.set("query", query.trim());
    if (marketFilter !== "all") next.set("market", marketFilter);
    setSearchParams(next, { replace: true });
  }, [marketFilter, query, setSearchParams]);

  useEffect(() => {
    setCompanyDetails(null);
    setSelectedCompany(null);
    let active = true;

    loadGraph()
      .then((graphData) => {
        if (active) setGraph(graphData);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || "Unable to load the network dataset.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    loadCompanyDetails()
      .then((detailsData) => {
        if (active) setDetails(detailsData);
      })
      .catch(() => {
        // The relationship index remains searchable if company details are unavailable.
      });

    loadCompanyAliases()
      .then((aliasData) => {
        if (active) setAliases(aliasData);
      })
      .catch(() => {
        // Alias matches are optional; registered names remain searchable.
      })
      .finally(() => {
        if (active) setAliasesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [setCompanyDetails, setSelectedCompany]);

  const entities = useMemo(() => {
    const graphNames = Object.keys(graph).filter(Boolean);
    const seen = new Set(graphNames);
    const detailOnlyNames = Object.keys(details).filter((name) => name && !seen.has(name));
    return [...graphNames, ...detailOnlyNames];
  }, [details, graph]);

  const aliasesByName = useMemo(() => {
    const index = new Map();
    Object.entries(aliases).forEach(([alias, records]) => {
      records.forEach(({ name }) => {
        const current = index.get(name) || [];
        if (!current.includes(alias)) current.push(alias);
        index.set(name, current);
      });
    });
    return index;
  }, [aliases]);

  const listingsByName = useMemo(() => {
    const index = new Map();
    Object.values(aliases).forEach((records) => {
      records.forEach(({ code, market, name }) => {
        if (!code || !name) return;
        const current = index.get(name) || [];
        if (!current.some((record) => record.code === code && record.market === market)) {
          current.push({ code, market });
        }
        index.set(name, current);
      });
    });
    index.forEach((records) => records.sort((left, right) => codeCollator.compare(left.code, right.code)));
    return index;
  }, [aliases]);

  const listedNamesSorted = useMemo(() => {
    return [...listingsByName.keys()].sort((left, right) => {
      const lc = listingsByName.get(left)?.[0]?.code || "";
      const rc = listingsByName.get(right)?.[0]?.code || "";
      return codeCollator.compare(lc, rc) || zhCollator.compare(left, right);
    });
  }, [listingsByName]);

  const stats = useMemo(() => {
    const connected = entities.filter((name) => {
      const node = graph[name];
      return node?.in?.length || node?.out?.length;
    }).length;
    return {
      total: entities.length,
      connected,
      companyRecords: Object.keys(details).length,
      listed: listingsByName.size,
    };
  }, [details, entities, graph, listingsByName]);

  const filteredEntities = useMemo(() => {
    const terms = deferredQuery
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    // Fast path for listed-only filters: iterate only the ~1,861 listed companies instead of 1.73M entities
    if (marketFilter !== "all") {
      return listedNamesSorted.filter((name) => {
        const companyListings = listingsByName.get(name) || [];
        if (marketFilter === "TWSE" && !companyListings.some((l) => l.market === "TWSE")) return false;
        if (marketFilter === "TPEx" && !companyListings.some((l) => l.market === "TPEx")) return false;
        if (!terms.length) return true;
        const normalized = name.toLocaleLowerCase();
        const companyAliases = aliasesByName.get(name) || [];
        return terms.every((term) => (
          normalized.includes(term) || companyAliases.some((alias) => alias.toLocaleLowerCase().includes(term))
        ));
      });
    }

    // Fast path for default unfiltered view: put sorted listed companies first without blocking UI sorting 1.73M strings
    if (!terms.length) {
      const listedSet = new Set(listedNamesSorted);
      const unlisted = entities.filter((name) => !listedSet.has(name));
      return [...listedNamesSorted, ...unlisted];
    }

    const matches = entities.filter((name) => {
      const normalized = name.toLocaleLowerCase();
      const companyAliases = aliasesByName.get(name) || [];
      return terms.every((term) => (
        normalized.includes(term) || companyAliases.some((alias) => alias.toLocaleLowerCase().includes(term))
      ));
    });
    if (matches.length > 5000) {
      // Prioritize listed matches without sorting huge intermediate result sets on main thread
      const listedMatches = [];
      const otherMatches = [];
      for (const name of matches) {
        if (listingsByName.has(name)) listedMatches.push(name);
        else otherMatches.push(name);
      }
      listedMatches.sort((a, b) =>
        codeCollator.compare(listingsByName.get(a)?.[0]?.code || "", listingsByName.get(b)?.[0]?.code || ""),
      );
      return [...listedMatches, ...otherMatches];
    }
    return matches.sort((left, right) => {
      const leftListing = listingsByName.get(left)?.[0];
      const rightListing = listingsByName.get(right)?.[0];
      if (Boolean(leftListing) !== Boolean(rightListing)) return leftListing ? -1 : 1;
      if (leftListing && rightListing) return codeCollator.compare(leftListing.code, rightListing.code);
      return zhCollator.compare(left, right);
    });
  }, [aliasesByName, deferredQuery, entities, listedNamesSorted, listingsByName, marketFilter]);

  const openEntity = (name) => {
    setSelectedCompany(name);
    setCompanyDetails(details[name] || null);
    navigate(`/graph?company=${encodeURIComponent(name)}`);
  };

  const resolveTopMatchSync = (rawText) => {
    const trimmed = String(rawText || "").trim();
    if (!trimmed) return filteredEntities[0] || "";
    const exactAlias = aliases[trimmed]?.[0]?.name || aliases[trimmed.toUpperCase()]?.[0]?.name;
    if (exactAlias) return exactAlias;
    if (graph[trimmed] || details[trimmed]) return trimmed;
    const terms = trimmed.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    for (const [alias, records] of Object.entries(aliases)) {
      const low = alias.toLocaleLowerCase();
      if (terms.every((t) => low.includes(t)) && records?.[0]?.name) {
        return records[0].name;
      }
    }
    if (deferredQuery === rawText && filteredEntities.length > 0) {
      return filteredEntities[0];
    }
    for (const name of entities) {
      const low = name.toLocaleLowerCase();
      if (terms.every((t) => low.includes(t))) return name;
    }
    return "";
  };

  const waitingForAliases = marketFilter !== "all" && aliasesLoading;

  return (
    <div className="fade-in">
      <Header
        description="Search the indexed network, then open an entity to inspect its direct relationships and two-hop neighbourhood."
        eyebrow="Network directory"
        title="Explore companies and relationships"
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <NetworkStat icon={Database} label="Searchable entities" value={stats.total} />
        <NetworkStat icon={Network} label="Connected entities" value={stats.connected} />
        <NetworkStat icon={Building2} label="Company records" value={stats.companyRecords} />
        <NetworkStat icon={TrendingUp} label="上市櫃公司 (TWSE/TPEx)" value={stats.listed} />
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border/70 bg-muted/20 px-5 py-5 sm:px-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="size-4 text-[#9A3412]" />
                Company and entity index
              </CardTitle>
              <p className="mt-1 text-base text-muted-foreground">
                {waitingForAliases
                  ? "Loading listed company index..."
                  : query || marketFilter !== "all"
                    ? `${filteredEntities.length.toLocaleString()} matches`
                    : "Search company records and the relationship index"}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {MARKET_FILTERS.map((opt) => (
                  <Button
                    key={opt.id}
                    onClick={() => {
                      setMarketFilter(opt.id);
                      setVisibleCount(24);
                    }}
                    size="sm"
                    type="button"
                    variant={marketFilter === opt.id ? "default" : "outline"}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>
            <form
              action="/index"
              className="relative w-full md:max-w-sm"
              method="GET"
              onSubmit={(event) => {
                event.preventDefault();
                if (ime.shouldIgnoreSubmit()) return;
                const hit = resolveTopMatchSync(query);
                if (hit) openEntity(hit);
              }}
              role="search"
              tooldescription="Search Taiwan companies and legal entities in the directory by registered name, stock code, or alias"
              toolname="search_companies_form"
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search entities"
                className="h-10 bg-background pl-9 pr-10"
                name="query"
                onChange={(event) => {
                  setQuery(event.target.value);
                  setVisibleCount(24);
                }}
                onCompositionEnd={ime.onCompositionEnd}
                onCompositionStart={ime.onCompositionStart}
                onKeyDown={(event) =>
                  ime.handleEnterKeyDown(event, () => {
                    const hit = resolveTopMatchSync(query);
                    if (hit) openEntity(hit);
                  })
                }
                placeholder="Search by registered company name..."
                toolparamdescription="Registered company name, stock code (e.g. 2330), or alias to search"
                value={query}
              />
              {query && (
                <Button
                  aria-label="Clear search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground"
                  onClick={() => {
                    setQuery("");
                    setVisibleCount(24);
                  }}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <X />
                </Button>
              )}
            </form>
          </div>
        </CardHeader>

        <CardContent className="p-5 sm:p-6">
          {(isLoading || waitingForAliases) && (
            <Skeleton className="h-44 w-full rounded-xl" />
          )}

          {!isLoading && !waitingForAliases && error && (
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-5 text-base text-destructive">
              {error}
            </div>
          )}

          {!isLoading && !waitingForAliases && !error && filteredEntities.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-12 text-center">
              <Search className="mx-auto size-8 text-muted-foreground" />
              <p className="mt-3 font-medium">No entities found</p>
              <p className="mt-1 text-base text-muted-foreground">Try a shorter or different search term.</p>
            </div>
          )}

          {!isLoading && !waitingForAliases && !error && filteredEntities.length > 0 && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredEntities.slice(0, visibleCount).map((name) => {
                  const node = graph[name];
                  const connected = Boolean(node?.in?.length || node?.out?.length);
                  return (
                    <CompanyCard
                      aliases={aliasesByName.get(name) || []}
                      connected={connected}
                      hasCompanyRecord={Boolean(details[name])}
                      key={name}
                      listing={listingsByName.get(name)?.[0]}
                      name={name}
                      onClick={() => openEntity(name)}
                    />
                  );
                })}
              </div>
              {visibleCount < filteredEntities.length && (
                <div className="mt-6 flex justify-center">
                  <Button
                    onClick={() => setVisibleCount((count) => count + 24)}
                    variant="outline"
                  >
                    Load more
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <div className="mt-4 flex items-center justify-between text-base text-muted-foreground">
        <span>Search includes company records and the relationship index.</span>
        <Badge className="hidden sm:inline-flex" variant="outline">Open data explorer</Badge>
      </div>
    </div>
  );
}

export default CompanyList;
