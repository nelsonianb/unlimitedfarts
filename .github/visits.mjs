// Runs every hour on GitHub. Reads visits to unlimitedfarts.com from Cloudflare and saves them scrambled to visits.json, one box per day.
//   CLOUDFLARE_TOKEN=... node visits.mjs visits.json
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { lock } from "./lock.mjs";
const API = "https://api.cloudflare.com/client/v4/", file = process.argv[2];
async function call(path, body) {
  const r = await fetch(API + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + process.env.CLOUDFLARE_TOKEN, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({})), bad = j.errors?.[0];
  if (!r.ok || bad) throw new Error(`${path}: ${bad?.message ?? r.status}`);
  return j;
}
const newYork = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const from = (host) => !host ? "typed" : ["facebook", "youtube", "tiktok", "instagram"].find((a) => host.includes(a)) ?? (/google|bing|duckduckgo|yahoo/.test(host) ? "search" : "other");

try {
  const account = (await call("accounts")).result[0]?.id;
  if (!account) throw new Error("the key can't see the account");
  const start = new Date(Date.now() - 7 * 864e5), days = {};      // a week each time, so a missed hour fills itself in
  const query = `{ viewer { accounts(filter: { accountTag: "${account}" }) { rows: rumPageloadEventsAdaptiveGroups(limit: 5000, filter: { datetime_geq: "${start.toISOString().slice(0, 19)}Z", requestHost: "unlimitedfarts.com", requestPath: "/" }) { sum { visits } dimensions { datetimeHour refererHost } } } } }`;
  for (const { sum, dimensions: d } of (await call("graphql", { query })).data.viewer.accounts[0].rows) {
    if (!sum.visits || newYork(d.datetimeHour) === newYork(start) || d.refererHost === "localhost") continue;      // the oldest day is cut off partway, so it stays as saved
    const day = days[newYork(d.datetimeHour)] ??= {}, who = from(d.refererHost);
    day[who] = (day[who] ?? 0) + sum.visits;
  }
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { days: {} };
  saved.at = lock(new Date().toISOString());
  for (const [d, n] of Object.entries(days)) saved.days[d] = lock(n);
  writeFileSync(file, JSON.stringify(saved));
  console.log(`visits: ok, ${Object.keys(days).length} days`);
} catch (e) { console.log(`visits: ${e.message}`); process.exitCode = 1; }
