// Runs every hour on GitHub. Reads YouTube's public feed (no key) and saves the counts to youtube.json.
//   node youtube.mjs youtube.json
// The feed only lists the newest 15 videos, so older ones keep the last count they had.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=UCcqaT85HjfFWlzE-b0fH57A", file = process.argv[2];
const old = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { days: {}, videos: {} };

let xml;
for (let turn = 1; !xml; turn++) {
  try {
    const answer = await fetch(FEED);
    if (!answer.ok) throw new Error("YouTube said " + answer.status);
    xml = await answer.text();
  } catch (e) {
    if (turn === 4) throw e;
    await new Promise((go) => setTimeout(go, 15000 * turn));
  }
}

const pick = (text, pattern) => text.match(pattern)?.[1];
const plain = (text) => text.replace(/&(lt|gt|quot|apos|#39|amp);/g, (_, c) => ({ lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", amp: "&" })[c]);
const found = xml.split("<entry>").slice(1).map((e) => ({
  id: pick(e, /<yt:videoId>([\w-]+)</), title: plain(pick(e, /<title>([^<]*)</) ?? "").replace(/\s*#shorts\s*$/i, ""),
  posted: pick(e, /<published>([^<]+)</), views: Number(pick(e, /statistics views="(\d+)"/)), likes: Number(pick(e, /starRating count="(\d+)"/)),
}));
if (!found.length || found.some((v) => !v.id || !v.posted || Number.isNaN(v.views))) throw new Error("The YouTube feed looks different, nothing saved");

for (const { id, ...v } of found) old.videos[id] = { ...v, likes: v.likes || 0, views: Math.max(v.views, old.videos[id]?.views ?? 0) };
old.at = new Date().toISOString();
old.days[new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" })] = Object.values(old.videos).reduce((n, v) => n + v.views, 0);
writeFileSync(file, JSON.stringify(old));
console.log(`${found.length} videos, ${Object.values(old.videos).reduce((n, v) => n + v.views, 0)} views`);
