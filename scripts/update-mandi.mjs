// Saves the day's mandi prices to data/mandi/<state>.json so the site can read them.
// (data.gov.in does not allow browsers to call it directly.)
// With the DATA_GOV_KEY secret it saves every market and builds a 60-day price history.
// Without it, the public sample key allows only a few rows per state.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const RESOURCE = "9ef84268-d588-465a-a308-a864a43d0070";
const SAMPLE = "579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b";
export const STATES = ["Andhra Pradesh", "Bihar", "Chhattisgarh", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Odisha", "Punjab", "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Assam"];
export const slug = s => s.toLowerCase().replace(/[^a-z]+/g, "-");
const iso = s => { const m = String(s || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : ""; };
const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length >> 1; return s.length % 2 ? s[n] : Math.round((s[n - 1] + s[n]) / 2); };

/* Keep only usable rows, as short arrays: district, market, commodity, variety, date, min, modal, max */
export const tidy = records => records.map(r => [r.district, r.market, r.commodity, r.variety || "", iso(r.arrival_date), +r.min_price, +r.modal_price, +r.max_price])
  .filter(r => r[1] && r[2] && r[4] && r[6] > 0);

export function merge(old, rows, full, now) {
  if (!rows.length) return old;                       // empty reply: keep what we had
  const date = rows.map(r => r[4]).sort().at(-1);
  if (old && old.full && !full && old.date >= date) return old;
  const hist = (old && old.hist) || {};
  if (full) {
    const by = {};
    rows.filter(r => r[4] === date).forEach(r => { (by[r[2]] ||= []).push(r[6]); });
    for (const c in by) hist[c] = Object.fromEntries(Object.entries({ ...(hist[c] || {}), [date]: median(by[c]) }).sort().slice(-60));
  }
  return { date, savedAt: now, full, rows, hist };
}

async function page(state, key, limit, offset) {
  const q = new URLSearchParams({ "api-key": key, format: "json", limit, offset, "filters[state.keyword]": state });
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`https://api.data.gov.in/resource/${RESOURCE}?${q}`, { signal: AbortSignal.timeout(45000), headers: { accept: "application/json" } });
      if (!r.ok) throw new Error("answered " + r.status);
      return await r.json();
    } catch (e) { if (i === 3) throw e; await new Promise(s => setTimeout(s, 4000 * i)); }
  }
}
async function main() {
  const key = process.env.DATA_GOV_KEY || SAMPLE, full = !!process.env.DATA_GOV_KEY, limit = full ? 1000 : 10, pages = full ? 20 : 3;
  const dir = new URL("../data/mandi/", import.meta.url); await mkdir(dir, { recursive: true });
  let failed = 0, saved = 0; const index = {};
  for (const state of STATES) {
    const file = new URL(slug(state) + ".json", dir);
    const old = await readFile(file, "utf8").then(JSON.parse).catch(() => null); let out = old;
    try {
      const rec = [];
      for (let p = 0; p < pages; p++) { const j = await page(state, key, limit, p * limit), got = j.records || []; rec.push(...got); if (!got.length || rec.length >= +j.total) break; }
      out = merge(old, tidy(rec), full, new Date().toISOString());
      if (out !== old) { await writeFile(file, JSON.stringify(out)); saved++; }
      console.log(state, rec.length, "rows");
    } catch (e) { failed++; console.log(state, "failed:", e.message); }
    if (out) index[slug(state)] = { date: out.date, rows: out.rows.length, full: out.full };
  }
  if (saved) await writeFile(new URL("index.json", dir), JSON.stringify(index, null, 1) + "\n");
  console.log(`Saved ${saved} states, ${failed} failed, ${full ? "full data" : "sample key"}`);
  if (failed === STATES.length) process.exit(1);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
