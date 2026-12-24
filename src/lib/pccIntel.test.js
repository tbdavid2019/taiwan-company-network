import assert from "node:assert/strict";
import test from "node:test";
import {
  formatTwdCompact,
  intelCompanyKey,
  shardForCompanyKey,
  taiwanTenderCompanyUrl,
} from "./pccIntel.js";

test("intelCompanyKey prefers 8-digit tax id and falls back to NAME:", () => {
  assert.equal(intelCompanyKey({ id: "53634329", name: "九羿有限公司" }), "53634329");
  assert.equal(intelCompanyKey({ id: "", name: "測試機構" }), "NAME:測試機構");
  assert.equal(intelCompanyKey({}), "");
});

test("shardForCompanyKey routes 8-digit ids to 2-digit prefix", () => {
  assert.equal(shardForCompanyKey("53634329"), "53");
  assert.equal(shardForCompanyKey("NAME:測試機構"), "other");
});

test("taiwanTenderCompanyUrl builds deep link into Competitive Intel tab", () => {
  assert.equal(
    taiwanTenderCompanyUrl({ id: "53634329", name: "九羿有限公司" }),
    "https://tbdavid2019.github.io/taiwan-tender/?tab=intel&company=53634329",
  );
});

test("formatTwdCompact formats large TWD totals", () => {
  assert.equal(formatTwdCompact(188561320), "1.89 億");
  assert.equal(formatTwdCompact(2897652), "290 萬");
});
