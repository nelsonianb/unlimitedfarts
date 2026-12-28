import * as THREE from "./three/three.module.min.js";

const ROWS = 260;        // vertical resolution; low on purpose for chunky pixels
const STOCK = 8;         // farts kept ready, so spamming works
const VOICES = 5;        // farts allowed to overlap
const canvas = document.getElementById("space");
const note = document.getElementById("note");
const card = document.getElementById("card");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- the butt ----------
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const ball = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  x = (x - cx) / rx; y = (y - cy) / ry; z = (z - cz) / rz;
  return (Math.sqrt(x * x + y * y + z * z) - 1) * Math.min(rx, ry, rz);
};

const smax = (a, b, k) => -smin(-a, -b, k);
const ramp = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Every body is the same few blobs in different sizes: center, then width, height and depth.
// jiggle = how much it wobbles, speed = how fast. rolls, muscle and dimples add the details.
const BODIES = [
  { name: "classic", cheek: [0.47, -0.14, 0.3, 0.66, 0.66, 0.68], hips: [1.14, 0.8, 0.62], back: [0.8, 0.95, 0.5], thigh: [0.53, 0.5, 0.5], jiggle: 1, speed: 1 },
  { name: "skinny", cheek: [0.27, -0.2, 0.16, 0.34, 0.4, 0.42], hips: [0.64, 0.62, 0.4], back: [0.46, 0.95, 0.32], thigh: [0.36, 0.23, 0.26], jiggle: 0.45, speed: 1.4 },
  { name: "flat", cheek: [0.46, -0.1, 0.0, 0.54, 0.7, 0.5], hips: [1.0, 0.85, 0.47], back: [0.88, 0.95, 0.44], thigh: [0.48, 0.42, 0.42], jiggle: 0.4, speed: 1.2 },
  { name: "fat", cheek: [0.56, -0.24, 0.34, 0.8, 0.76, 0.8], hips: [1.36, 0.8, 0.78], back: [1.12, 0.95, 0.66], thigh: [0.66, 0.62, 0.6], jiggle: 1.5, speed: 0.75, top: 1.2, rolls: [[0.78, 1.2, 0.74, 0.34]], dimples: 0.3 },
  { name: "obese", cheek: [0.7, -0.3, 0.36, 0.96, 0.84, 0.96], hips: [1.6, 0.8, 0.95], back: [1.2, 0.95, 0.8], thigh: [0.8, 0.8, 0.74], jiggle: 2, speed: 0.55, top: 1.42, rolls: [[0.58, 1.56, 0.98, 0.36], [1.12, 1.36, 0.86, 0.34]], dimples: 0.55 },
  { name: "fit", cheek: [0.42, 0.0, 0.36, 0.56, 0.58, 0.68], hips: [0.92, 0.62, 0.52], back: [0.56, 0.95, 0.4], thigh: [0.48, 0.41, 0.44], jiggle: 0.7, speed: 1.3, muscle: 0.35 },
  { name: "ripped", cheek: [0.46, 0.0, 0.28, 0.54, 0.6, 0.64], hips: [0.95, 0.6, 0.5], back: [0.84, 0.95, 0.46], thigh: [0.58, 0.5, 0.52], jiggle: 0.3, speed: 1.7, muscle: 1 },
];

function buttShape(x, y, z, b) {
  const ax = Math.abs(x);                       // left and right match
  const cheek = ball(ax, y, z, ...b.cheek);
  const hips = ball(ax, y, z, 0, 0.12, -0.16, ...b.hips);
  const back = ball(ax, y, z, 0, 0.85, -0.2, ...b.back);
  const thigh = ball(ax, y, z, b.thigh[0], -0.95, -0.02, b.thigh[1], 0.95, b.thigh[2]);
  let d = smin(smin(hips, back, 0.4), thigh, 0.12);
  for (const [height, wide, deep, thick] of b.rolls || []) d = smin(d, ball(ax, y, z, 0, height, -0.14, wide, thick, deep), 0.16);
  d = smin(d, cheek, 0.13);                     // tight blend keeps the fold under each cheek
  // The crack: a deep groove from between the thighs up to the tailbone.
  d += 0.17 * Math.exp(-((ax / 0.055) ** 2)) * ramp(0, 0.4, z) * ramp(0.62, 0.3, y);
  if (b.muscle) {
    const groove = (off, w) => Math.exp(-((off / w) ** 2)) * ramp(-0.1, 0.15, z) * b.muscle;
    d += 0.09 * groove(ax, 0.07) * ramp(0.45, 0.65, y);                                  // spine
    d += 0.07 * groove(ax - b.thigh[0], 0.05) * ramp(-0.62, -0.75, y);                   // hamstrings
    d += 0.1 * b.muscle * Math.exp(-(((ax - 0.86) / 0.16) ** 2) - (((y + 0.02) / 0.3) ** 2));   // side hollows
  }
  d = smax(d, y - (b.top || 1.02), 0.25);                  // rounded-off waist
  return smax(d, -1.22 - y, 0.25);              // rounded-off legs
}

function makeButt(across, down, b) {
  const g = new THREE.SphereGeometry(1, across, down);
  const p = g.attributes.position;
  let wide = 0, hole = 0;
  const row = across + 1;
  for (let i = 0; i < p.count; i++) {
    const col = i % row, twin = i - col + (col <= across / 2 ? across / 2 - col : across * 1.5 - col);
    if (twin < i) {                             // the other half is a mirror image
      p.setXYZ(i, -p.getX(twin), p.getY(twin), p.getZ(twin));
      continue;
    }
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let far = 2.4, near = far, d;               // walk in from outside until we touch skin
    while (near > 0.1 && (d = buttShape(x * near, y * near, z * near, b)) > 0) { far = near; near -= Math.max(0.04, d * 0.6); }
    for (let s = 0; s < 8; s++) {
      const mid = (near + far) / 2;
      if (buttShape(x * mid, y * mid, z * mid, b) < 0) near = mid; else far = mid;
    }
    near = Math.max(near, 0.05);
    p.setXYZ(i, x * near, y * near, z * near);
    wide = Math.max(wide, Math.abs(x * near));
    if (Math.abs(y * near + 0.35) < 0.1) hole = Math.max(hole, z * near);
  }
  g.computeVertexNormals();
  g.userData = { wide, hole };
  return g;
}
BODIES[0].shape = makeButt(240, 120, BODIES[0]);
const farButt = makeButt(64, 40, BODIES[0]);    // the moon: small, so less detail
// The other bodies get sculpted one at a time during the warm-up, so the page never freezes.
function sculpt(n) {
  BODIES[n].shape ||= makeButt(180, 90, BODIES[n]);
  if (n + 1 < BODIES.length) setTimeout(sculpt, 60, n + 1);
}
setTimeout(sculpt, 300, 1);

const SKINS = [
  ["#e58f7b", "#7c3350", "#ffd9bd"], ["#7fb685", "#24505a", "#e4f3b0"], ["#8d7be0", "#38257a", "#e6c9ff"],
  ["#e0b04c", "#83402c", "#fff0b0"], ["#6fb7e0", "#2a4488", "#dcf6ff"], ["#8a5a44", "#3a1f2c", "#d9a47a"],
  ["#ef6fa8", "#7a2160", "#ffd0e4"], ["#d9493f", "#5c1530", "#ffb08a"], ["#3fb8a4", "#134a5c", "#c4f7d8"], ["#5a3528", "#22121c", "#a8704c"],
  ["#f08a3c", "#86302c", "#ffdf9a"], ["#b9bfd0", "#4a4a72", "#ffffff"], ["#a9d63a", "#3a6630", "#f2ffa0"], ["#4a56c8", "#1d1a5c", "#a9c4ff"],
];

function makeSkin(n) {
  const [mid, dark, light] = SKINS[n].map((c) => new THREE.Color(c));
  return new THREE.ShaderMaterial({
    uniforms: { mid: { value: mid }, dark: { value: dark }, light: { value: light }, time: { value: 0 },
      belly: { value: 0 }, loud: { value: 0 }, clench: { value: 0 }, left: { value: 0 }, right: { value: 0 },
      jiggle: { value: 1 }, wide: { value: 1.15 }, muscle: { value: 0 }, dimples: { value: 0 } },
    vertexShader: `
      uniform float time, loud, clench, left, right, jiggle, wide;
      varying vec3 vPos, vBase, vNormal2;
      void main() {
        vec3 p = position;
        float front = smoothstep(0.1, 0.75, p.z);
        float cheek = front * smoothstep(0.0, 0.35, abs(p.x));
        // Shockwaves run outward from the hole, as loud as the fart.
        float d = distance(p, vec3(0.0, -0.35, 0.75));
        p += normal * front * loud * 0.075 * min(jiggle, 1.6) * sin(d * 15.0 - time * 42.0) * exp(-d * 0.9);
        // Each cheek bounces on its own spring.
        float b = p.x < 0.0 ? left : right;
        p.y += cheek * b * 0.16 * jiggle;
        p.z += cheek * abs(b) * 0.07 * jiggle;
        // Clench: squeeze in, dimple the sides, lift.
        p.x *= 1.0 - 0.17 * clench * front;
        p.z -= clench * 0.13 * front * exp(-pow((abs(position.x) / wide - 0.83) * 3.7, 2.0));
        p.y += clench * 0.06 * front;
        // The crack flaps open with the blast.
        p.x += sign(position.x) * loud * 0.07 * front * exp(-pow(position.x * 6.0, 2.0)) * (0.6 + 0.4 * sin(time * 60.0));
        vBase = position;
        vNormal2 = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vPos = mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 mid, dark, light;
      uniform float belly, muscle, dimples;
      varying vec3 vPos, vBase, vNormal2;
      float crater(vec3 c, float r) { return smoothstep(r, r * 0.8, distance(vBase, c)); }
      void main() {
        vec3 moved = normalize(cross(dFdx(vPos), dFdy(vPos)));
        vec3 n = normalize(mix(vNormal2, moved, 0.45));
        float lit = dot(n, normalize(vec3(-0.55, 0.7, 0.65)));
        lit -= 0.9 * smoothstep(0.075, 0.0, abs(vBase.x)) * smoothstep(0.2, 0.45, vBase.z) * smoothstep(0.6, 0.3, vBase.y);
        lit -= 0.35 * (crater(vec3(-0.21, 0.66, 0.3), 0.1) + crater(vec3(0.21, 0.66, 0.3), 0.1));   // back dimples
        if (dimples > 0.0) {                    // cellulite
          vec2 spots = vBase.xy * 5.5 + sin(vBase.yx * 7.0) * 0.6;
          lit -= dimples * 0.55 * smoothstep(0.55, 0.95, sin(spots.x * 1.7) * sin(spots.y * 2.1)) * smoothstep(0.3, 0.6, vBase.z);
        }
        if (muscle > 0.6) {                     // you could grate cheese on it
          float side = abs(vBase.x), front = smoothstep(0.0, 0.2, vBase.z);
          float strands = smoothstep(0.55, 1.0, sin((vBase.y - side * 0.8) * 30.0)) * smoothstep(0.3, 0.5, side) * smoothstep(0.4, 0.2, abs(vBase.y + 0.02));
          lit -= front * 0.45 * strands;                                                      // glutes
          float back = smoothstep(0.5, 0.6, vBase.y), leg = smoothstep(-0.7, -0.78, vBase.y);
          lit -= front * back * 0.7 * smoothstep(0.05, 0.0, abs(side - 0.3 - (vBase.y - 0.6) * 0.5));   // lower back
          lit -= front * leg * 0.7 * smoothstep(0.04, 0.0, abs(side - 0.58));                 // hamstrings
        }
        if (belly > 0.5 && vBase.z < 0.0) {     // the moon's front has a belly button
          float hole = distance(vBase.xy, vec2(0.0, 0.3));
          lit -= 1.6 * smoothstep(0.2, 0.13, hole);
          lit += 0.35 * smoothstep(0.34, 0.27, hole) * smoothstep(0.18, 0.25, hole);
        }
        float bands = floor(clamp(lit * 0.5 + 0.5, 0.0, 0.999) * 6.0) / 5.0;
        vec3 c = bands < 0.5 ? mix(dark, mid, bands * 2.0) : mix(mid, light, (bands - 0.5) * 1.5);
        if (dot(n, normalize(-vPos)) < 0.2) c = dark * 0.55;                                  // ink outline
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
const scene = new THREE.Scene();
scene.background = new THREE.Color("#0b0a1e");
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
let skin = 0, shape = 0;
const butt = new THREE.Mesh(BODIES[0].shape, makeSkin(skin));
scene.add(butt);
const moon = new THREE.Mesh(farButt, makeSkin(4));   // the butt planet's moon is, of course, a butt
moon.material.uniforms.belly.value = 1;
scene.add(moon);

// Stars fill a long tunnel. Farts push us through it, so they rush past and stretch into streaks.
const STARS = 420, DEEP = -60;
const starSpots = new Float32Array(STARS * 3), streakSpots = new Float32Array(STARS * 9);
function placeStar(i, z) {
  const angle = Math.random() * Math.PI * 2, out = 2.6 + Math.sqrt(Math.random()) * 24;   // never straight through the butt
  starSpots.set([Math.cos(angle) * out, Math.sin(angle) * out, z], i * 3);
}
for (let i = 0; i < STARS; i++) placeStar(i, DEEP + Math.random() * 64);
const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(starSpots, 3)),
  new THREE.PointsMaterial({ color: "#dfe6ff", size: 1.4, sizeAttenuation: false }));
const streaks = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(streakSpots, 3)),
  new THREE.MeshBasicMaterial({ color: "#8f9be0", side: 2 }));
stars.frustumCulled = streaks.frustumCulled = false;
stars.add(streaks);
scene.add(stars);
let flying = 0;                                 // how fast we're going, 0 to about 1.5
function fly(dt) {
  const speed = 0.5 + flying * 42, tail = flying * 4.5;
  for (let i = 0; i < STARS; i++) {
    const at = i * 3;
    starSpots[at + 2] += speed * dt;
    if (starSpots[at + 2] > camera.position.z) placeStar(i, DEEP - Math.random() * 4);
    const x = starSpots[at], y = starSpots[at + 1], z = starSpots[at + 2];
    const w = 0.0024 * (camera.position.z - z) / Math.hypot(x, y);   // a sliver about a pixel wide, trailing off behind the star
    streakSpots.set([x - y * w, y + x * w, z, x + y * w, y - x * w, z, x, y, z - tail], i * 9);
  }
  streaks.visible = flying > 0.05;
  stars.geometry.attributes.position.needsUpdate = streaks.geometry.attributes.position.needsUpdate = true;
}

const GAS = 160;
const gas = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: "#a8c256", transparent: true, opacity: 0.55 }), GAS);
gas.frustumCulled = false;
scene.add(gas);
const puffs = Array.from({ length: GAS }, () => ({ age: 9, p: new THREE.Vector3(), v: new THREE.Vector3(), size: 0 }));
let nextPuff = 0;

let orbitSize = 1.75;
let zoom = 4.6;                                 // eases out when somebody big shows up
function resize() {
  renderer.setSize(Math.round(ROWS * innerWidth / innerHeight), ROWS, false);
  camera.aspect = innerWidth / innerHeight;
  camera.position.set(0, 0.1, Math.max(5.6, zoom / camera.aspect));  // keep the butt and its moon visible on tall phones
  camera.lookAt(0, -0.05, 0);
  camera.updateProjectionMatrix();
  orbitSize = Math.min(BODIES[shape].shape.userData.wide + 0.6, Math.tan(THREE.MathUtils.degToRad(19)) * camera.position.z * camera.aspect - 0.16);
}
addEventListener("resize", resize);
resize();

function wear(b, s) {
  shape = b; skin = s;
  butt.geometry = BODIES[b].shape;
  butt.material.dispose();
  butt.material = dress(makeSkin(s), b);
}
function dress(material, b) {
  const { jiggle, muscle = 0, dimples = 0, shape } = BODIES[b], u = material.uniforms;
  u.jiggle.value = jiggle; u.muscle.value = muscle; u.dimples.value = dimples; u.wide.value = shape.userData.wide;
  return material;
}
// Goes through every body before any repeats, always in a new color.
const deck = [];
function nextBody() {
  if (!deck.length) {
    BODIES.forEach((b, i) => { if (b.shape && i !== shape) deck.splice(Math.floor(Math.random() * (deck.length + 1)), 0, i); });
  }
  const b = deck.pop() ?? shape;
  return b === shape && deck.length ? deck.pop() : b;
}
const nextSkin = () => (skin + 1 + Math.floor(Math.random() * (SKINS.length - 1))) % SKINS.length;

// ---------- farts ----------
const worker = new Worker(new URLSearchParams(location.search).has("clean") ? "clean-worker.js" : "worker.js?v=931cd355");
const nasty = [];        // while a visitor passes, a batch of farts to pick the worst from
const BATCH = 12;
const stock = [];
const playing = [];
let owed = 0, count = 0, failed = false, audio, master, meter, wave;

// Warm-up countdown, worked out from how fast the farts are really downloading.
const WARMING = "Warming up. Give it a few seconds.";
const warmStart = performance.now();
let loaded = 0, readyAt = Infinity, shown = Infinity;
function warmUp() {
  if (failed || count || stock.length) return clearInterval(warming);
  const now = performance.now(), spent = now - warmStart;
  if (loaded && loaded < 1 && spent > 600) readyAt = now + spent * (1 - loaded) / loaded + 1000;
  if (loaded === 1) readyAt = Math.min(readyAt, now + 1000);
  if (readyAt === Infinity) return;
  shown = Math.min(shown, Math.max(1, Math.ceil((readyAt - now) / 1000)));   // never counts back up
  note.textContent = `${WARMING}\nReady to rip in ${shown}`;
}
const warming = setInterval(warmUp, 200);

worker.onmessage = ({ data }) => {
  if (data.progress) { loaded = data.progress; return; }
  if (data.error) return fail(data.error);
  data.fart.rate = data.rate || 16000;
  if (data.tag === "nasty") {
    nasty.push(data.fart);
    if (nasty.length < BATCH && visitor) worker.postMessage("nasty");   // one at a time, so spamming still works
    return;
  }
  (window.fartTimes ||= []).push([+(data.fart.length / data.fart.rate).toFixed(2), Math.round(data.ms)]);
  stock.push(data.fart);
  if (owed) { owed--; rip(); } else if (!count) note.textContent = "Ready to rip!\nHold to clench. Let go.";
};
worker.onerror = (e) => fail(e.message);
for (let i = 0; i < STOCK; i++) worker.postMessage(0);

function fail(why) {
  failed = true;
  console.error(why);
  note.textContent = "The fart machine didn't load. Refresh to try again.";
}

// Phones cut a page's sound when you leave it, and sometimes never give it back. So the sound
// is thrown away on leaving, and built fresh on the next tap. Same if it ever gets stuck.
let stuck = false;
function dropAudio() {
  if (!audio) return;
  audio.close().catch(() => {});
  audio = meter = null;
  playing.length = 0;
  refill();
  body.heinous = null;
  stuck = false;
}
function checkAudio() {
  const mine = audio, was = mine.currentTime;
  setTimeout(() => { if (audio === mine && mine.currentTime === was) stuck = true; }, 500);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { held.clear(); dropAudio(); } });
addEventListener("pagehide", dropAudio);

function openAudio() {
  if (stuck || audio?.state === "closed") dropAudio();
  if (!audio) {
    if (navigator.audioSession) navigator.audioSession.type = "playback";  // iPhone: ignore the silent switch
    audio = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" });   // bigger buffer: less crackle on phones
    master = audio.createDynamicsCompressor();   // stops five farts at once from distorting
    meter = audio.createAnalyser();
    meter.fftSize = 512;
    wave = new Float32Array(512);
    master.connect(meter).connect(audio.destination);
  }
  if (audio.state !== "running") audio.resume().catch(() => {});
}

// How foul a fart is: long, loud and low.
function foulness(fart) {
  let power = 0, flips = 0;
  for (let i = 1; i < fart.length; i++) {
    power += fart[i] * fart[i];
    if (fart[i] > 0 !== fart[i - 1] > 0) flips++;
  }
  return Math.min(3, fart.length / fart.rate) * Math.sqrt(power / fart.length) / (flips / fart.length + 0.04);
}

// Making a fart is heavy work that can make a phone's sound crackle, so wait for quiet unless we're running low.
let needed = 0;
function refill() {
  if (playing.length && stock.length > 3) return;
  for (; needed; needed--) worker.postMessage(0);
}

function play(heinous) {
  if (!heinous) needed++;
  const fart = heinous || stock.shift();
  if (playing.length >= VOICES) {
    const oldest = playing.shift();
    oldest.gain.gain.setTargetAtTime(0, audio.currentTime, 0.02);
    oldest.source.stop(audio.currentTime + 0.12);
  }
  const buffer = audio.createBuffer(1, fart.length, fart.rate);
  buffer.copyToChannel(fart, 0);
  const voice = { source: audio.createBufferSource(), gain: audio.createGain() };
  voice.source.buffer = buffer;
  voice.gain.gain.value = 0.8;
  if (heinous) {                                // slower, deeper, with the bass turned up
    voice.source.playbackRate.value = 0.8;
    const bass = audio.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 170;
    bass.gain.value = 9;
    voice.source.connect(bass).connect(voice.gain).connect(master);
    voice.source.addEventListener("ended", () => { if (body.heinous === voice) body.heinous = null; });
    body.heinous = voice;
  } else voice.source.connect(voice.gain).connect(master);
  voice.source.onended = () => { const i = playing.indexOf(voice); if (i >= 0) playing.splice(i, 1); refill(); };
  voice.source.start();
  playing.push(voice);
  refill();
  count++;
  note.textContent = count === 1 ? "1 fart that never existed before" : `${count} farts that never existed before`;
  if (count === 3) note.textContent = "Psst. Poke the moon.";
  if (!visitor && count >= visitAt) sendVisitor();
}

// ---------- clench and release ----------
const held = new Set();
const body = { clench: 0, clenchV: 0, left: 0, leftV: 0, right: 0, rightV: 0, loud: 0, heinous: null };

function squeeze(id) { if (!failed) { openAudio(); held.add(id); } }
function release(id) {
  if (!held.delete(id)) return;
  openAudio();                                  // iPhone only unlocks sound when the finger lifts
  checkAudio();
  body.leftV -= 5 + Math.random() * 3;          // cheeks drop and bounce
  body.rightV -= 5 + Math.random() * 3;
  if (stock.length) rip(); else if (owed < VOICES) owed++;
  fartSoon();
}

function rip() {
  play();
  window.gtag?.("event", "fart");              // only taps count, not the ones it does by itself
}

// It also farts on its own, whenever it feels like it. Starts after the first click, since browsers stay silent until then.
let mood;
function fartSoon() {
  clearTimeout(mood);
  const r = Math.random();
  const wait = r < 0.3 ? 1.5 + Math.random() * 2.5 : r < 0.8 ? 5 + Math.random() * 10 : 18 + Math.random() * 22;
  mood = setTimeout(() => {
    if (document.hidden || card.open || held.size || stuck || !stock.length || audio?.state !== "running") return fartSoon();
    held.add("mood");
    mood = setTimeout(() => {
      if (held.delete("mood") && stock.length && audio?.state === "running") { body.leftV -= 5; body.rightV -= 5; play(); }
      fartSoon();
    }, 350);
  }, wait * 1000);
}

let moonPress = false;
// Opens on the finished tap, so the same tap can't also press a button on the card.
canvas.addEventListener("click", () => { if (moonPress) { moonPress = false; held.clear(); card.showModal(); } });
card.addEventListener("click", (e) => { if (e.target === card || e.target.closest("[data-close]")) card.close(); });

// Messages go to our Google Form from right here, so nobody has to leave the farts.
const letter = document.getElementById("letter"), words = document.getElementById("words"), sent = document.getElementById("sent");
letter.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = words.value.trim(), button = letter.querySelector("button");
  if (!text) return words.focus();
  if (text.toLowerCase() === "charts" && localStorage.charts) return location.assign("charts.html");   // the private numbers, only on devices that opened the private link
  button.disabled = true;
  sent.textContent = "Sending...";
  try {
    // Google doesn't let a page read the answer, so only a lost connection shows up as an error.
    await fetch("https://docs.google.com/forms/d/e/1FAIpQLSciMez-tZxJKzCol-tBszhRnAoWH31rpb_Y6MrnJ6PPVqKZnw/formResponse",
      { method: "POST", mode: "no-cors", body: new URLSearchParams({ "entry.486061386": text }) });
    words.value = "";
    sent.textContent = "Sent. Thank you!";
  } catch {
    sent.textContent = "That didn't send. Check your connection and try again.";
  }
  button.disabled = false;
});
words.addEventListener("input", () => { sent.textContent = ""; });
canvas.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  if (hitVisitor(e)) return meetVisitor();
  if (moonPress = hitMoon(e)) return;
  canvas.setPointerCapture(e.pointerId);
  squeeze(e.pointerId);
});
canvas.addEventListener("pointerup", (e) => release(e.pointerId));
// Some phones only count these as a real tap for unlocking sound.
for (const tap of ["touchend", "click"]) canvas.addEventListener(tap, () => { if (audio && audio.state !== "running") openAudio(); });
canvas.addEventListener("pointercancel", (e) => held.delete(e.pointerId));
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("keydown", (e) => { if (e.code === "Space" && !e.repeat && !card.open) { e.preventDefault(); squeeze("key"); } });
addEventListener("keyup", (e) => { if (e.code === "Space") release("key"); });
addEventListener("blur", () => held.clear());

// ---------- the visiting ass planet ----------
// One floats by every 5 to 10 rips. Tapping it is the only way to get a new butt, and a new color always starts with something heinous.
let visitor = null;
let visitAt = 5 + Math.floor(Math.random() * 6);
const ray = new THREE.Raycaster();

function sendVisitor(b = nextBody(), s = nextSkin(), secs = 14, side = Math.random() < 0.5 ? -1 : 1) {
  visitor = new THREE.Mesh(BODIES[b].shape, dress(makeSkin(s), b));
  visitor.scale.setScalar(0.3);
  visitor.userData = { skin: s, shape: b, t: 0, secs, side };
  moveVisitor(0);
  scene.add(visitor);
  nasty.length = 0;
  worker.postMessage("nasty");
}
function moveVisitor(dt) {
  const u = visitor.userData;
  u.t += dt / u.secs;                           // normally 14 seconds to cross
  const edge = Math.tan(THREE.MathUtils.degToRad(19)) * camera.position.z * camera.aspect + 0.6;
  visitor.position.set(u.side * edge * (1 - 2 * u.t), 1.45 + Math.sin(u.t * 9) * 0.1, 0.3);
  visitor.rotation.set(0.1, Math.sin(u.t * 12) * 0.5, u.side * 0.2);
  if (u.t > 1) endVisit();
}
function endVisit() {
  scene.remove(visitor);
  visitor.material.dispose();
  visitor = null;
  visitAt = count + 5 + Math.floor(Math.random() * 6);
}
function hitVisitor(e) { return visitor && hit(e, visitor, 0.5); }
function hitMoon(e) {
  const hidden = moon.position.z < butt.position.z && Math.abs(moon.position.x) < BODIES[shape].shape.userData.wide;   // behind the butt
  return !hidden && hit(e, moon, 0.36);
}
function hit(e, planet, reach) {
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  return ray.ray.distanceToPoint(planet.position) < reach;   // generous, for thumbs
}
function meetVisitor() {
  wear(visitor.userData.shape, visitor.userData.skin);
  endVisit();
  body.leftV += 6; body.rightV += 6;
  openAudio();
  const worst = [...nasty, ...stock].sort((a, b) => foulness(b) - foulness(a))[0];
  if (!worst) return;
  if (stock.includes(worst)) { stock.splice(stock.indexOf(worst), 1); needed++; }
  nasty.length = 0;
  play(worst);
  note.textContent = "New butt. Heinous.";
  fartSoon();
}

// ---------- animate ----------
const spot = new THREE.Object3D();
function spring(x, v, target, stiff, damp, dt) { const nv = v + ((target - x) * stiff - v * damp) * dt; return [x + nv * dt, nv]; }

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000), t = now / 1000;
  last = now;

  let level = 0;
  if (meter && playing.length) {
    meter.getFloatTimeDomainData(wave);
    for (const s of wave) level += s * s;
    level = Math.min(1, Math.sqrt(level / wave.length) * 3.2);
  }
  body.loud += (level - body.loud) * (level > body.loud ? 0.6 : 0.2);
  const { speed, shape: { userData: size } } = BODIES[shape];
  const shove = calm ? 0 : body.loud;
  for (let i = 0; i < 2; i++) {                 // two small steps keep the springs stable
    const h = dt / 2;
    [body.clench, body.clenchV] = spring(body.clench, body.clenchV, held.size ? 1 : 0, 420, held.size ? 34 : 15, h);
    [body.left, body.leftV] = spring(body.left, body.leftV + (Math.random() - 0.5) * shove * 5, 0, 190 * speed, 6 * speed, h);
    [body.right, body.rightV] = spring(body.right, body.rightV + (Math.random() - 0.5) * shove * 5, 0, 190 * speed, 6 * speed, h);
  }
  const u = butt.material.uniforms;
  u.time.value = t % 100;
  u.loud.value = shove;
  u.clench.value = calm ? Math.min(1, held.size) : body.clench;
  u.left.value = calm ? 0 : THREE.MathUtils.clamp(body.left, -1.2, 1.2);
  u.right.value = calm ? 0 : THREE.MathUtils.clamp(body.right, -1.2, 1.2);
  // Each fart is a rocket: it kicks us forward, then we glide back down to a slow float.
  const thrust = Math.min(1.5, shove * (body.heinous ? 4 : 2.8));
  flying += (thrust - flying) * (1 - Math.exp(-dt * (thrust > flying ? 7 : 0.9)));
  if (!calm) {
    fly(dt);
    butt.position.set(Math.sin(t * 0.5) * 0.07 + Math.sin(t * 2.3) * 0.09 * flying,
      Math.sin(t * 0.8) * 0.06 + flying * 0.2 + Math.sin(t * 3.1) * 0.06 * flying, -flying * 1.3);
  }
  butt.rotation.set(0.05 + (calm ? 0 : Math.sin(t * 0.7) * 0.05 - flying * 0.16), calm ? 0 : Math.sin(t * 0.6) * 0.2, calm ? 0 : Math.sin(t * 0.43) * 0.05);

  const fits = 4.6 + 3.6 * Math.max(0, size.wide - 1.15);
  if (Math.abs(fits - zoom) > 0.01) { zoom += (fits - zoom) * (calm ? 1 : Math.min(1, dt * 9)); resize(); }

  // All the way around the butt. It passes the front up high, clear of where people tap to fart.
  const orbit = calm ? 0.8 : t * 0.5;
  moon.position.set(Math.cos(orbit) * orbitSize, 0.2 + Math.sin(orbit) * 0.75, Math.sin(orbit) * 1.65).add(butt.position);
  if (calm) moon.rotation.y = Math.PI;
  else moon.rotation.set(t * 0.7, t * 0.95, t * 0.45);   // tumbles every which way
  moon.scale.setScalar(0.19);
  // Heinous farts shake the whole screen.
  const quake = body.heinous && !calm ? body.loud * 0.09 : 0;
  camera.position.x = (Math.random() - 0.5) * quake;
  camera.position.y = 0.1 + (Math.random() - 0.5) * quake;
  if (visitor) moveVisitor(dt);
  if (!calm) stars.rotation.z = t * 0.006;

  const foul = body.heinous ? 2 : 1;
  for (let i = 0; i < 3 * foul; i++) if (Math.random() < body.loud * 0.9) {
    const p = puffs[nextPuff = (nextPuff + 1) % GAS];
    p.age = 0;
    p.size = (0.03 + Math.random() * 0.05) * foul;
    p.p.set((Math.random() - 0.5) * 0.08, -0.38, size.hole).applyEuler(butt.rotation).add(butt.position);
    p.v.set((Math.random() - 0.5) * 1.5, -0.7 - Math.random() * 0.9, 0.8 + Math.random() * 1.3).multiplyScalar(0.5 + body.loud);
  }
  puffs.forEach((p, i) => {
    p.age += dt;
    p.p.addScaledVector(p.v, dt);
    p.v.multiplyScalar(1 - dt * 1.2);
    spot.position.copy(p.p);
    spot.scale.setScalar(p.age < 1.5 ? (p.size + p.age * 0.12) * (1 - (p.age / 1.5) ** 3) : 0);
    spot.updateMatrix();
    gas.setMatrixAt(i, spot.matrix);
  });
  gas.instanceMatrix.needsUpdate = true;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.fartDebug = { get flying() { return flying; }, noVisitors() { visitAt = Infinity; }, stock, playing, body, get count() { return count; }, get visitor() { return visitor; }, sendVisitor, meetVisitor, hitMoon, wear, play, held, openAudio, BODIES, SKINS, get shape() { return shape; }, get skin() { return skin; }, get audio() { return audio; }, moon, camera, nasty, foulness, renderer };
