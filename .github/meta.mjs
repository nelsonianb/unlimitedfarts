// Runs every hour on GitHub. Reads Facebook and Instagram counts and saves them scrambled to meta.json.
//   META_TOKEN=... node meta.mjs meta.json
// LOCK is the public half of the private link's key: it can only scramble, so this file can lock the numbers but never read them back.
// Nothing private is ever printed, the logs are public.
import { createCipheriv, createECDH, createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const LOCK = "BNLZJqG4Y-XBcSfvBzn_qIwIzSCgrThmxtZhSWEW67gmHe6jzAlDcetK-NgtJNSL_m7Gu4eMV5lSJVlSOpEVc9A", API = "https://graph.facebook.com/v27.0/", file = process.argv[2];
const lock = (data) => {
  const once = createECDH("prime256v1"), mine = once.generateKeys(), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(once.computeSecret(Buffer.from(LOCK, "base64url"))).digest(), iv);
  return Buffer.concat([mine, iv, c.update(JSON.stringify(data)), c.final(), c.getAuthTag()]).toString("base64url");
};
const saved = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};      // { facebook: { now, days: { date } }, instagram: ... }

async function get(path, token = process.env.META_TOKEN.trim()) {
  const answer = await (await fetch(API + path, { headers: { Authorization: "Bearer " + token } })).json();
  if (answer.error) throw new Error(`${path.split("?")[0].replace(/\d{6,}/g, "ID")}: ${answer.error.message} (${answer.error.code})`);
  return answer;
}
const slot = (posted) => new Date(Math.round(Date.parse(posted.replace("+0000", "Z")) / 36e5) * 36e5).toLocaleString("sv-SE", { timeZone: "America/New_York" }).slice(0, 13);
const numbers = async (path, token) => Object.fromEntries((await get(path, token)).data.map((m) => [m.name, m.values?.[0]?.value ?? m.total_value?.value]));
async function* list(path, token) {      // every post, newest first
  for (let page = await get(path, token); ; page = await get(path + "&after=" + page.paging.cursors.after, token)) { yield* page.data; if (!page.paging?.next) return; }
}

const page = (await get("me/accounts?fields=id,name,access_token,followers_count,instagram_business_account{id,followers_count}")).data.find((p) => p.name === "Unlimited Farts");
if (!page) throw new Error("The key can't see the Unlimited Farts page");

const JOBS = {
  async facebook(keep) {
    for await (const r of list(`${page.id}/video_reels?fields=id,description,created_time&limit=40`, page.access_token)) {
      const n = await numbers(`${r.id}/video_insights?metric=blue_reels_play_count,post_video_likes_by_reaction_type,post_video_social_actions`, page.access_token);
      const likes = Object.values(n.post_video_likes_by_reaction_type ?? {}).reduce((a, b) => a + b, 0), social = n.post_video_social_actions ?? {};
      keep(r.created_time, r.description, [n.blue_reels_play_count, likes, social.COMMENT ?? 0, social.SHARE ?? 0]);
    }
    return page.followers_count;
  },
  async instagram(keep) {
    const me = page.instagram_business_account;
    if (!me) throw new Error("The key can't see the Instagram account");
    for await (const m of list(`${me.id}/media?fields=id,caption,timestamp&limit=40`)) {
      const n = await numbers(`${m.id}/insights?metric=views,likes,comments,shares`);
      keep(m.timestamp, m.caption, [n.views, n.likes, n.comments, n.shares]);
    }
    return me.followers_count;
  },
};

const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
for (const [app, job] of Object.entries(JOBS)) {
  try {
    const videos = {}, titles = {};
    const followers = await job((posted, text, counts) => { const s = slot(posted); videos[s] = counts.map((n) => n ?? 0); titles[s] = (text ?? "").split(/[.\n]/)[0]; });
    if (!Object.keys(videos).length) throw new Error("no videos came back");
    saved[app] = { now: lock({ at: new Date().toISOString(), followers, videos, titles }), days: { ...saved[app]?.days, [today]: lock(Object.values(videos).reduce((n, v) => n + v[0], 0)) } };
    console.log(`${app}: ok, ${Object.keys(videos).length} videos`);
  } catch (e) { console.log(`${app}: ${e.message}`); process.exitCode = 1; }      // one app failing never stops the other
}
writeFileSync(file, JSON.stringify(saved));
