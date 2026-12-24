import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gzipSync } from "node:zlib";

import {
  clearTwCompanyCache,
  computeCompanyAgeYears,
  fetchTwCompanyRecord,
  formatTwAmount,
  normalizeTaxId,
  shardPrefixForTaxId,
} from "./twcompanyClient.js";

describe("twcompanyClient", () => {
  it("normalizes and zero-pads tax IDs to 8 digits", () => {
    assert.equal(normalizeTaxId("5"), "00000005");
    assert.equal(normalizeTaxId(123456), "00123456");
    assert.equal(normalizeTaxId(" 2453-6806 "), "24536806");
    assert.equal(normalizeTaxId(""), null);
    assert.equal(normalizeTaxId("123456789"), null);
    assert.equal(shardPrefixForTaxId("5"), "000");
    assert.equal(shardPrefixForTaxId("24536806"), "245");
  });

  it("decompresses gzipped sharded JSON and reads normalized entry", async () => {
    clearTwCompanyCache();
    const payload = {
      prefix: "245",
      records: {
        "24536806": {
          name: "歐噴有限公司",
          status: "核准設立",
          founded: "2015-03-10",
          capital: 1000000,
          tax_industries: ["電腦系統設計服務業"],
        },
      },
    };
    const gz = gzipSync(JSON.stringify(payload));
    let requestedUrl = "";
    const mockFetch = async (url) => {
      requestedUrl = url;
      return new Response(gz, {
        status: 200,
        headers: { "content-type": "application/gzip" },
      });
    };

    const rec = await fetchTwCompanyRecord("24536806", { fetchImpl: mockFetch });
    assert.match(requestedUrl, /\/data\/by_prefix\/245\.json\.gz$/);
    assert.equal(rec.taxId, "24536806");
    assert.equal(rec.name, "歐噴有限公司");
    assert.equal(rec.status, "核准設立");
    assert.deepEqual(rec.tax_industries, ["電腦系統設計服務業"]);
  });

  it("returns null gracefully when shard is 404 or network fails", async () => {
    clearTwCompanyCache();
    const missing = await fetchTwCompanyRecord("99912345", {
      noCache: true,
      fetchImpl: async () => new Response("Not Found", { status: 404 }),
    });
    assert.equal(missing, null);

    const errored = await fetchTwCompanyRecord("99912345", {
      noCache: true,
      fetchImpl: async () => {
        throw new Error("network down");
      },
    });
    assert.equal(errored, null);
  });

  it("computes company age and formats NT$ capital cleanly", () => {
    const age = computeCompanyAgeYears("2020-01-01", new Date("2026-07-02T00:00:00Z"));
    assert.ok(age >= 6.4 && age <= 6.6);
    assert.equal(formatTwAmount(250000000), "NT$ 2.5 億");
    assert.equal(formatTwAmount(1500000), "NT$ 150 萬");
  });
});
