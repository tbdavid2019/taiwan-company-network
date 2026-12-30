import assert from "node:assert/strict";
import test from "node:test";
import { buildCompanyShards, buildListedTaxIdIndex, shardFileName } from "./build-static-api.mjs";

test("shardFileName uses the first Unicode code point", () => {
  assert.equal(shardFileName("中聯油脂股份有限公司"), "4e2d.json");
  assert.equal(shardFileName("𠀀測試公司"), "20000.json");
});

test("buildCompanyShards combines details, aliases, and relationships", () => {
  const result = buildCompanyShards({
    aliases: {
      "2330": [{ code: "2330", market: "TWSE", name: "台灣積體電路製造股份有限公司" }],
    },
    details: {
      "中聯油脂股份有限公司": {
        id: "89480404",
        資本總額: 1600000000,
        實收資本額: 1200000000,
        設立: "1994-06-01",
        變更: "2025-11-10",
        機關: "經濟部商業發展署",
        營業項目: ["食用油脂製造業"],
      },
      "台灣積體電路製造股份有限公司": { id: "22099131" },
    },
    graph: {
      "中聯油脂股份有限公司": { in: ["泰山企業股份有限公司"], out: [] },
    },
  });

  assert.equal(result.index.companyShards["中"], "companies/4e2d.json");
  const rec = result.shards.get("中").data["中聯油脂股份有限公司"];
  assert.equal(rec.id, "89480404");
  assert.equal(rec.foundedAt, "1994-06-01");
  assert.equal(rec.authority, "經濟部商業發展署");
  assert.deepEqual(rec.businessItems, ["食用油脂製造業"]);
  assert.deepEqual(rec.relationships.upstream, ["泰山企業股份有限公司"]);
  assert.deepEqual(
    result.shards.get("台").data["台灣積體電路製造股份有限公司"].aliases,
    [{ code: "2330", market: "TWSE" }],
  );
});

test("buildListedTaxIdIndex maps direct listed companies and subsidiary parents by 8-digit tax ID", () => {
  const idx = buildListedTaxIdIndex({
    aliases: {
      "5212": [{ code: "5212", market: "TPEx", name: "凌網科技股份有限公司" }],
      "凌網": [{ code: "5212", market: "TPEx", name: "凌網科技股份有限公司" }],
    },
    details: {
      "凌網科技股份有限公司": { id: "16541333" },
      "凌網資訊股份有限公司": { id: "56610834" },
    },
    graph: {
      "凌網科技股份有限公司": { in: [], out: ["凌網資訊股份有限公司"] },
      "凌網資訊股份有限公司": { in: ["凌網科技股份有限公司"], out: [] },
    },
    generatedAt: "2026-12-30T00:00:00Z",
  });

  assert.equal(idx.count, 1);
  assert.equal(idx.byTaxId["16541333"].code, "5212");
  assert.equal(idx.byTaxId["16541333"].symbol, "5212.TWO");
  assert.equal(idx.byTaxId["16541333"].alias, "凌網");
  assert.equal(idx.affiliatedCount, 1);
  assert.equal(idx.affiliatedByTaxId["56610834"].parents[0].code, "5212");
});
