import test from "node:test"; import assert from "node:assert"; import { createRequire } from "node:module"; import { readFileSync } from "node:fs"; import vm from "node:vm";
import { tidy, merge, slug, STATES } from "../scripts/update-mandi.mjs";
const { SYMPTOM_GUIDE, symptomMatches } = createRequire(import.meta.url)("../js/guide.js");
const box = {}; vm.runInNewContext(readFileSync(new URL("../js/data.js", import.meta.url), "utf8") + ";this.CROPS=CROPS;this.ST=STATES", box);
const rec = (m, p, d = "24/12/2026") => ({ district: "Kolar", market: m, commodity: "Tomato", variety: "Local", arrival_date: d, min_price: p - 100, modal_price: p, max_price: p + 100 });
test("tidies rows and drops bad ones", () => { const r = tidy([rec("Kolar", 1800), rec("", 1), { market: "X" }]); assert.equal(r.length, 1); assert.equal(r[0][4], "2026-12-24"); });
test("an empty reply keeps the old prices", () => { const old = { date: "2026-12-23", rows: [1] }; assert.equal(merge(old, [], true, ""), old); });
test("history holds a daily median and at most 60 days", () => {
  let s = null; for (let i = 0; i < 70; i++) { const d = new Date(Date.UTC(2026, 0, 1 + i)); s = merge(s, tidy([1000, 1200, 5000].map(p => rec("M", p + i, `${d.getUTCDate()}/${d.getUTCMonth() + 1}/2026`))), true, "x"); }
  const h = Object.entries(s.hist.Tomato); assert.equal(h.length, 60); assert.equal(h.at(-1)[1], 1269);
});
test("sample data never replaces full data from the same day", () => { const f = merge(null, tidy([rec("A", 1000), rec("B", 1100)]), true, ""); assert.equal(merge(f, tidy([rec("A", 1000)]), false, ""), f); });
test("every state in the app is fetched", () => assert.deepEqual(box.ST.filter(s => s !== "Other").map(slug), STATES.map(slug)));
test("guide only names crops the app knows", () => SYMPTOM_GUIDE.forEach(g => (g.c || []).forEach(c => assert.ok(box.CROPS.includes(c), c))));
test("guide finds the likely problem", () => {
  assert.equal(symptomMatches("Tomato", "Yellow spots with brown rings on lower leaves")[0].g.n, "Early blight");
  assert.equal(symptomMatches("Maize", "caterpillar in the whorl, ragged holes")[0].g.n, "Fall armyworm");
  assert.equal(symptomMatches("Paddy", "zzz").length, 0);
});
