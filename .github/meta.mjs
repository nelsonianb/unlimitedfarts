// Runs every hour on GitHub. Reads Facebook and Instagram counts and saves them scrambled to meta.bin.
//   META_TOKEN=... CHARTS_KEY=... node meta.mjs meta.bin
// CHARTS_KEY is the same key the private link carries. Nothing private is ever printed, the logs are public.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const file = process.argv[2], key = Buffer.from(process.env.CHARTS_KEY.trim(), "base64url"), API = "https://graph.facebook.com/v27.0/";

const open = (box) => { const d = createDecipheriv("aes-256-gcm", key, box.subarray(0, 12)); d.setAuthTag(box.subarray(-16)); return JSON.parse(Buffer.concat([d.update(box.subarray(12, -16)), d.final()])); };
const lock = (data) => { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv); return Buffer.concat([iv, c.update(JSON.stringify(data)), c.final(), c.getAuthTag()]); };
const data = existsSync(file) ? open(readFileSync(file)) : { at: {}, followers: {}, apps: { facebook: {}, instagram: {} }, days: {}, titles: {} };

async function get(path, token = process.env.META_TOKEN.trim()) {
  const answer = await (await fetch(API + path, { headers: { Authorization: "Bearer " + token } })).json();
  if (answer.error) throw new Error(`${path.split("?")[0].replace(/\d{6,}/g, "ID")}: ${answer.error.message} (${answer.error.code})`);
  return answer;
}
const slot = (posted) => new Date(Math.round(Date.parse(posted.replace("+0000", "Z")) / 36e5) * 36e5).toLocaleString("sv-SE", { timeZone: "America/New_York" }).slice(0, 13);
const numbers = async (path, token) => Object.fromEntries((await get(path, token)).data.map((m) => [m.name, m.values?.[0]?.value ?? m.total_value?.value]));
const keep = (app, post, text, counts) => {
  const s = slot(post), old = data.apps[app][s] ?? [];
  data.apps[app][s] = counts.map((n, i) => n ?? old[i] ?? 0);
  data.titles[s] ??= (text ?? "").split(/[.\n]/)[0];
};

const page = (await get("me/accounts?fields=id,name,access_token,followers_count,instagram_business_account{id,followers_count}")).data.find((p) => p.name === "Unlimited Farts");
if (!page) throw new Error("The key can't see the Unlimited Farts page");

const JOBS = {
  async facebook() {
    const reels = (await get(`${page.id}/video_reels?fields=id,description,created_time&limit=40`, page.access_token)).data;
    for (const r of reels) {
      const n = await numbers(`${r.id}/video_insights?metric=blue_reels_play_count,post_video_likes_by_reaction_type,post_video_social_actions`, page.access_token);
      const likes = Object.values(n.post_video_likes_by_reaction_type ?? {}).reduce((a, b) => a + b, 0), social = n.post_video_social_actions ?? {};
      keep("facebook", r.created_time, r.description, [n.blue_reels_play_count, likes, social.COMMENT ?? 0, social.SHARE ?? 0]);
    }
    data.followers.facebook = page.followers_count;
  },
  async instagram() {
    const me = page.instagram_business_account;
    if (!me) throw new Error("The key can't see the Instagram account");
    for (const m of (await get(`${me.id}/media?fields=id,caption,timestamp&limit=40`)).data) {
      const n = await numbers(`${m.id}/insights?metric=views,likes,comments,shares`);
      keep("instagram", m.timestamp, m.caption, [n.views, n.likes, n.comments, n.shares]);
    }
    data.followers.instagram = me.followers_count;
  },
};

const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
for (const [app, job] of Object.entries(JOBS)) {
  try {
    await job();
    data.at[app] = new Date().toISOString();
    (data.days[today] ??= {})[app] = Object.values(data.apps[app]).reduce((n, v) => n + v[0], 0);
    console.log(`${app}: ok, ${Object.keys(data.apps[app]).length} videos`);
  } catch (e) { console.log(`${app}: ${e.message}`); process.exitCode = 1; }      // one app failing never stops the other
}
writeFileSync(file, lock(data));
