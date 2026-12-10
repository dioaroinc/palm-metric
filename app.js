{
'use strict';
const CFG = Object.assign({KAKAO_JS_KEY:'', SITE_URL:'', USE_MEDIAPIPE:true}, window.PALM_CONFIG || {});
const $ = s => document.querySelector(s);
const isMobile = () => matchMedia('(max-width:900px)').matches;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const median = a => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
const pct = (a, p) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };

/* ---------- line types & templates (palm frame: u 0 = thumb side, 1 = pinky side; v 0 = finger base, 1 = wrist) ---------- */
const LT = {
  heart:{name:'감정선', color:'#e0197d', fact:.075},
  head:{name:'두뇌선', color:'#1f6bff', fact:.08},
  life:{name:'생명선', color:'#ff5a1f', fact:.09},
  fate:{name:'운명선', color:'#00a39a', fact:.07},
  sun:{name:'태양선', color:'#e8a200', fact:.06}
};
const ORDER = ['heart', 'head', 'life', 'fate', 'sun'];
const TPL = {
  heart:[[0.99,0.25],[0.78,0.215],[0.58,0.19],[0.40,0.165],[0.23,0.085]],
  head:[[0.03,0.34],[0.22,0.37],[0.42,0.42],[0.60,0.48],[0.77,0.55]],
  life:[[0.05,0.37],[0.25,0.44],[0.37,0.60],[0.38,0.80],[0.30,0.99]],
  fate:[[0.55,0.98],[0.54,0.78],[0.52,0.58],[0.51,0.38],[0.50,0.17]],
  sun:[[0.72,0.62],[0.715,0.45],[0.70,0.27]]
};
const CLAR = {deep:'진함', mid:'보통', faint:'흐림'};
// where each line normally runs: short version for the mobile bar, long version for the settings panel
const WHERE = {
  heart:['새끼 쪽 손날 → 검지·중지 아래, 맨 위 가로 주름', '새끼손가락 아래 손날에서 시작해 검지나 중지 아래로 가는, 손가락 바로 밑의 첫 번째 가로 주름이에요.'],
  head:['엄지·검지 사이 → 손바닥 가운데로 비스듬히', '엄지와 검지 사이에서 시작해 손바닥을 비스듬히 가로지르는 가운데 가로 주름이에요. 감정선보다 아래에 있어요.'],
  life:['엄지·검지 사이 → 엄지 두덩을 감싸며 손목으로', '두뇌선 시작점 근처(엄지와 검지 사이)에서 시작해, 엄지 아래 두툼한 부분을 둥글게 감싸며 손목 쪽으로 내려가요.'],
  fate:['손목 가운데 → 중지 쪽 세로 주름 · 없으면 삭제', '손목 가운데쯤에서 중지 쪽으로 올라가는 세로 주름이에요. 없거나 흐린 사람이 많으니 안 보이면 지워도 돼요.'],
  sun:['약지 아래 짧은 세로 주름 · 없으면 삭제', '약지 아래로 올라가는 짧은 세로 주름이에요. 없는 사람이 많아요.']
};
const SHAPES = {
  earth:{name:'흙형', desc:'네모난 손바닥 · 짧은 손가락'},
  air:{name:'공기형', desc:'네모난 손바닥 · 긴 손가락'},
  fire:{name:'불형', desc:'긴 손바닥 · 짧은 손가락'},
  water:{name:'물형', desc:'긴 손바닥 · 긴 손가락'}
};

/* ---------- state ---------- */
const S = {
  hand:'R', photo:null, pw:0, ph:0, frame:null, lines:{}, geo:null, shape:null, shapeAuto:null,
  sel:null, selPt:-1, undo:[], mode:'edit', drawType:null, grid:true, candor:3, method:'', report:null, shared:false
};

/* ---------- geometry helpers ---------- */
const fromUV = (f, [u, v]) => [f.O[0] + u * f.U[0] + v * f.V[0], f.O[1] + u * f.U[1] + v * f.V[1]];
const toUV = (f, [x, y]) => {
  const det = f.U[0] * f.V[1] - f.U[1] * f.V[0] || 1e-9, dx = x - f.O[0], dy = y - f.O[1];
  return [(dx * f.V[1] - dy * f.V[0]) / det, (f.U[0] * dy - f.U[1] * dx) / det];
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function spline(pts, seg = 10) {
  if (pts.length < 2) return pts.slice();
  if (pts.length === 2) { const o = []; for (let i = 0; i <= seg; i++) { const t = i / seg; o.push([pts[0][0] + (pts[1][0] - pts[0][0]) * t, pts[0][1] + (pts[1][1] - pts[0][1]) * t]); } return o; }
  const o = [], n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    for (let j = 0; j < seg; j++) {
      const t = j / seg, t2 = t * t, t3 = t2 * t;
      o.push([0, 1].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  o.push(pts[n - 1].slice());
  return o;
}
const arcLen = p => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s; };
function resample(p, n) {
  const L = arcLen(p); if (L === 0 || p.length < 2) return Array.from({length:n}, () => p[0].slice());
  const out = [p[0].slice()]; let acc = 0, j = 1;
  for (let k = 1; k < n - 1; k++) {
    const target = L * k / (n - 1);
    while (j < p.length && acc + dist(p[j - 1], p[j]) < target) { acc += dist(p[j - 1], p[j]); j++; }
    if (j >= p.length) break;
    const seg = dist(p[j - 1], p[j]) || 1e-9, t = (target - acc) / seg;
    out.push([p[j - 1][0] + (p[j][0] - p[j - 1][0]) * t, p[j - 1][1] + (p[j][1] - p[j - 1][1]) * t]);
  }
  out.push(p[p.length - 1].slice());
  return out;
}
function distToPoly(pt, poly) {
  let best = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1], b = poly[i], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-9;
    const t = clamp(((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / L, 0, 1);
    best = Math.min(best, Math.hypot(pt[0] - a[0] - t * dx, pt[1] - a[1] - t * dy));
  }
  return best;
}

/* ---------- image processing ---------- */
function boxBlur(src, w, h, r) {
  if (r < 1) return Float32Array.from(src);
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), d = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0; const o = y * w;
    for (let x = -r; x <= r; x++) s += src[o + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) { tmp[o + x] = s / d; s += src[o + clamp(x + r + 1, 0, w - 1)] - src[o + clamp(x - r, 0, w - 1)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = s / d; s += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x]; }
  }
  return out;
}
const gauss = (src, w, h, sigma) => { const r = Math.max(1, Math.round(sigma * 0.9)); let a = boxBlur(src, w, h, r); a = boxBlur(a, w, h, r); return boxBlur(a, w, h, r); };
function binMorph(m, w, h, r, dilate) {
  const f = new Float32Array(w * h); for (let i = 0; i < m.length; i++) f[i] = m[i];
  const b = boxBlur(boxBlur(f, w, h, 0), w, h, r), o = new Uint8Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = dilate ? (b[i] > 0.001 ? 1 : 0) : (b[i] > 0.999 ? 1 : 0);
  return o;
}
function largestComp(m, w, h) {
  const lab = new Int32Array(w * h), q = new Int32Array(w * h); let best = 0, bestId = 0, id = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || lab[i]) continue;
    id++; let qh = 0, qt = 0, n = 0; q[qt++] = i; lab[i] = id;
    while (qh < qt) {
      const p = q[qh++]; n++; const x = p % w, y = (p / w) | 0;
      if (x > 0 && m[p - 1] && !lab[p - 1]) { lab[p - 1] = id; q[qt++] = p - 1; }
      if (x < w - 1 && m[p + 1] && !lab[p + 1]) { lab[p + 1] = id; q[qt++] = p + 1; }
      if (y > 0 && m[p - w] && !lab[p - w]) { lab[p - w] = id; q[qt++] = p - w; }
      if (y < h - 1 && m[p + w] && !lab[p + w]) { lab[p + w] = id; q[qt++] = p + w; }
    }
    if (n > best) { best = n; bestId = id; }
  }
  const o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = lab[i] === bestId && bestId ? 1 : 0;
  return {mask:o, area:best};
}
function fillHoles(m, w, h) {
  const seen = new Uint8Array(w * h), q = new Int32Array(w * h); let qt = 0, qh = 0;
  const push = p => { if (!m[p] && !seen[p]) { seen[p] = 1; q[qt++] = p; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qh < qt) { const p = q[qh++], x = p % w, y = (p / w) | 0; if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (y > 0) push(p - w); if (y < h - 1) push(p + w); }
  const o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = m[i] || !seen[i] ? 1 : 0;
  return o;
}

let mpPromise = null;
async function mediapipeLandmarks(canvas) {
  if (!CFG.USE_MEDIAPIPE || window.self !== window.top || /claude|anthropic/.test(location.hostname)) return null;
  const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  if (!mpPromise) mpPromise = (async () => {
    const vision = await import(base + '/vision_bundle.mjs');
    const fs = await vision.FilesetResolver.forVisionTasks(base + '/wasm');
    return vision.HandLandmarker.createFromOptions(fs, {baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'}, runningMode:'IMAGE', numHands:1});
  })();
  const hl = await Promise.race([mpPromise, sleep(9000).then(() => { throw new Error('timeout'); })]);
  const r = hl.detect(canvas);
  return r && r.landmarks && r.landmarks[0] ? r.landmarks[0] : null;
}

/* detect: returns frame (normalized by width), lines, geometry */
async function detect(photo, hand, onStep, opts = {}) {
  let si = 0; const step = () => onStep(si++);
  const maxS = 720, sc = Math.min(1, maxS / Math.max(photo.width, photo.height));
  const w = Math.round(photo.width * sc), h = Math.round(photo.height * sc);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', {willReadFrequently:true}); g.drawImage(photo, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, N = w * h;
  const Y = new Float32Array(N), Cb = new Float32Array(N), Cr = new Float32Array(N);
  for (let i = 0, j = 0; i < N; i++, j += 4) {
    const r = d[j], gg = d[j + 1], b = d[j + 2];
    Y[i] = 0.299 * r + 0.587 * gg + 0.114 * b; Cb[i] = 128 - 0.168736 * r - 0.331264 * gg + 0.5 * b; Cr[i] = 128 + 0.5 * r - 0.418688 * gg - 0.081312 * b;
  }
  await step();
  const FI = opts.frameIn ? {O:opts.frameIn.O.map(x => x * w), U:opts.frameIn.U.map(x => x * w), V:opts.frameIn.V.map(x => x * w)} : null;
  // 1) skin mask
  let gm = new Uint8Array(N);
  for (let i = 0; i < N; i++) gm[i] = Cr[i] > 134 && Cr[i] < 182 && Cb[i] > 78 && Cb[i] < 132 && Y[i] > 45 ? 1 : 0;
  let comp = largestComp(gm, w, h), stats = [];
  if (FI) { for (let k = 0; k < 1500; k++) { const p = fromUV(FI, [0.25 + Math.random() * 0.5, 0.3 + Math.random() * 0.45]); const x = p[0] | 0, y = p[1] | 0; if (x >= 0 && y >= 0 && x < w && y < h) stats.push(y * w + x); } }
  else if (comp.area > N * 0.04) { for (let i = 0; i < N; i += 3) if (comp.mask[i]) stats.push(i); }
  else { const cx = w / 2, cy = h * 0.55, s = Math.min(w, h) * 0.12; for (let y = cy - s; y < cy + s; y += 2) for (let x = cx - s; x < cx + s; x += 2) stats.push((y | 0) * w + (x | 0)); }
  const mean = a => a.reduce((s, i) => s + i, 0) / a.length;
  const mcb = mean(stats.map(i => Cb[i])), mcr = mean(stats.map(i => Cr[i]));
  const scb = Math.max(4, Math.sqrt(mean(stats.map(i => (Cb[i] - mcb) ** 2)))), scr = Math.max(4, Math.sqrt(mean(stats.map(i => (Cr[i] - mcr) ** 2))));
  let m = new Uint8Array(N);
  for (let i = 0; i < N; i++) m[i] = ((Cb[i] - mcb) / scb) ** 2 + ((Cr[i] - mcr) / scr) ** 2 < 10 && Y[i] > 30 ? 1 : 0;
  const rr = Math.max(1, Math.round(Math.max(w, h) * 0.003));
  m = binMorph(binMorph(m, w, h, rr, true), w, h, rr, false);
  if (FI) {
    let inQ = 0, onQ = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, q = toUV(FI, [x, y]), inside = q[0] > -0.06 && q[0] < 1.06 && q[1] > -0.1 && q[1] < 1.08;
      if (!inside) { m[i] = 0; continue; }
      if (q[0] > 0 && q[0] < 1 && q[1] > 0 && q[1] < 1) { inQ++; if (m[i]) onQ++; }
    }
    if (onQ / Math.max(1, inQ) < 0.55) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = toUV(FI, [x, y]); m[y * w + x] = q[0] > -0.04 && q[0] < 1.04 && q[1] > -0.08 && q[1] < 1.06 ? 1 : 0; }
  }
  comp = largestComp(m, w, h); m = fillHoles(comp.mask, w, h);
  await step();

  // 2) palm frame
  let frame = null, geo = {palmRatio:1.1, fingerRatio:0.8}, method = '', conf = 0, thumbRight = hand === 'R';
  let lm = null;
  if (!FI) { try { lm = await mediapipeLandmarks(c); } catch (e) { lm = null; } }
  if (FI) {
    frame = FI; geo = {palmRatio:Math.hypot(...FI.V) / Math.hypot(...FI.U), fingerRatio:opts.fingerRatio || 0.8};
    method = '사용자가 맞춘 손바닥 위치 + 주름 필터'; conf = 1;
  } else if (lm) {
    const P = i => [lm[i].x * w, lm[i].y * h];
    const l5 = P(5), l17 = P(17), l0 = P(0), l9 = P(9), l12 = P(12);
    const d517 = [l17[0] - l5[0], l17[1] - l5[1]];
    const eI = [l5[0] - d517[0] * 0.2, l5[1] - d517[1] * 0.2], eP = [l17[0] + d517[0] * 0.18, l17[1] + d517[1] * 0.18];
    const mid = [(l5[0] + l17[0]) / 2, (l5[1] + l17[1]) / 2], Vf = [l0[0] - mid[0], l0[1] - mid[1]];
    const O = [eI[0] - Vf[0] * 0.12, eI[1] - Vf[1] * 0.12];
    frame = {O, U:[eP[0] - eI[0], eP[1] - eI[1]], V:[Vf[0] * 1.12, Vf[1] * 1.12]};
    geo = {palmRatio:Math.hypot(...frame.V) / Math.hypot(...frame.U), fingerRatio:dist(l12, l9) / dist(l0, l9)};
    method = '손 랜드마크 모델 + 주름 필터'; conf = 0.9;
  } else if (comp.area > N * 0.05) {
    const rows = [];
    let yTop = -1, yBot = -1, Wmax = 0;
    for (let y = 0; y < h; y++) {
      const runs = []; let st = -1;
      for (let x = 0; x <= w; x++) { const on = x < w && m[y * w + x]; if (on && st < 0) st = x; if (!on && st >= 0) { runs.push([st, x - 1]); st = -1; } }
      rows.push(runs);
      if (runs.length) { if (yTop < 0) yTop = y; yBot = y; for (const r of runs) Wmax = Math.max(Wmax, r[1] - r[0]); }
    }
    const longest = y => rows[y].reduce((b, r) => (r[1] - r[0] > (b ? b[1] - b[0] : -1) ? r : b), null);
    const sig = y => rows[y].filter(r => r[1] - r[0] > Wmax * 0.06).length;
    const mh = yBot - yTop;
    let yF = -1;
    for (let y = yTop; y < yTop + mh * 0.7; y++) if (sig(y) >= 3) yF = y;
    if (yF < 0 || yF - yTop < mh * 0.12) { yF = Math.round(yTop + mh * 0.42); conf = 0.3; } else conf = 0.7;
    yF = Math.min(yBot - 5, yF + Math.round(mh * 0.005));
    const est = Math.min(yBot - yF, Wmax * 1.3);
    const L = [], R = [];
    for (let y = Math.round(yF + est * 0.03); y <= yF + est * 0.2 && y <= yBot; y++) { const r = longest(y); if (r) { L.push(r[0]); R.push(r[1]); } }
    let xl = pct(L, 0.7), xr = pct(R, 0.3), W = xr - xl;
    if (!(W > w * 0.1)) { xl = w * 0.22; xr = w * 0.78; W = xr - xl; conf = 0.2; }
    let H = W * 1.08;
    for (let y = Math.round(yF + W * 0.78); y <= Math.min(yBot, yF + W * 1.5); y++) { const r = longest(y); if (!r || r[1] - r[0] < W * 0.8) { H = y - yF; break; } }
    H = clamp(H, W * 0.88, W * 1.32);
    // thumb side
    let pl = 0, pr = 0;
    for (let y = Math.round(yF + H * 0.3); y <= Math.min(yBot, yF + H * 0.75); y++) {
      if (!rows[y].length) continue;
      pl = Math.max(pl, xl - rows[y][0][0]); pr = Math.max(pr, rows[y][rows[y].length - 1][1] - xr);
    }
    if (Math.abs(pr - pl) / W > 0.06) thumbRight = pr > pl;
    frame = thumbRight ? {O:[xr, yF], U:[xl - xr, 0], V:[0, H]} : {O:[xl, yF], U:[xr - xl, 0], V:[0, H]};
    geo = {palmRatio:H / W, fingerRatio:clamp((yF - yTop) / H, 0.4, 1.3)};
    method = '피부 영역 분할 + 주름 필터';
  } else {
    const W = w * 0.56, H = W * 1.08, x0 = (w - W) / 2, y0 = h * 0.38;
    frame = thumbRight ? {O:[x0 + W, y0], U:[-W, 0], V:[0, H]} : {O:[x0, y0], U:[W, 0], V:[0, H]};
    method = '기본 위치(손 영역을 찾지 못함)'; conf = 0.1;
  }
  if (!FI) await step();
  if (opts.frameOnly) return {frame:{O:[frame.O[0] / w, frame.O[1] / w], U:[frame.U[0] / w, frame.U[1] / w], V:[frame.V[0] / w, frame.V[1] / w]}, geo, method, conf};

  // 3) crease (ridge) map: dark thin structures
  const W = Math.hypot(...frame.U);
  const bs = gauss(Y, w, h, Math.max(0.8, W / 230)), bl = gauss(Y, w, h, Math.max(3, W / 38));
  const er = Math.max(2, Math.round(W * 0.035));
  const me = comp.area > N * 0.05 ? binMorph(m, w, h, er, false) : new Uint8Array(N).fill(1);
  const Rm = new Float32Array(N);
  for (let i = 0; i < N; i++) Rm[i] = me[i] ? Math.max(0, bl[i] - bs[i]) : 0;
  const samples = [];
  for (let k = 0; k < 4000; k++) {
    const u = Math.random(), v = Math.random(), p = fromUV(frame, [u, v]), x = p[0] | 0, y = p[1] | 0;
    if (x >= 0 && y >= 0 && x < w && y < h && me[y * w + x]) samples.push(Rm[y * w + x]);
  }
  const p92 = Math.max(1, pct(samples, 0.92));
  for (let i = 0; i < N; i++) Rm[i] = Math.min(1.5, Rm[i] / p92);
  const at = (x, y) => {
    if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return 0;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
    return Rm[i] * (1 - fx) * (1 - fy) + Rm[i + 1] * fx * (1 - fy) + Rm[i + w] * (1 - fx) * fy + Rm[i + w + 1] * fx * fy;
  };
  await step();

  // 4) trace each line with dynamic programming along the template
  const lines = {};
  for (const t of ['heart', 'head', 'life', 'fate']) {
    const tp = resample(spline(TPL[t].map(q => fromUV(frame, q)), 12), 44);
    const n = tp.length, K = 23, c0 = (K - 1) / 2, D = LT[t].fact * W, stp = D / c0;
    const nor = tp.map((p, i) => { const a = tp[Math.max(0, i - 1)], b = tp[Math.min(n - 1, i + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [-dy / L, dx / L, dx / L, dy / L]; });
    const sc2 = [], cost = [], back = [];
    for (let i = 0; i < n; i++) {
      sc2.push(new Float32Array(K)); cost.push(new Float32Array(K)); back.push(new Int8Array(K));
      for (let k = 0; k < K; k++) {
        const o = (k - c0) * stp, x = tp[i][0] + nor[i][0] * o, y = tp[i][1] + nor[i][1] * o, tx = nor[i][2] * 1.5, ty = nor[i][3] * 1.5;
        sc2[i][k] = (at(x, y) * 2 + at(x + tx, y + ty) + at(x - tx, y - ty)) / 4;
      }
    }
    for (let k = 0; k < K; k++) cost[0][k] = sc2[0][k] - 0.08 * ((k - c0) / c0) ** 2;
    for (let i = 1; i < n; i++) for (let k = 0; k < K; k++) {
      let best = -1e9, bj = 0;
      for (let dk = -2; dk <= 2; dk++) { const j = k + dk; if (j < 0 || j >= K) continue; const v = cost[i - 1][j] - 0.05 * dk * dk; if (v > best) { best = v; bj = dk; } }
      cost[i][k] = best + sc2[i][k] - 0.08 * ((k - c0) / c0) ** 2; back[i][k] = bj;
    }
    let k = 0; for (let j = 1; j < K; j++) if (cost[n - 1][j] > cost[n - 1][k]) k = j;
    const ks = new Array(n); for (let i = n - 1; i >= 0; i--) { ks[i] = k; k += back[i][k]; }
    const path = ks.map((kk, i) => { const o = (kk - c0) * stp; return [tp[i][0] + nor[i][0] * o, tp[i][1] + nor[i][1] * o]; });
    const s = ks.map((kk, i) => sc2[i][kk]);
    const med = median(s), thr = Math.max(0.1, med * 0.35);
    let a = 0, b = n - 1;
    while (a < n * 0.3 && s[a] < thr) a++;
    while (b > n * 0.7 && s[b] < thr) b--;
    const kept = path.slice(a, b + 1), ss = s.slice(a, b + 1);
    let breaks = 0, run = 0;
    for (const v of ss) { if (v < Math.max(0.08, med * 0.3)) run++; else { if (run >= 3) breaks++; run = 0; } }
    const strong = ss.filter(v => v > 0.3).length / ss.length;
    const clarity = med >= 0.55 ? 'deep' : med >= 0.3 ? 'mid' : 'faint';
    if (t === 'fate' && (med < 0.28 || strong < 0.45)) continue;
    lines[t] = {pts:resample(kept, 5).map(p => [p[0] / w, p[1] / w]), clarity, clarityAuto:clarity, breaks:Math.min(3, breaks), breaksAuto:Math.min(3, breaks), fork:false, edited:false, strength:+med.toFixed(2)};
  }
  await step();
  const nf = {O:[frame.O[0] / w, frame.O[1] / w], U:[frame.U[0] / w, frame.U[1] / w], V:[frame.V[0] / w, frame.V[1] / w]};
  return {frame:nf, lines, geo, method, conf};
}

/* ---------- features ---------- */
function orient(t, uv) {
  const a = uv[0], b = uv[uv.length - 1];
  const flip = t === 'life' ? a[1] > b[1] : t === 'head' ? a[0] > b[0] : t === 'heart' ? a[0] < b[0] : a[1] < b[1];
  return flip ? uv.slice().reverse() : uv;
}
function linesToUV(lines, frame) {
  const o = {};
  for (const t in lines) o[t] = orient(t, lines[t].pts.map(p => toUV(frame, p)));
  return o;
}
function features(uvLines, meta, geo, shapeOverride) {
  const r = geo.palmRatio || 1.1;
  const M = q => [q[0], q[1] * r];
  const F = {}, V = {};
  const vAtU = (t, u) => { const p = uvLines[t] && spline(uvLines[t], 8); if (!p) return null; let best = null, bd = 1e9; for (const q of p) { const d = Math.abs(q[0] - u); if (d < bd) { bd = d; best = q[1]; } } return best; };
  for (const t in uvLines) {
    const p = spline(uvLines[t], 10).map(M), L = arcLen(p), a = p[0], b = p[p.length - 1], ch = dist(a, b) || 1e-6;
    let sag = 0; for (const q of p) sag = Math.max(sag, Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / ch);
    const md = meta[t] || {};
    V[t] = {len:L, curv:sag / ch, angle:Math.atan2(b[1] - a[1], Math.abs(b[0] - a[0]) || 1e-6) * 180 / Math.PI, clarity:md.clarity || 'mid', breaks:md.breaks || 0, fork:!!md.fork, start:uvLines[t][0], end:uvLines[t][uvLines[t].length - 1], maxU:Math.max(...spline(uvLines[t], 8).map(q => q[0]))};
    F[t + '.clarity'] = V[t].clarity; F[t + '.breaks'] = V[t].breaks > 0 ? '1+' : '0'; F[t + '.fork'] = V[t].fork ? 'yes' : 'no';
  }
  if (V.life) { F['life.len'] = V.life.len < 0.7 ? 'short' : V.life.len > 0.95 ? 'long' : 'mid'; F['life.sweep'] = V.life.maxU < 0.33 ? 'narrow' : V.life.maxU > 0.43 ? 'wide' : 'mid'; }
  if (V.head) { F['head.len'] = V.head.len < 0.6 ? 'short' : V.head.len > 0.82 ? 'long' : 'mid'; const an = V.head.angle; F['head.slope'] = an < 12 ? 'straight' : an > 25 ? 'steep' : 'gentle'; }
  if (V.heart) { const eu = V.heart.end[0]; F['heart.end'] = eu < 0.2 ? 'index' : eu <= 0.32 ? 'between' : 'middle'; F['heart.curve'] = V.heart.curv > 0.07 ? 'curved' : 'straight'; F['heart.len'] = V.heart.len < 0.55 ? 'short' : V.heart.len > 0.82 ? 'long' : 'mid'; }
  if (V.head && V.life) { const gp = dist(M(V.head.start), M(V.life.start)); V.gap = gp; F['headlife'] = gp < 0.05 ? 'joined' : gp > 0.1 ? 'apart' : 'close'; }
  F['fate.present'] = V.fate ? 'yes' : 'no';
  if (V.fate) {
    const st = V.fate.start, en = V.fate.end, lu = (() => { const p = uvLines.life && spline(uvLines.life, 8); if (!p) return null; let best = null, bd = 1e9; for (const q of p) { const d = Math.abs(q[1] - st[1]); if (d < bd) { bd = d; best = q[0]; } } return best; })();
    F['fate.origin'] = lu != null && st[0] < lu ? 'life' : st[0] > 0.62 ? 'moon' : 'wrist';
    const hv = vAtU('heart', en[0]) ?? 0.2, dv = vAtU('head', en[0]) ?? 0.42;
    F['fate.reach'] = en[1] < hv - 0.03 ? 'full' : en[1] < dv - 0.03 ? 'heart' : 'head';
  }
  F['sun.present'] = V.sun ? 'yes' : 'no';
  const square = r <= 1.12, long = geo.fingerRatio >= 0.8;
  const auto = square ? (long ? 'air' : 'earth') : (long ? 'water' : 'fire');
  F.shape = shapeOverride || auto;
  return {F, V, autoShape:auto};
}

/* ---------- rule base ---------- */
const AREAS = [
  {id:'mind', name:'성격과 사고방식'}, {id:'work', name:'일과 진로'}, {id:'money', name:'재물'},
  {id:'love', name:'연애와 관계'}, {id:'energy', name:'체력과 리듬'}, {id:'change', name:'변화와 이동'}
];
const PERIODS = {all:'전체 경향', early:'초년 (~29세)', mid:'중년 (30~49세)', late:'말년 (50세~)'};
// tone: p = 강점, c = 주의(반드시 조언 동반), n = 중립
const RULES = [
  // 성격과 사고방식
  {id:'M01', a:'mind', w:{'head.slope':'straight'}, t:'p', s:8, tag:'사실 중심 사고', x:'판단 기준이 분명하고 사실과 숫자를 중심으로 생각하는 편이에요.'},
  {id:'M02', a:'mind', w:{'head.slope':'steep'}, t:'p', s:6, tag:'풍부한 상상력', x:'상상력과 감수성이 강해 남들이 못 본 아이디어를 잘 떠올려요.'},
  {id:'M03', a:'mind', w:{'head.slope':'steep'}, t:'c', s:-4, x:'생각이 감정 쪽으로 흐르면 걱정을 키우기 쉬워요.', soft:'가끔 생각이 많아질 수 있어요.', adv:'걱정이 길어지면 종이에 적고, 오늘 할 수 있는 한 가지만 고르세요.'},
  {id:'M04', a:'mind', w:{'head.slope':'gentle'}, t:'p', s:5, tag:'이성과 감성의 균형', x:'논리와 직관을 상황에 맞게 섞어 쓰는 균형형 사고예요.'},
  {id:'M05', a:'mind', w:{'head.len':'long'}, t:'p', s:6, x:'생각의 범위가 넓고, 결정 전에 여러 경우를 꼼꼼히 따져 봐요.'},
  {id:'M06', a:'mind', w:{'head.len':'long', shape:['water', 'air']}, t:'c', s:-5, x:'고려할 것이 많아 결정을 미루는 경향이 있어요.', soft:'결정에 시간이 걸릴 때가 있어요.', adv:'중요한 일은 결정 마감일을 먼저 정해 두세요.'},
  {id:'M07', a:'mind', w:{'head.len':'short'}, t:'p', s:4, tag:'빠른 판단', x:'핵심만 빠르게 판단하고 바로 움직이는 편이에요.'},
  {id:'M08', a:'mind', w:{'head.len':'short'}, t:'c', s:-3, x:'깊이 검토해야 할 일도 빨리 결론을 내리기 쉬워요.', soft:'가끔 결론을 서두를 때가 있어요.', adv:'큰 결정은 하루 묵힌 뒤 한 번 더 확인하세요.'},
  {id:'M09', a:'mind', w:{'head.fork':'yes'}, t:'p', s:7, tag:'다재다능', x:'두뇌선 끝의 갈래는 두 가지 관점을 함께 쓰는 재주, 표현력의 표시로 봐요.'},
  {id:'M10', a:'mind', w:{headlife:'joined'}, t:'p', s:3, x:'신중하고, 움직이기 전에 위험을 먼저 따지는 편이에요.'},
  {id:'M11', a:'mind', w:{headlife:'joined'}, t:'c', s:-3, p:'early', x:'새로운 시도 앞에서 시작이 늦어질 수 있어요.', soft:'시작할 때 망설임이 있을 수 있어요.', adv:'작게 시험해 보는 단계를 두면 시작이 쉬워져요.'},
  {id:'M12', a:'mind', w:{headlife:'apart'}, t:'p', s:6, tag:'독립적 추진력', x:'독립심이 강하고 대담하게 시작하는 편이에요.'},
  {id:'M13', a:'mind', w:{headlife:'apart'}, t:'c', s:-3, x:'주변과 충분히 맞추지 않고 먼저 움직일 때가 있어요.', soft:'가끔 혼자 앞서 나갈 때가 있어요.', adv:'시작 전에 핵심 관계자 한 명에게만이라도 계획을 공유하세요.'},
  {id:'M14', a:'mind', w:{'head.clarity':'deep'}, t:'p', s:5, tag:'높은 집중력', x:'두뇌선이 진해 한 가지를 오래 붙잡는 집중력이 있어요.'},
  {id:'M15', a:'mind', w:{'head.clarity':'faint'}, t:'c', s:-3, x:'집중이 쉽게 흩어지는 시기가 있어요.', soft:'집중력이 들쑥날쑥할 때가 있어요.', adv:'작업 시간을 25~50분 단위로 끊고 사이사이 쉬어 보세요.'},
  {id:'M16', a:'mind', w:{'head.breaks':'1+'}, t:'n', s:0, p:'mid', x:'두뇌선의 끊김은 생각의 방향이 크게 바뀌는 전환점으로 봐요. 대략 중년기에 관심사가 바뀔 수 있어요.'},
  // 일과 진로
  {id:'W01', a:'work', w:{'fate.present':'yes', 'fate.reach':'full'}, t:'p', s:10, tag:'뚜렷한 진로 축', x:'운명선이 위까지 곧게 올라가 진로의 축이 분명하고, 한 길을 꾸준히 가는 힘이 있어요.'},
  {id:'W02', a:'work', w:{'fate.present':'no'}, t:'p', s:4, tag:'스스로 길을 만드는 유형', x:'정해진 틀보다 스스로 길을 만드는 유형이에요. 여러 경험을 조합하는 데 강해요.'},
  {id:'W03', a:'work', w:{'fate.present':'no'}, t:'c', s:-3, x:'방향을 자주 바꾸면 경력이 쌓이는 속도가 느려질 수 있어요.', soft:'관심사가 넓어 방향이 자주 바뀔 수 있어요.', adv:'1년 단위로 깊게 쌓을 핵심 기술 하나를 정해 두세요.'},
  {id:'W04', a:'work', w:{'fate.origin':'moon'}, t:'p', s:6, p:'early', x:'운명선이 손날 쪽(월구)에서 시작해, 사람들의 지지와 대중을 상대하는 일에서 기회가 오는 흐름이에요.'},
  {id:'W05', a:'work', w:{'fate.origin':'life'}, t:'p', s:4, p:'early', x:'운명선이 생명선 안쪽에서 시작해, 가족이나 가까운 사람의 도움이 진로 초반에 힘이 돼요.'},
  {id:'W06', a:'work', w:{'fate.origin':'wrist'}, t:'p', s:7, p:'early', tag:'자수성가형', x:'운명선이 손목 중앙에서 시작해, 자기 힘으로 일찍 방향을 잡는 자수성가형 흐름이에요.'},
  {id:'W07', a:'work', w:{'fate.reach':'head'}, t:'n', s:0, p:'mid', x:'운명선이 두뇌선 근처에서 멈춰, 30대 중반 전후에 진로를 다시 설계하는 흐름으로 봐요.', adv:'그 시기 전에 다음 단계에 필요한 기술이나 자격을 미리 준비해 두세요.'},
  {id:'W08', a:'work', w:{'fate.reach':'heart'}, t:'n', s:0, p:'late', x:'운명선이 감정선 근처에서 멈춰, 50대 전후에 일의 형태가 바뀌는 흐름이에요. 은퇴보다는 역할 전환에 가까워요.'},
  {id:'W09', a:'work', w:{'fate.breaks':'1+'}, t:'c', s:-3, p:'mid', x:'운명선에 끊김이 있어 이직이나 업종 전환 시기가 올 수 있어요.', soft:'중간에 일의 방향을 바꾸는 시기가 있을 수 있어요.', adv:'전환기를 대비해 6개월치 생활비와 포트폴리오를 준비해 두세요.'},
  {id:'W10', a:'work', w:{'head.slope':['straight', 'gentle'], shape:['earth', 'air']}, t:'p', s:6, x:'분석, 기획, 관리처럼 기준이 분명한 일에서 성과가 잘 나요.'},
  {id:'W11', a:'work', w:{'head.slope':'steep', shape:['water', 'fire']}, t:'p', s:6, x:'콘텐츠, 디자인, 기획처럼 아이디어가 곧 가치가 되는 일에 강점이 있어요.'},
  {id:'W12', a:'work', w:{'sun.present':'yes'}, t:'p', s:7, p:'mid', tag:'드러날수록 커지는 운', x:'태양선이 보여, 이름이 알려지는 일이나 자기표현이 성과로 이어지기 쉬워요.'},
  {id:'W13', a:'work', w:{shape:'fire'}, t:'p', s:5, x:'추진력이 강해 새 일을 시작하고 밀어붙이는 역할이 잘 맞아요.'},
  {id:'W14', a:'work', w:{shape:'fire'}, t:'c', s:-3, x:'시작한 일을 마무리하기 전에 다음 일로 넘어가기 쉬워요.', soft:'새 일에 마음이 먼저 갈 때가 있어요.', adv:'새 일을 시작할 때 끝낼 일 하나를 먼저 정리하세요.'},
  {id:'W15', a:'work', w:{shape:'earth'}, t:'p', s:5, tag:'꾸준한 신뢰형', x:'성실하고 꾸준해 맡은 일을 끝까지 책임지는 신뢰형이에요.'},
  {id:'W16', a:'work', w:{shape:'earth'}, t:'c', s:-2, x:'익숙한 방식을 고수하다 새 기회를 놓칠 수 있어요.', soft:'변화에 적응하는 데 시간이 걸릴 수 있어요.', adv:'분기마다 새 도구나 방법 하나를 시험해 보세요.'},
  // 재물
  {id:'F01', a:'money', w:{'fate.present':'yes', 'fate.clarity':'deep'}, t:'p', s:6, x:'운명선이 진해 수입의 흐름이 비교적 안정적인 편으로 봐요.'},
  {id:'F02', a:'money', w:{'head.slope':['straight', 'gentle'], 'head.len':['mid', 'long']}, t:'p', s:6, tag:'계획적인 돈 관리', x:'숫자 감각이 있어 계획을 세워 돈을 관리하는 편이에요.'},
  {id:'F03', a:'money', w:{'head.slope':'steep'}, t:'c', s:-4, x:'기분이나 분위기에 따라 지출이 늘기 쉬워요.', soft:'가끔 충동적인 지출이 생길 수 있어요.', adv:'월급날 저축을 자동이체로 먼저 빼 두세요.'},
  {id:'F04', a:'money', w:{'sun.present':'yes'}, t:'p', s:6, x:'인기나 평판이 수입으로 연결되기 쉬운 손이에요.'},
  {id:'F05', a:'money', w:{'fate.present':'no'}, t:'c', s:-3, x:'수입이 일정하지 않은 시기가 생길 수 있어요.', soft:'수입에 굴곡이 있을 수 있어요.', adv:'수입이 좋은 달에 떼어 둘 비상금 비율을 미리 정해 두세요.'},
  {id:'F06', a:'money', w:{shape:'earth'}, t:'p', s:5, p:'late', x:'모으는 힘이 좋아 시간이 갈수록 자산이 쌓이는 타입이에요.'},
  {id:'F07', a:'money', w:{shape:'air'}, t:'p', s:4, x:'정보를 빨리 모아 기회를 판단하는 감각이 있어요.'},
  {id:'F08', a:'money', w:{shape:'air'}, t:'c', s:-2, x:'정보가 많을수록 투자 판단이 흔들릴 수 있어요.', soft:'정보에 따라 마음이 바뀔 때가 있어요.', adv:'투자 원칙 세 가지를 적어 두고, 그 밖의 정보는 걸러 들으세요.'},
  {id:'F09', a:'money', w:{headlife:'apart'}, t:'p', s:3, p:'mid', x:'기회가 보이면 과감하게 움직여 수익을 만드는 힘이 있어요.'},
  {id:'F10', a:'money', w:{headlife:'apart'}, t:'c', s:-3, x:'과감함이 지나치면 손실 규모가 커지기 쉬워요.', soft:'가끔 크게 거는 선택을 할 수 있어요.', adv:'한 번에 거는 금액의 상한을 미리 정해 두세요.'},
  {id:'F11', a:'money', w:{shape:'water'}, t:'c', s:-2, x:'사람을 돕다가 돈 관리가 느슨해지기 쉬워요.', soft:'정에 약해 지출이 생길 수 있어요.', adv:'빌려주거나 보증하는 일에는 미리 정한 한도를 지키세요.'},
  // 연애와 관계
  {id:'L01', a:'love', w:{'heart.end':'index'}, t:'p', s:6, tag:'헌신형 연애관', x:'감정선이 검지 아래까지 뻗어, 관계에 진심이고 상대에게 헌신하는 편이에요.'},
  {id:'L02', a:'love', w:{'heart.end':'index'}, t:'c', s:-3, x:'상대에게 기대가 높아 실망도 크게 느끼기 쉬워요.', soft:'가끔 기대가 커서 서운할 수 있어요.', adv:'바라는 것을 짐작하게 두지 말고 말로 분명히 전해 보세요.'},
  {id:'L03', a:'love', w:{'heart.end':'between'}, t:'p', s:8, tag:'균형 잡힌 연애관', x:'감정선이 검지와 중지 사이에서 끝나, 감정과 현실의 균형을 잘 잡는 안정적인 연애관이에요.'},
  {id:'L04', a:'love', w:{'heart.end':'middle'}, t:'p', s:3, tag:'현실적인 관계관', x:'감정선이 중지 아래에서 끝나, 현실적이고 자기 기준이 분명한 관계를 선호해요.'},
  {id:'L05', a:'love', w:{'heart.end':'middle'}, t:'c', s:-4, x:'자기 감정을 우선하다 상대의 마음을 늦게 알아챌 수 있어요.', soft:'가끔 상대의 마음을 늦게 알아챌 수 있어요.', adv:'일주일에 한 번은 상대의 요즘 고민을 먼저 물어보세요.'},
  {id:'L06', a:'love', w:{'heart.curve':'curved'}, t:'p', s:5, x:'감정선이 둥글게 휘어 감정 표현이 풍부하고 따뜻하게 다가가는 편이에요.'},
  {id:'L07', a:'love', w:{'heart.curve':'straight'}, t:'p', s:3, x:'감정선이 곧아 감정을 차분하게 다루고 쉽게 흔들리지 않아요.'},
  {id:'L08', a:'love', w:{'heart.curve':'straight'}, t:'c', s:-3, x:'속마음을 잘 드러내지 않아 거리감을 준다는 말을 듣기 쉬워요.', soft:'표현이 적어 오해를 살 때가 있어요.', adv:'고마움과 서운함을 그때그때 짧게라도 말해 보세요.'},
  {id:'L09', a:'love', w:{'heart.fork':'yes'}, t:'p', s:6, tag:'사교적 공감력', x:'감정선 끝의 갈래는 풍부한 감정과 사교성의 표시예요. 사람을 편하게 해 줘요.'},
  {id:'L10', a:'love', w:{'heart.breaks':'1+'}, t:'c', s:-3, p:'mid', x:'관계에서 감정 기복이 커지는 시기가 있을 수 있어요.', soft:'마음이 흔들리는 시기가 있을 수 있어요.', adv:'마음이 흔들릴 때는 큰 결정을 미루고 대화를 먼저 하세요.'},
  {id:'L11', a:'love', w:{'heart.clarity':'deep'}, t:'p', s:5, x:'감정선이 진해 감정이 깊고, 한 번 맺은 관계를 오래 지켜요.'},
  {id:'L12', a:'love', w:{'heart.end':'index', shape:'water'}, t:'c', s:-3, x:'공감이 깊은 만큼 상대의 감정에 쉽게 지쳐요.', soft:'상대의 감정에 영향을 많이 받는 편이에요.', adv:'관계 안에서도 혼자 쉬는 시간을 미리 약속해 두세요.'},
  // 체력과 리듬
  {id:'E01', a:'energy', w:{'life.sweep':'wide'}, t:'p', s:10, tag:'넓은 활동 반경', x:'생명선이 손바닥 가운데까지 넓게 휘어, 활동량이 많고 회복력이 좋은 편이에요.'},
  {id:'E02', a:'energy', w:{'life.sweep':'narrow'}, t:'n', s:0, x:'생명선이 엄지 쪽에 가깝게 돌아, 에너지를 아껴 쓰는 신중한 리듬이에요.'},
  {id:'E03', a:'energy', w:{'life.sweep':'narrow'}, t:'c', s:-4, x:'무리하면 회복에 시간이 걸리는 편이에요.', soft:'가끔 피로가 쌓일 수 있어요.', adv:'바쁜 시기일수록 쉬는 시간을 일정에 먼저 넣어 두세요.'},
  {id:'E04', a:'energy', w:{'life.clarity':'deep'}, t:'p', s:6, tag:'강한 지구력', x:'생명선이 진해 꾸준히 버티는 지구력이 있어요.'},
  {id:'E05', a:'energy', w:{'life.clarity':'faint'}, t:'c', s:-4, x:'체력을 믿고 밀어붙이기보다 관리가 필요한 손이에요.', soft:'컨디션 관리에 신경 쓰면 좋은 손이에요.', adv:'수면 시간이나 운동 횟수처럼 잴 수 있는 습관 하나를 정해 기록해 보세요.'},
  {id:'E06', a:'energy', w:{'life.breaks':'1+'}, t:'n', s:0, p:'mid', x:'생명선의 끊김은 생활 환경이 바뀌는 전환기로 읽어요. 수명과는 관계가 없어요.', adv:'전환기에는 수면과 식사 같은 생활 리듬부터 다시 잡으세요.'},
  {id:'E07', a:'energy', w:{'life.len':'long'}, t:'p', s:5, p:'late', x:'생명선이 길게 이어져, 나이가 들어도 활동 폭이 넓은 편으로 봐요.'},
  {id:'E08', a:'energy', w:{'life.len':'short'}, t:'n', s:0, x:'생명선의 길이는 수명과 관계가 없어요. 짧은 생명선은 에너지를 짧게 몰아 쓰는 리듬으로 읽어요.'},
  {id:'E09', a:'energy', w:{'life.len':'short'}, t:'c', s:-3, x:'몰아서 일한 뒤 길게 지치는 패턴이 생기기 쉬워요.', soft:'가끔 몰아서 지칠 때가 있어요.', adv:'하루 에너지를 오전과 오후로 나눠 쓰는 습관을 들이세요.'},
  {id:'E10', a:'energy', w:{shape:'fire', 'life.sweep':['wide', 'mid']}, t:'p', s:5, x:'추진력과 체력이 함께 받쳐 주는 손이에요.'},
  {id:'E11', a:'energy', w:{'head.len':'long', 'life.clarity':['mid', 'faint']}, t:'c', s:-2, x:'머리를 많이 쓰는 만큼 몸의 피로를 늦게 알아채기 쉬워요.', soft:'생각이 많은 날엔 피로가 쌓일 수 있어요.', adv:'오래 앉아 있는 날엔 한 시간에 한 번 몸을 움직이세요.'},
  // 변화와 이동
  {id:'C01', a:'change', w:{'fate.origin':'moon'}, t:'p', s:7, tag:'새 환경에서 열리는 운', x:'새로운 환경과 사람을 만날 때 운이 열리는 흐름이에요. 이동이나 해외와 인연이 있어요.'},
  {id:'C02', a:'change', w:{'life.fork':'yes'}, t:'p', s:6, p:'late', x:'생명선 끝의 갈래는 활동 무대를 넓히는 표시로 봐요. 이사나 해외 경험과 인연이 있어요.'},
  {id:'C03', a:'change', w:{'head.breaks':'1+'}, t:'n', s:0, p:'mid', x:'인생 중반에 관심사나 일의 방향이 바뀌는 전환점이 보여요.', adv:'지금 관심 가는 분야를 작게라도 기록해 두면 전환이 기회가 돼요.'},
  {id:'C04', a:'change', w:{headlife:'apart'}, t:'p', s:5, p:'early', x:'익숙한 곳을 떠나 새로 시작하는 데 두려움이 적어요.'},
  {id:'C05', a:'change', w:{headlife:['joined', 'close']}, t:'n', s:0, x:'익숙한 기반을 먼저 다진 뒤 움직일 때 결과가 좋아요.'},
  {id:'C06', a:'change', w:{shape:'water'}, t:'p', s:3, x:'분위기 변화에 민감해 새 환경의 흐름을 빨리 읽어요.'},
  {id:'C07', a:'change', w:{shape:'water'}, t:'c', s:-2, x:'변화가 잦으면 쉽게 지칠 수 있어요.', soft:'변화가 많을 땐 피곤할 수 있어요.', adv:'이동이 많은 시기엔 고정된 루틴 하나를 꼭 지키세요.'},
  {id:'C08', a:'change', w:{shape:'air'}, t:'p', s:5, x:'새로운 정보와 사람을 반기는 편이라 변화에 빨리 적응해요.'},
  {id:'C09', a:'change', w:{shape:'earth'}, t:'n', s:0, x:'자주 옮기기보다 한곳에 뿌리내릴 때 안정감을 느끼는 타입이에요.'}
];
const FLABEL = {
  'head.slope':'두뇌선 기울기', 'head.len':'두뇌선 길이', 'head.fork':'두뇌선 끝 갈래', 'head.clarity':'두뇌선 선명도', 'head.breaks':'두뇌선 끊김',
  'heart.end':'감정선 끝 위치', 'heart.curve':'감정선 곡률', 'heart.len':'감정선 길이', 'heart.fork':'감정선 끝 갈래', 'heart.clarity':'감정선 선명도', 'heart.breaks':'감정선 끊김',
  'life.sweep':'생명선 반경', 'life.len':'생명선 길이', 'life.clarity':'생명선 선명도', 'life.breaks':'생명선 끊김', 'life.fork':'생명선 끝 갈래',
  'fate.present':'운명선', 'fate.origin':'운명선 시작점', 'fate.reach':'운명선 끝점', 'fate.clarity':'운명선 선명도', 'fate.breaks':'운명선 끊김',
  'sun.present':'태양선', headlife:'생명선·두뇌선 시작 간격', shape:'손 모양'
};
const VLABEL = {straight:'완만(직선형)', gentle:'보통', steep:'급경사', short:'짧음', mid:'보통', long:'김', yes:'있음', no:'없음', deep:'진함', faint:'흐림', '0':'없음', '1+':'있음',
  index:'검지 아래', between:'검지·중지 사이', middle:'중지 아래', curved:'곡선형', narrow:'좁음', wide:'넓음', joined:'붙음', close:'가까움', apart:'떨어짐',
  moon:'손날 쪽(월구)', life:'생명선 안쪽', wrist:'손목 중앙', full:'중지 뿌리 쪽까지', head:'두뇌선에서 멈춤', heart:'감정선에서 멈춤',
  earth:'흙형', air:'공기형', fire:'불형', water:'물형'};

function numFor(key, V) {
  const [t, k] = key.split('.');
  if (key === 'headlife' && V.gap != null) return `${V.gap.toFixed(2)}W`;
  if (!V[t]) return '';
  if (k === 'slope') return `${V[t].angle.toFixed(0)}°`;
  if (k === 'len') return `${V[t].len.toFixed(2)}W`;
  if (k === 'sweep') return `${V[t].maxU.toFixed(2)}W`;
  if (k === 'curve') return `${V[t].curv.toFixed(2)}`;
  return '';
}
function runEngine(F, V, candor) {
  const hits = RULES.filter(r => Object.entries(r.w).every(([k, v]) => F[k] != null && (Array.isArray(v) ? v.includes(F[k]) : F[k] === v)));
  const out = {};
  for (const A of AREAS) {
    const rs = hits.filter(r => r.a === A.id);
    const score = clamp(50 + rs.reduce((s, r) => s + r.s * 2.2, 0), 12, 95);
    const pos = rs.filter(r => r.t === 'p'), neu = rs.filter(r => r.t === 'n');
    let cau = rs.filter(r => r.t === 'c').sort((a, b) => a.s - b.s);
    const lim = candor <= 3 ? 0 : candor <= 5 ? 1 : candor === 6 ? 2 : 99;
    cau = cau.slice(0, lim);
    const useSoft = candor <= 5;
    const items = [...pos, ...neu, ...cau].map(r => ({r, text:r.t === 'c' && useSoft ? r.soft : r.x, why:Object.keys(r.w).map(k => `${FLABEL[k] || k} ${VLABEL[F[k]] || F[k]}${numFor(k, V) ? ` (${numFor(k, V)})` : ''}`).join(' · ')}));
    const byP = {};
    for (const it of items) { const p = it.r.p || 'all'; (byP[p] = byP[p] || []).push(it); }
    for (const p in byP) {
      const rank = it => it.r.t === 'p' ? 0 : it.r.t === 'n' ? 1 : 2;
      byP[p].sort((a, b) => candor >= 9 ? rank(b) - rank(a) : rank(a) - rank(b));
    }
    out[A.id] = {score:Math.round(score), byP, count:rs.length};
  }
  const tags = hits.filter(r => r.tag).sort((a, b) => b.s - a.s);
  const seen = new Set(), top = [];
  for (const r of tags) { if (!seen.has(r.a) && top.length < 3) { top.push(r.tag); seen.add(r.a); } }
  return {areas:out, hits, tags:top};
}

/* ---------- screens ---------- */
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== 's-' + id;
  const order = ['start', 'edit', 'result'], cur = id === 'busy' ? (S.report ? 'result' : 'edit') : id;
  const ci = order.indexOf(cur);
  for (const li of document.querySelectorAll('#steps li')) { const i = order.indexOf(li.dataset.s); li.className = i === ci ? 'on' : i < ci ? 'done' : ''; }
  window.scrollTo(0, 0);
  document.body.classList.toggle('lock', id === 'edit');
  if (id !== 'edit') closeSheet();
  if (id === 'edit') requestAnimationFrame(fitCanvas);
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2600); }

/* hero drawing: engineering-style palm drawing with dimension marks */
function schematic(uvLines, opts = {}) {
  const r = opts.r || 1.1, mirror = opts.mirror ?? true, Wp = 200, ox = 80, oy = 150, H = Wp * r;
  const X = u => ox + (mirror ? 1 - u : u) * Wp, Yv = v => oy + v * H;
  const fing = [[0.02, 0.24, 0.8], [0.26, 0.5, 0.92], [0.52, 0.75, 0.85], [0.77, 0.98, 0.64]];
  let s = `<svg viewBox="0 0 360 ${Math.round(oy + H + 60)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(opts.label || '손금 도면')}">`;
  s += `<g fill="none" stroke="currentColor" stroke-width="1.4" opacity=".85">`;
  for (const [a, b, l] of fing) { const x1 = X(a), x2 = X(b), lx = Math.min(x1, x2), wd = Math.abs(x2 - x1), top = oy - l * 125; s += `<path d="M${lx} ${oy + 4} V${top + wd / 2} a${wd / 2} ${wd / 2} 0 0 1 ${wd} 0 V${oy + 4}"/>`; }
  s += `<path d="M${X(0)} ${oy} V${Yv(0.97)} Q${X(0)} ${Yv(1.04)} ${X(0.18)} ${Yv(1.05)} H${X(0.85)} Q${X(1)} ${Yv(1.03)} ${X(1)} ${Yv(0.85)} V${oy}"/>`;
  const tx = X(0), dir = mirror ? 1 : -1;
  s += `<path d="M${tx} ${Yv(0.3)} q${dir * 46} ${-40} ${dir * 70} ${-26} q${dir * 16} ${12} ${dir * 4} ${44} q${-dir * 24} ${60} ${-dir * 40} ${H * 0.45}"/>`;
  s += `</g><g stroke="currentColor" stroke-width=".6" opacity=".3">`;
  for (const q of [0.25, 0.5, 0.75]) s += `<line x1="${X(q)}" y1="${oy}" x2="${X(q)}" y2="${Yv(1)}" stroke-dasharray="3 3"/><line x1="${ox}" y1="${Yv(q)}" x2="${ox + Wp}" y2="${Yv(q)}" stroke-dasharray="3 3"/>`;
  s += `</g>`;
  for (const t of ORDER) if (uvLines[t]) {
    const p = spline(uvLines[t], 10).map(q => `${X(q[0]).toFixed(1)},${Yv(q[1]).toFixed(1)}`).join(' ');
    s += `<polyline points="${p}" fill="none" stroke="${LT[t].color}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (opts.dims) {
    s += `<g font-size="11" fill="currentColor" font-family="inherit"><line x1="${ox}" y1="${oy + H + 26}" x2="${ox + Wp}" y2="${oy + H + 26}" stroke="currentColor" stroke-width=".8"/><line x1="${ox}" y1="${oy + H + 20}" x2="${ox}" y2="${oy + H + 32}" stroke="currentColor"/><line x1="${ox + Wp}" y1="${oy + H + 20}" x2="${ox + Wp}" y2="${oy + H + 32}" stroke="currentColor"/><text x="${ox + Wp / 2}" y="${oy + H + 45}" text-anchor="middle">손바닥 폭 W = 1.00</text>`;
    s += `<line x1="${ox + Wp + 22}" y1="${oy}" x2="${ox + Wp + 22}" y2="${Yv(1)}" stroke="currentColor" stroke-width=".8"/><text transform="translate(${ox + Wp + 36} ${Yv(0.5)}) rotate(90)" text-anchor="middle">길이 ${r.toFixed(2)}W</text>`;
    if (opts.dims.length) for (const d of opts.dims) s += `<text x="${d[0]}" y="${d[1]}" fill="${d[3] || 'currentColor'}" font-weight="500">${esc(d[2])}</text>`;
    s += `</g>`;
  }
  return s + `</svg>`;
}
function drawHero() {
  const L = {heart:TPL.heart, head:TPL.head, life:TPL.life, fate:TPL.fate};
  $('#hero-fig').innerHTML = schematic(L, {r:1.08, mirror:true, dims:[[14, 186, '감정선 0.86W', LT.heart.color], [84, 296, '두뇌선 19°', LT.head.color], [228, 356, '생명선 0.38W', LT.life.color]], label:'손바닥 도면 위에 측정한 4개의 선과 치수'});
}

/* ---------- photo input ---------- */
async function loadFile(file) {
  $('#start-err').hidden = true;
  try {
    const url = URL.createObjectURL(file);
    const img = new Image(); img.decoding = 'async'; img.src = url; await img.decode();
    const maxD = 1600, sc = Math.min(1, maxD / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    await startDetect(c);
  } catch (e) {
    show('start'); const er = $('#start-err'); er.textContent = '사진을 열지 못했어요. JPG나 PNG 사진으로 다시 시도해 주세요.'; er.hidden = false;
  }
}
function makeSample() {
  const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 1200); bg.addColorStop(0, '#c9ced2'); bg.addColorStop(1, '#8f979c'); g.fillStyle = bg; g.fillRect(0, 0, 900, 1200);
  const sk = g.createRadialGradient(440, 760, 60, 440, 760, 560); sk.addColorStop(0, '#f2c9a9'); sk.addColorStop(0.7, '#e3a988'); sk.addColorStop(1, '#c98a6c');
  g.fillStyle = sk;
  const rr = (x, y, w, h, r, a = 0) => { g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(a); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, r); g.fill(); g.restore(); };
  rr(238, 330, 82, 300, 41, -0.08); rr(338, 228, 92, 380, 46, -0.03); rr(446, 190, 96, 420, 48, 0.01); rr(552, 246, 92, 370, 46, 0.06);
  g.beginPath(); g.roundRect(228, 520, 424, 500, [70, 70, 150, 120]); g.fill();
  rr(300, 960, 300, 260, 40);
  g.save(); g.translate(700, 640); g.rotate(0.62); g.beginPath(); g.ellipse(0, 0, 58, 170, 0, 0, Math.PI * 2); g.fill(); g.restore();
  g.beginPath(); g.ellipse(585, 800, 100, 175, -0.15, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'source-atop';
  const sh = g.createLinearGradient(228, 0, 760, 0); sh.addColorStop(0, 'rgba(90,40,20,.18)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(90,40,20,.12)'); g.fillStyle = sh; g.fillRect(0, 0, 900, 1200);
  const crease = (w, a, f) => { g.lineWidth = w; g.strokeStyle = `rgba(110,50,35,${a})`; g.lineCap = 'round'; g.filter = 'blur(1.4px)'; g.beginPath(); f(); g.stroke(); g.filter = 'none'; };
  for (let i = 0; i < 60; i++) { const x = 260 + Math.random() * 360, y = 560 + Math.random() * 420, a = Math.random() * Math.PI; crease(1.6, 0.13, () => { g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * 20 + 8, y + Math.sin(a) * 20, x + Math.cos(a) * 42, y + Math.sin(a) * 42); }); }
  crease(6, 0.6, () => { g.moveTo(232, 650); g.bezierCurveTo(330, 615, 450, 610, 545, 548); });
  crease(5.5, 0.58, () => { g.moveTo(646, 668); g.bezierCurveTo(540, 690, 420, 735, 330, 800); });
  crease(6, 0.6, () => { g.moveTo(643, 676); g.bezierCurveTo(520, 735, 505, 900, 560, 1010); });
  crease(3.8, 0.36, () => { g.moveTo(452, 1000); g.bezierCurveTo(448, 860, 452, 720, 468, 600); });
  for (const [x, y] of [[279, 470], [384, 400], [493, 380], [598, 420], [279, 395], [384, 315], [493, 290], [598, 330]]) crease(2.5, 0.3, () => { g.moveTo(x - 28, y); g.lineTo(x + 28, y + 2); });
  g.globalCompositeOperation = 'source-over';
  const im = g.getImageData(0, 0, 900, 1200), dd = im.data;
  for (let i = 0; i < dd.length; i += 4) { const n = (Math.random() - 0.5) * 12; dd[i] += n; dd[i + 1] += n; dd[i + 2] += n; }
  g.putImageData(im, 0, 0);
  return c;
}

async function runBusy(title, steps, fn) {
  $('#busy-title').textContent = title;
  const ol = $('#proc'); ol.innerHTML = steps.map(p => `<li><span>${esc(p)}</span><small></small></li>`).join('');
  show('busy');
  const li = [...ol.children]; li[0].className = 'run';
  const t0 = performance.now();
  const onStep = async i => { if (!li[i]) return; li[i].className = 'ok'; li[i].querySelector('small').textContent = `${Math.round(performance.now() - t0)}ms`; if (li[i + 1]) li[i + 1].className = 'run'; await sleep(120); };
  try { return await fn(onStep); } catch (e) { console.error(e); return null; }
}
function startErr(msg) { show('start'); const er = $('#start-err'); er.textContent = msg; er.hidden = false; }
// step 1: guess where the palm is, then let the person adjust it
async function startDetect(photo) {
  S.photo = photo; S.report = null; S.sel = null; S.undo = []; S.lines = {};
  const res = await runBusy('손바닥을 찾는 중', ['색 공간 변환', '손 영역 분리', '손바닥 위치 추정'], st => detect(photo, S.hand, st, {frameOnly:true}));
  if (!res) return startErr('사진을 분석하지 못했어요. 다른 사진으로 시도해 주세요.');
  S.frame = res.frame; S.geo = res.geo; S.autoGeo = res.geo; S.method = res.method; S.conf = res.conf; S.shape = null;
  enterFrameMode();
}
function enterFrameMode() {
  S.mode = 'frame'; S.sel = null; S.selPt = -1; S.frameUndo = JSON.stringify(S.frame);
  show('edit'); renderPanel();
}
// step 2: trace the lines inside the adjusted palm frame
async function runTrace() {
  const res = await runBusy('손금을 찾는 중', ['색 공간 변환', '손 영역 분리', '주름 강조 필터', '선 추적'], st => detect(S.photo, S.hand, st, {frameIn:S.frame, fingerRatio:S.autoGeo ? S.autoGeo.fingerRatio : 0.8}));
  if (!res) return startErr('사진을 분석하지 못했어요. 다른 사진으로 시도해 주세요.');
  S.lines = res.lines; S.geo = res.geo; S.method = res.method; S.undo = [];
  S.mode = 'edit'; S.sel = 'heart'; S.selPt = -1;
  show('edit'); renderPanel();
}
const framePts = f => [f.O, [f.O[0] + f.U[0], f.O[1] + f.U[1]], [f.O[0] + f.U[0] / 2 + f.V[0], f.O[1] + f.U[1] / 2 + f.V[1]]];
function setFramePts(A, B, C) { const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; S.frame = {O:A, U:[B[0] - A[0], B[1] - A[1]], V:[C[0] - mid[0], C[1] - mid[1]]}; }

/* ---------- editor ---------- */
const cv = $('#cv'), ctx = cv.getContext('2d');
let view = {s:1, w:0, h:0, dpr:1, z:1, tx:0, ty:0};
function fitCanvas() {
  if (!S.photo || $('#s-edit').hidden) return;
  const wrap = $('#stage'), maxH = Math.max(320, window.innerHeight * 0.72);
  const box = wrap.parentElement, mob = isMobile();
  let w = box.clientWidth; const ar = S.photo.height / S.photo.width, availH = mob ? box.clientHeight : maxH;
  if (w * ar > availH) w = availH / ar;
  // on mobile the canvas fills the whole stage, so a zoomed photo uses the full screen
  const bw = mob ? box.clientWidth : w, bh = mob ? box.clientHeight : w * ar;
  wrap.style.width = bw + 'px'; wrap.style.margin = mob ? '0' : '0 auto';
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr); cv.style.height = bh + 'px';
  view = {s:w, iw:w, ih:w * ar, w:bw, h:bh, dpr, z:1, z0:1, tx:0, ty:0};
  // start filled to the stage (no empty bars), centred on the palm; pinch out to see the whole photo
  if (mob) { view.z0 = Math.max(bw / w, bh / (w * ar)); zoomHome(); } else clampPan();
  updZoomBtn();
  draw();
}
const toScr = p => [p[0] * view.s * view.z + view.tx, p[1] * view.s * view.z + view.ty];
const toNorm = p => [(p[0] - view.tx) / (view.s * view.z), (p[1] - view.ty) / (view.s * view.z)];
// centre the photo on an axis where it is smaller than the stage, otherwise keep its edges outside the stage
function clampPan() {
  const sw = view.iw * view.z, sh = view.ih * view.z;
  view.tx = sw <= view.w ? (view.w - sw) / 2 : clamp(view.tx, view.w - sw, 0);
  view.ty = sh <= view.h ? (view.h - sh) / 2 : clamp(view.ty, view.h - sh, 0);
}
function zoomHome() {
  view.z = view.z0; let c = [0.5, view.ih / view.iw / 2];
  if (S.frame && isMobile()) {
    // fixed view, no zoom gestures: in line editing the palm fills the screen as large as it fits;
    // while aligning the frame, leave room for the fingers and wrist around it
    const m = S.mode === 'frame' ? [-0.3, -0.55, 1.3, 1.2] : [-0.06, -0.1, 1.06, 1.06];
    const q = [[m[0], m[1]], [m[2], m[1]], [m[2], m[3]], [m[0], m[3]]].map(u => fromUV(S.frame, u));
    const xs = q.map(p => p[0]), ys = q.map(p => p[1]), fw = (Math.max(...xs) - Math.min(...xs)) * view.s, fh = (Math.max(...ys) - Math.min(...ys)) * view.s;
    view.z = clamp(Math.min(view.w / fw, view.h / fh), 1, 8);
    c = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
  }
  view.tx = view.w / 2 - c[0] * view.s * view.z; view.ty = view.h / 2 - c[1] * view.s * view.z; clampPan();
}
const zMax = () => Math.max(5, view.z0 * 4);
const canPan = () => false; // zoom/pan gestures are off: the view is fitted to the palm instead
function setZoom(z, cx, cy) {
  z = clamp(z, 1, zMax()); const k = z / view.z;
  view.tx = cx - (cx - view.tx) * k; view.ty = cy - (cy - view.ty) * k; view.z = z; clampPan();
  updZoomBtn();
}
function panBy(dx, dy) { view.tx += dx; view.ty += dy; clampPan(); }
const clampN = n => [clamp(n[0], 0, 1), clamp(n[1], 0, view.ih / view.iw)];
function updZoomBtn() { const b = $('#b-zoom'); if (b) { b.hidden = true; b.textContent = `${(view.z / view.z0).toFixed(1)}×`; } }
function drawFrameMode(g, hl) {
  const f = S.frame, P = q => toScr(fromUV(f, q)), c = [P([0, 0]), P([1, 0]), P([1, 1]), P([0, 1])];
  g.save();
  g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.rect(0, 0, view.w, view.h); g.moveTo(...c[0]); for (const q of [c[3], c[2], c[1]]) g.lineTo(...q); g.closePath(); g.fill('evenodd');
  g.strokeStyle = '#ffe600'; g.lineWidth = 2; g.beginPath(); g.moveTo(...c[0]); for (const q of c.slice(1)) g.lineTo(...q); g.closePath(); g.stroke();
  g.setLineDash([5, 5]); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.7)';
  for (const t of ['heart', 'head', 'life']) { const pts = spline(TPL[t].map(P), 10); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
  g.setLineDash([]);
  const fs = Math.max(12, Math.round(view.w / 30)); g.font = `700 ${fs}px "IBM Plex Sans KR",sans-serif`;
  const tag = (txt, x, y) => { const tw = g.measureText(txt).width, lx = clamp(x - tw / 2, 4, view.w - tw - 8), ly = clamp(y, fs + 6, view.h - 6); g.fillStyle = 'rgba(17,17,17,.82)'; g.beginPath(); g.roundRect(lx - 6, ly - fs - 3, tw + 12, fs + 10, 6); g.fill(); g.fillStyle = '#fff'; g.fillText(txt, lx, ly); };
  if (hl !== 'nohandles') {
    const pts = framePts(f).map(toScr), names = ['검지 뿌리', '새끼 뿌리', '손목 주름'];
    pts.forEach((q, i) => { g.beginPath(); g.arc(q[0], q[1], 13, 0, Math.PI * 2); g.fillStyle = '#ffe600'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#111'; g.stroke(); });
    pts.forEach((q, i) => tag(names[i], q[0], i < 2 ? q[1] - 22 : q[1] + 36));
  }
  g.restore();
}
function drawScene(g, hl) {
  g.drawImage(S.photo, view.tx, view.ty, view.iw * view.z, view.ih * view.z);
  if (S.mode === 'frame') { drawFrameMode(g, hl); return; }
  if (S.peek && hl !== 'snapshot') return;
  if (S.grid && S.frame) {
    const f = S.frame, P = q => toScr(fromUV(f, q));
    g.save(); g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.55)'; g.setLineDash([4, 4]);
    for (const q of [0, 0.25, 0.5, 0.75, 1]) {
      let a = P([q, 0]), b = P([q, 1]); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
      a = P([0, q]); b = P([1, q]); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    }
    g.setLineDash([]); g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '500 11px "IBM Plex Sans KR",sans-serif';
    const a = P([0, -0.04]), b = P([1, -0.04]); g.textAlign = 'center'; g.fillText('W = 1.00', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    g.restore();
  }
  if (S.sel && TPL[S.sel] && S.frame && S.mode === 'edit') {
    const f = S.frame, P = q => toScr(fromUV(f, q)), band = spline(TPL[S.sel].map(P), 12);
    const pw = dist(P([0, 0]), P([1, 0]));
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = LT[S.sel].color; g.globalAlpha = 0.14; g.lineWidth = Math.max(14, pw * 0.11);
    g.beginPath(); band.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke();
    g.globalAlpha = 0.6; g.lineWidth = 1.2; g.strokeStyle = '#fff'; g.setLineDash([5, 7]);
    g.beginPath(); band.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); g.setLineDash([]);
    const mid = band[Math.floor(band.length / 2)], fs = Math.max(11, Math.round(view.w / 38)); g.font = `600 ${fs}px "IBM Plex Sans KR",sans-serif`;
    const txt = '보통 위치', tw = g.measureText(txt).width, lx = clamp(mid[0] - tw / 2, 4, view.w - tw - 8), ly = clamp(mid[1] + pw * 0.06 + fs + 4, fs + 4, view.h - 6);
    g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,.88)'; g.beginPath(); g.roundRect(lx - 5, ly - fs - 2, tw + 10, fs + 7, 5); g.fill(); g.fillStyle = '#111'; g.fillText(txt, lx, ly);
    g.restore();
  }
  for (const t of ORDER) {
    const L = S.lines[t]; if (!L) continue;
    const pts = spline(L.pts.map(toScr), 12), sel = S.sel === t;
    g.lineCap = 'round'; g.lineJoin = 'round';
    // thin, see-through lines so the real crease underneath stays visible (the report snapshot keeps them bolder)
    const snap = hl === 'snapshot';
    if (sel || snap) { g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = snap ? 6 : 4; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
    g.strokeStyle = LT[t].color; g.lineWidth = snap ? 3.5 : sel ? 2.2 : 1.8; g.globalAlpha = snap ? 1 : sel ? 0.85 : 0.5; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); g.globalAlpha = 1;
    if (sel && hl !== 'nohandles' && !snap) L.pts.forEach((p, i) => { const q = toScr(p); g.beginPath(); g.arc(q[0], q[1], i === S.selPt ? 11 : 9, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.18)'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = LT[t].color; g.beginPath(); g.arc(q[0], q[1], i === S.selPt ? 13 : 11, 0, Math.PI * 2); g.stroke(); });
    const e = toScr(L.pts[L.pts.length - 1]);
    const fs = Math.max(12, Math.round(view.w / 34)); g.font = `700 ${fs}px "IBM Plex Sans KR",sans-serif`; const tw = g.measureText(LT[t].name).width;
    const lx = clamp(e[0] + 8, 2, view.w - tw - 12), ly = clamp(e[1] - 10, 14, view.h - 6);
    g.fillStyle = 'rgba(17,17,17,.78)'; g.beginPath(); g.roundRect(lx - 4, ly - fs - 1, tw + 8, fs + 6, 4); g.fill(); g.fillStyle = '#fff'; g.fillText(LT[t].name, lx, ly);
  }
  if (stroke && stroke.length > 1) { g.strokeStyle = S.drawType ? LT[S.drawType].color : '#fff'; g.lineWidth = 4; g.beginPath(); stroke.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
}
function draw(loupeAt) {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0); ctx.clearRect(0, 0, view.w, view.h);
  drawScene(ctx);
  if (loupeAt) {
    const R = 52, z = 2, cx = clamp(loupeAt[0], R + 4, view.w - R - 4), cy = loupeAt[1] - 96 < R + 4 ? loupeAt[1] + 96 : loupeAt[1] - 96;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    ctx.translate(cx - loupeAt[0] * z, cy - loupeAt[1] * z); ctx.scale(z, z); drawScene(ctx, 'nohandles'); ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 6, cy); ctx.lineTo(cx + 6, cy); ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy + 6); ctx.lineWidth = 1.5; ctx.stroke();
  }
}
const snap = () => JSON.stringify(S.lines);
function pushUndo() { S.undo.push(snap()); if (S.undo.length > 40) S.undo.shift(); $('#b-undo').disabled = false; }
let drag = null, stroke = null, pinch = null, pan = null;
const ptrs = new Map();
function evPt(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function startPinch() {
  const [a, b] = [...ptrs.values()];
  if (drag && drag.t && S.undo.length) { S.lines = JSON.parse(S.undo.pop()); $('#b-undo').disabled = !S.undo.length; }
  drag = null; stroke = null; pan = null;
  pinch = {d0:dist(a, b) || 1, z0:view.z, m0:[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], tx0:view.tx, ty0:view.ty};
  draw();
}
cv.addEventListener('pointerdown', e => {
  if (!S.photo) return; $('#hint').classList.add('off'); const p = evPt(e); cv.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, p);
  if (ptrs.size > 1) return; // ignore a second finger so it never disturbs a drag
  if (S.mode === 'draw') { stroke = [p]; draw(); return; }
  if (S.mode === 'frame') {
    const fp = framePts(S.frame).map(toScr); let hit = -1, bd = 34;
    fp.forEach((q, i) => { const d = dist(q, p); if (d < bd) { bd = d; hit = i; } });
    if (hit < 0) { const q = toUV(S.frame, toNorm(p)); if (q[0] > 0 && q[0] < 1 && q[1] > 0 && q[1] < 1) hit = 3; }
    if (hit === 3 && canPan()) hit = -1;
    if (hit >= 0) { drag = {frame:hit, start:p, pts:framePts(S.frame)}; draw(hit < 3 ? p : null); }
    else if (canPan()) pan = {last:p, moved:false};
    return;
  }
  const order = S.sel ? [S.sel, ...ORDER.filter(t => t !== S.sel)] : ORDER;
  for (const t of order) { const L = S.lines[t]; if (!L) continue; for (let i = 0; i < L.pts.length; i++) if (dist(toScr(L.pts[i]), p) < 22) { S.sel = t; S.selPt = i; pushUndo(); drag = {t, i}; renderPanel(); draw(p); return; } }
  let best = null, bd = 16;
  for (const t of ORDER) { const L = S.lines[t]; if (!L) continue; const d = distToPoly(p, spline(L.pts.map(toScr), 10)); if (d < bd) { bd = d; best = t; } }
  if (best) { S.sel = best; S.selPt = -1; renderPanel(); draw(); return; }
  pan = {last:p, moved:false, start:p};
});
cv.addEventListener('pointermove', e => {
  const p = evPt(e);
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
  if (pinch) {
    if (ptrs.size < 2) return;
    const [a, b] = [...ptrs.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const z = clamp(pinch.z0 * dist(a, b) / pinch.d0, 1, zMax()), px = (pinch.m0[0] - pinch.tx0) / pinch.z0, py = (pinch.m0[1] - pinch.ty0) / pinch.z0;
    view.z = z; view.tx = m[0] - px * z; view.ty = m[1] - py * z; clampPan();
    updZoomBtn(); draw(); return;
  }
  if (pan) { if (dist(p, pan.start || pan.last) > 6) pan.moved = true; if (canPan()) { panBy(p[0] - pan.last[0], p[1] - pan.last[1]); draw(); } pan.last = p; return; }
  if (stroke) { stroke.push(p); draw(); return; }
  if (!drag) return;
  if (drag.frame != null) {
    const n = clampN(toNorm(p)), pts = drag.pts.map(q => q.slice());
    if (drag.frame < 3) pts[drag.frame] = n; else { const d0 = toNorm(drag.start), dx = n[0] - d0[0], dy = n[1] - d0[1]; for (const q of pts) { q[0] += dx; q[1] += dy; } }
    setFramePts(...pts); draw(drag.frame < 3 ? p : null); return;
  }
  const L = S.lines[drag.t]; L.pts[drag.i] = clampN(toNorm(p)); L.edited = true;
  draw(p); renderInsp(); renderSelbar();
});
const endPtr = e => {
  ptrs.delete(e.pointerId);
  if (pinch) { if (ptrs.size < 2) { pinch = null; const rest = [...ptrs.values()][0]; if (rest) pan = {last:rest, moved:true}; } return; }
  if (pan) { const tapEmpty = !pan.moved && S.mode === 'edit'; pan = null; if (tapEmpty) { S.sel = null; S.selPt = -1; renderPanel(); draw(); } return; }
  if (stroke) {
    const st = stroke; stroke = null;
    if (st.length > 4 && arcLen(st) > 30 && S.drawType) {
      pushUndo(); const t = S.drawType, old = S.lines[t];
      S.lines[t] = {pts:resample(st, 5).map(toNorm), clarity:old ? old.clarity : 'mid', clarityAuto:null, breaks:old ? old.breaks : 0, breaksAuto:null, fork:old ? old.fork : false, edited:true, drawn:true};
      S.sel = t; S.selPt = -1;
    }
    S.mode = 'edit'; S.drawType = null; $('#draw-banner').hidden = true; renderPanel(); draw(); return;
  }
  if (drag) { const fr = drag.frame != null; drag = null; draw(); if (!fr) renderPanel(); }
};
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
$('#stage').addEventListener('gesturestart', e => e.preventDefault());
$('#b-zoom').onclick = () => { zoomHome(); updZoomBtn(); draw(); };

function lineMetrics(t) {
  if (!S.lines[t] || !S.frame) return null;
  const uv = linesToUV(S.lines, S.frame), meta = {};
  for (const k in S.lines) meta[k] = S.lines[k];
  return features(uv, meta, S.geo, S.shape).V[t];
}
function renderPanel() {
  const ch = $('#chips'), fm = S.mode === 'frame';
  $('#s-edit').classList.toggle('frame-mode', fm);
  $('#edit-title').textContent = fm ? '손바닥 위치를 맞춰 주세요' : '선이 맞는지 확인해 주세요';
  $('#b-analyze').textContent = fm ? '이 위치로 손금 찾기' : '분석 시작';
  $('#hint').textContent = fm ? '노란 점을 끌어 손바닥에 맞추세요' : '점을 끌어 선을 맞추세요 · 눈 버튼을 누르면 원래 손금';
  $('#hint').classList.remove('off');
  if (fm) {
    ch.innerHTML = '';
    const txt = `<span class="mini" aria-hidden="true">${frameDiagram()}</span><span class="sum"><b>점 3개를 그림처럼 놓아 주세요</b>손가락이 아니라 손바닥이 시작되는 선에 맞춰요.</span><button type="button" class="btn" data-swap="1">좌우</button>`;
    $('#selbar').innerHTML = txt;
    $('#insp').innerHTML = `<h3>손바닥 위치 맞추기</h3><div class="mini big" aria-hidden="true">${frameDiagram()}</div><p class="frame-help">위 두 점은 <b>검지 뿌리와 새끼손가락 뿌리</b>, 즉 손가락이 끝나고 손바닥이 시작되는 주름의 양 끝에 놓아 주세요. 손가락 위로 올리면 선이 한 칸씩 밀려요. 아래 점은 <b>손목 주름 가운데</b>예요. 점선은 이 위치에서 예상되는 감정선·두뇌선·생명선 자리예요. 엄지가 반대쪽이면 좌우를 바꿔 주세요.</p><div class="acts"><button type="button" class="btn sm" data-swap="1">좌우 바꾸기</button></div>`;
    $('#add-wrap').innerHTML = ''; $('#edit-sub').textContent = '';
    return;
  }
  const missing = ORDER.filter(t => !S.lines[t]);
  const auto0 = features(linesToUV(S.lines, S.frame), S.lines, S.geo, null).autoShape;
  ch.innerHTML = ORDER.filter(t => S.lines[t]).map(t => `<button type="button" class="chip" role="option" aria-selected="${S.sel === t}" data-t="${t}"><i style="background:${LT[t].color}"></i><b>${LT[t].name}</b><small>${S.lines[t].edited ? '수정됨' : '자동'}</small></button>`).join('') +
    missing.map(t => `<button type="button" class="chip add-chip" data-add="${t}"><i style="border:2px solid ${LT[t].color}"></i><b>+ ${LT[t].name}</b><small>직접 그리기</small></button>`).join('') +
    `<button type="button" class="chip add-chip mob-only" data-shape="1"><i style="background:var(--ink)"></i><b>손 모양 ${SHAPES[S.shape || auto0].name}</b><small></small></button>`;
  $('#add-wrap').innerHTML = `<div class="shape-sel"><label class="lbl" for="shape">손 모양 (손바닥 길이 ${S.geo.palmRatio.toFixed(2)}W · 손가락 비율 ${S.geo.fingerRatio.toFixed(2)})</label><select id="shape">${Object.entries(SHAPES).map(([k, v]) => `<option value="${k}">${v.name}: ${v.desc}</option>`).join('')}</select></div>`;
  const auto = features(linesToUV(S.lines, S.frame), S.lines, S.geo, null).autoShape;
  S.shapeAuto = auto; $('#shape').value = S.shape || auto;
  $('#edit-sub').textContent = S.mode === 'draw' ? '' : `측정 방식: ${S.method}. 점을 끌어 위치를 고치고, 선을 눌러 선택하세요.`;
  renderInsp(); renderSelbar();
}
function renderSelbar() {
  const t = S.sel, el = $('#selbar');
  if (S.mode === 'draw') { el.innerHTML = `<span class="sum"><b>${LT[S.drawType].name} 그리는 중</b>사진 위에 손가락으로 그어 주세요</span>`; return; }
  if (!t || !S.lines[t]) { el.innerHTML = '<span class="sum"><b>선을 골라 주세요</b>위 목록이나 사진 위의 선을 누르세요</span>'; return; }
  const L = S.lines[t], m = lineMetrics(t);
  el.innerHTML = `<span class="sum"><b style="color:${LT[t].color}">${LT[t].name} <small>길이 ${m.len.toFixed(2)}W · ${CLAR[L.clarity]}</small></b>${WHERE[t][0]}</span><button type="button" class="btn" data-redraw="${t}">다시 그리기</button><button type="button" class="btn" data-sheet="line">설정</button>`;
}
function renderInsp() {
  const t = S.sel, box = $('#insp');
  if (!t || !S.lines[t]) { box.innerHTML = '<p class="na">사진 위의 선이나 위 목록에서 선을 고르면 측정값과 설정이 나와요.</p>'; return; }
  const L = S.lines[t], m = lineMetrics(t);
  box.innerHTML = `<h3><i style="background:${LT[t].color}"></i>${LT[t].name}</h3>
  <p class="where"><b>보통 위치</b>${WHERE[t][1]} 사진 위의 옅은 띠가 이 선이 보통 지나가는 자리예요.</p>
  <div class="kv"><div><small>길이</small><b>${m.len.toFixed(2)}W</b></div><div><small>${t === 'life' ? '반경' : t === 'head' ? '기울기' : '곡률'}</small><b>${t === 'life' ? m.maxU.toFixed(2) + 'W' : t === 'head' ? m.angle.toFixed(0) + '°' : m.curv.toFixed(2)}</b></div><div><small>자동 선명도</small><b>${L.strength != null ? L.strength.toFixed(2) : '–'}</b></div></div>
  <div class="row"><span class="lbl">선명도</span><div class="seg sm" role="radiogroup" aria-label="선명도">${Object.entries(CLAR).map(([k, v]) => `<button type="button" role="radio" data-clar="${k}" aria-checked="${L.clarity === k}">${v}</button>`).join('')}</div></div>
  <div class="row"><span class="lbl">끊긴 곳</span><span class="stepper"><button type="button" data-brk="-1" aria-label="끊김 줄이기">−</button><output>${L.breaks}</output><button type="button" data-brk="1" aria-label="끊김 늘리기">+</button></span></div>
  <div class="row"><span class="lbl">끝이 갈라짐</span><div class="seg sm" role="radiogroup" aria-label="끝 갈래"><button type="button" role="radio" data-fork="0" aria-checked="${!L.fork}">아니요</button><button type="button" role="radio" data-fork="1" aria-checked="${L.fork}">예</button></div></div>
  <div class="acts"><button type="button" class="btn sm" data-redraw="${t}">다시 그리기</button><button type="button" class="btn sm" data-addpt="1">점 추가</button>${S.selPt >= 0 && L.pts.length > 3 ? '<button type="button" class="btn sm" data-delpt="1">점 삭제</button>' : ''}<button type="button" class="btn sm danger" data-del="${t}">선 삭제</button></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset, L = S.sel && S.lines[S.sel];
  if (d.swap) { const [A, B, C] = framePts(S.frame); setFramePts(B, A, C); draw(); return; }
  if (d.sheet) { openSheet('line'); return; }
  if (d.shape) { openSheet('shape'); return; }
  if (d.t) { S.sel = d.t; S.selPt = -1; renderPanel(); draw(); }
  else if (d.clar && L) { pushUndo(); L.clarity = d.clar; renderInsp(); renderSelbar(); }
  else if (d.brk && L) { pushUndo(); L.breaks = clamp(L.breaks + +d.brk, 0, 3); renderInsp(); renderSelbar(); }
  else if (d.fork && L) { pushUndo(); L.fork = d.fork === '1'; renderInsp(); renderSelbar(); }
  else if (d.del) { pushUndo(); delete S.lines[d.del]; S.sel = null; closeSheet(); renderPanel(); draw(); }
  else if (d.redraw || d.add) { closeSheet(); S.mode = 'draw'; S.drawType = d.redraw || d.add; $('#draw-msg').textContent = `${LT[S.drawType].name}을 손가락으로 따라 그어 주세요`; $('#draw-banner').hidden = false; renderPanel(); }
  else if (d.addpt && L) { pushUndo(); let bi = 1, bl = 0; for (let i = 1; i < L.pts.length; i++) { const dd = dist(L.pts[i - 1], L.pts[i]); if (dd > bl) { bl = dd; bi = i; } } const sp = spline([L.pts[bi - 1], L.pts[bi]], 2); L.pts.splice(bi, 0, sp[1]); S.selPt = bi; L.edited = true; renderInsp(); draw(); }
  else if (d.delpt && L && S.selPt >= 0) { pushUndo(); L.pts.splice(S.selPt, 1); S.selPt = -1; L.edited = true; renderInsp(); draw(); }
});
document.addEventListener('change', e => { if (e.target.id === 'shape') { S.shape = e.target.value === S.shapeAuto ? null : e.target.value; const v = e.target.value; renderPanel(); $('#shape').value = v; } });
function openSheet(mode) { const sh = $('#sheet'); sh.dataset.mode = mode; $('#sheet-t').textContent = mode === 'shape' ? '손 모양' : (S.sel ? LT[S.sel].name + ' 설정' : '세부 설정'); sh.classList.add('open'); }
function closeSheet() { $('#sheet').classList.remove('open'); renderSelbar && S.photo && S.frame && renderSelbar(); }
$('#b-sheet-close').onclick = closeSheet; $('#sheet-bg').onclick = closeSheet;
$('#b-draw-cancel').onclick = () => { S.mode = 'edit'; S.drawType = null; stroke = null; $('#draw-banner').hidden = true; renderPanel(); draw(); };
$('#b-undo').onclick = () => { if (!S.undo.length) return; S.lines = JSON.parse(S.undo.pop()); if (S.sel && !S.lines[S.sel]) S.sel = null; $('#b-undo').disabled = !S.undo.length; renderPanel(); draw(); };
$('#b-redetect').onclick = () => { closeSheet(); enterFrameMode(); };
$('#b-rotate').onclick = () => { const p = S.photo, c = document.createElement('canvas'); c.width = p.height; c.height = p.width; const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(p, 0, 0); startDetect(c); };
// press and hold to see the bare photo
{ const pk = $('#b-peek'), on = v => e => { if (e.cancelable) e.preventDefault(); S.peek = v; pk.setAttribute('aria-pressed', v); draw(); };
  pk.addEventListener('pointerdown', on(true)); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) pk.addEventListener(ev, on(false));
  pk.addEventListener('contextmenu', e => e.preventDefault()); }
$('#b-grid').onclick = e => { S.grid = !S.grid; e.currentTarget.setAttribute('aria-pressed', S.grid); draw(); };
$('#b-back').onclick = () => { show('start'); };
window.addEventListener('resize', () => { clearTimeout(fitCanvas.h); fitCanvas.h = setTimeout(fitCanvas, 120); });

/* ---------- analysis & report ---------- */
function snapshotImage() {
  const full = Math.min(1200, S.photo.width), fh = S.photo.height * full / S.photo.width, c0 = document.createElement('canvas');
  c0.width = full; c0.height = Math.round(fh);
  const g0 = c0.getContext('2d'), keep = {...view}, ks = S.sel, kg = S.grid;
  view = {s:full, iw:full, ih:c0.height, w:full, h:c0.height, dpr:1, z:1, z0:1, tx:0, ty:0}; S.sel = null; S.grid = false;
  drawScene(g0, 'snapshot'); view = keep; S.sel = ks; S.grid = kg;
  // crop around the palm and the drawn lines
  const pts = [];
  for (const q of [[0, 0], [1, 0], [0, 1], [1, 1]]) pts.push(fromUV(S.frame, q));
  for (const t in S.lines) pts.push(...S.lines[t].pts);
  let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
  const mx = (x1 - x0) * 0.14, my = (y1 - y0) * 0.14;
  x0 = clamp((x0 - mx) * full, 0, full); x1 = clamp((x1 + mx) * full, 0, full); y0 = clamp((y0 - my) * full, 0, c0.height); y1 = clamp((y1 + my) * full, 0, c0.height);
  const cw = Math.max(50, x1 - x0), chh = Math.max(50, y1 - y0), out = Math.min(900, cw) / cw, c = document.createElement('canvas');
  c.width = Math.round(cw * out); c.height = Math.round(chh * out);
  c.getContext('2d').drawImage(c0, x0, y0, cw, chh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.86);
}
function buildData() {
  const uv = linesToUV(S.lines, S.frame), meta = {};
  for (const t in S.lines) meta[t] = {clarity:S.lines[t].clarity, breaks:S.lines[t].breaks, fork:S.lines[t].fork};
  const edited = Object.values(S.lines).filter(l => l.edited).length;
  return {v:1, h:S.hand, d:new Date().toISOString().slice(0, 10), g:{r:+S.geo.palmRatio.toFixed(3), f:+S.geo.fingerRatio.toFixed(3)}, s:S.shape, uv, meta, ed:edited, m:S.method};
}
$('#b-analyze').onclick = async () => {
  if (S.mode === 'frame') { runTrace(); return; }
  if (!S.lines.life && !S.lines.head && !S.lines.heart) { toast('주요 선이 하나 이상 있어야 분석할 수 있어요.'); return; }
  const data = buildData(); data.img = snapshotImage();
  $('#busy-title').textContent = '측정값을 분석하는 중';
  const steps = ['선 좌표를 손바닥 기준으로 정규화', '길이 · 곡률 · 기울기 계산', `해석 규칙 ${RULES.length}개와 대조`, '영역별 지수와 리포트 구성'];
  const ol = $('#proc'); ol.innerHTML = steps.map(p => `<li><span>${esc(p)}</span><small></small></li>`).join('');
  S.report = data; show('busy');
  const li = [...ol.children];
  for (let i = 0; i < li.length; i++) { li[i].className = 'run'; await sleep(380); li[i].className = 'ok'; }
  renderReport(data); show('result');
};

function reportNo(data) { const s = JSON.stringify(data.uv) + JSON.stringify(data.meta); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).toUpperCase().slice(0, 6).padStart(6, '0'); }
const RANGES = [
  {t:'life', k:'len', nm:'생명선 길이', z:[0.4, 0.7, 0.95, 1.3], zl:['짧음', '보통', '김'], f:v => v.len, u:'W'},
  {t:'life', k:'sweep', nm:'생명선 반경', z:[0.2, 0.33, 0.43, 0.6], zl:['좁음', '보통', '넓음'], f:v => v.maxU, u:'W'},
  {t:'head', k:'len', nm:'두뇌선 길이', z:[0.3, 0.6, 0.82, 1.1], zl:['짧음', '보통', '김'], f:v => v.len, u:'W'},
  {t:'head', k:'slope', nm:'두뇌선 기울기', z:[-5, 12, 25, 45], zl:['완만', '보통', '급경사'], f:v => v.angle, u:'°'},
  {t:'heart', k:'len', nm:'감정선 길이', z:[0.3, 0.55, 0.82, 1.1], zl:['짧음', '보통', '김'], f:v => v.len, u:'W'},
  {t:'heart', k:'curve', nm:'감정선 곡률', z:[0, 0.07, 0.25], zl:['직선형', '곡선형'], f:v => v.curv, u:''},
  {t:'heart', k:'end', nm:'감정선 끝 위치', z:[0, 0.2, 0.32, 0.55], zl:['검지', '사이', '중지'], f:v => v.end[0], u:'u'}
];
function rangeRow(R, V) {
  const v = V[R.t];
  if (!v) return `<div class="rg"><span class="nm"><i style="background:${LT[R.t].color}"></i>${R.nm}</span><span class="na">선 없음</span><span class="val">–</span></div>`;
  const x = R.f(v), z = R.z, lo = z[0], hi = z[z.length - 1], P = q => clamp((q - lo) / (hi - lo), 0, 1) * 100;
  const pv = (p => R.rev ? 100 - p : p)(P(x));
  let hit = 0; for (let i = 0; i < z.length - 1; i++) if (x >= z[i]) hit = i;
  let zones = z.slice(0, -1).map((a, i) => ({w:P(z[i + 1]) - P(a), l:R.zl[i], hit:i === hit, c:(P(a) + P(z[i + 1])) / 2}));
  if (R.rev) zones = zones.reverse().map(q => ({...q, c:100 - q.c}));
  const disp = R.u === '°' ? `${x.toFixed(0)}°` : R.u === 'u' ? x.toFixed(2) : `${x.toFixed(2)}${R.u}`;
  return `<div class="rg"><span class="nm"><i style="background:${LT[R.t].color}"></i>${R.nm}</span><div class="track" aria-hidden="true"><div class="zones">${zones.map(q => `<span style="width:${q.w}%" class="${q.hit ? 'hit' : ''}"></span>`).join('')}</div><span class="mk" style="left:${pv}%"></span>${zones.map(q => `<span class="zl" style="left:${q.c}%">${q.l}</span>`).join('')}</div><span class="val">${disp}<small>${R.zl[hit]}</small></span></div>`;
}
function candorDesc(c) { return c <= 3 ? (c === 3 ? '응원형(기본): 강점 위주로 보여 줍니다.' : '응원형: 강점 위주로 보여 줍니다.') : c <= 5 ? '균형형: 주의할 점은 영역마다 하나씩, 부드럽게 말합니다.' : c === 6 ? '솔직한 조언형: 강점 다음에 약점을 분명히 말하고 바로 행동 조언을 붙입니다.' : c <= 8 ? '직설형: 맞은 주의 해석을 모두 보여 줍니다.' : '독설형(재미용): 약점부터 말합니다.'; }

function renderReport(data) {
  const {F, V} = features(data.uv, data.meta, {palmRatio:data.g.r, fingerRatio:data.g.f}, data.s);
  const E = runEngine(F, V, S.candor);
  data.F = F; data.E = E;
  const shape = SHAPES[F.shape];
  const lineCount = Object.keys(data.uv).length;
  const head = E.tags.length ? E.tags : ['측정 완료'];
  const M = matchMovie(E, F);
  const fig = data.img ? `<figure class="specimen"><img src="${data.img}" alt="손바닥 사진 위에 표시한 손금"><figcaption>측정에 사용한 선 ${lineCount}개 · 사진은 이 기기 밖으로 나가지 않습니다.</figcaption></figure>`
    : `<figure class="specimen" style="color:var(--ink)">${schematic(data.uv, {r:data.g.r, mirror:data.h === 'R', label:'공유된 손금 도면'})}<figcaption>공유 링크에는 사진 없이 선의 좌표만 담겨 있습니다.</figcaption></figure>`;
  const areaHTML = AREAS.map(A => {
    const a = E.areas[A.id];
    const pers = Object.keys(PERIODS).filter(p => a.byP[p]).map(p => `<div class="per"><b>${PERIODS[p]}</b><div class="st">${a.byP[p].map(it => `<p class="s ${it.r.t === 'p' ? 'pos' : it.r.t === 'c' ? 'cau' : 'neu'}"><i>${it.r.t === 'p' ? '+' : it.r.t === 'c' ? '!' : '·'}</i><span>${esc(it.text)}${it.r.adv ? `<span class="adv">${esc(it.r.adv)}</span>` : ''}<span class="why">근거 ${it.r.id}: ${esc(it.why)}</span></span></p>`).join('')}</div></div>`).join('');
    const open = S.openAreas ? S.openAreas.has(A.id) : (!isMobile() || A.id === 'mind');
    return `<details class="area" id="a-${A.id}" data-a="${A.id}"${open ? ' open' : ''}><summary><h3>${A.name}</h3><small>지수 ${a.score}</small></summary><div class="area-body">${pers || '<p class="na">이 영역은 뚜렷하게 측정된 특징이 없어 중립으로 봅니다.</p>'}</div></details>`;
  }).join('');
  $('#report').innerHTML = `
  ${S.shared ? `<div class="band" style="padding-bottom:0"><p class="shared-note">친구가 공유한 손금 리포트예요. 아래 ‘새로 시작’으로 내 손도 측정해 보세요.</p></div>` : ''}
  <div class="band rep-head">
    <div class="meta"><span>리포트 <b>No. ${reportNo(data)}</b></span><span>측정일 <b>${esc(data.d)}</b></span><span>측정 손 <b>${data.h === 'R' ? '오른손' : '왼손'}</b> (주로 쓰는 손 · 지금의 나)</span><span>사용자 수정 <b>${data.ed}개 선</b></span></div>
    <h1 class="headline">${head.map(t => `<span>${esc(t)}</span>`).join(' · ')}</h1>
    <p class="rep-sum">${shape.name} 손(${shape.desc}, 손바닥 길이 ${data.g.r.toFixed(2)}W)에 선 ${lineCount}개를 측정했고, 해석 규칙 ${RULES.length}개 중 ${E.hits.length}개가 일치했습니다.</p>
  </div>
  <div class="band">
    <h2>영역별 지수</h2>
    <div class="areas">${AREAS.map(A => `<a class="ab" href="#a-${A.id}" style="color:inherit;text-decoration:none"><span>${A.name}</span><span class="bar"><span style="width:${E.areas[A.id].score}%"></span></span><b>${E.areas[A.id].score}</b></a>`).join('')}</div>
    <p class="cap">50이 기준선입니다. 일치한 규칙의 가감점을 더한 값이며, 진실도 설정과 관계없이 같습니다.</p>
  </div>
  <div class="band rep-grid">
    ${fig}
    <div class="ranges"><h3>측정값과 판정 구간</h3>${RANGES.map(R => rangeRow(R, V)).join('')}
      <div class="rg"><span class="nm">운명선</span><span>${V.fate ? `${VLABEL[F['fate.origin']]}에서 시작, ${VLABEL[F['fate.reach']]}` : '없음 · 흐림'}</span><span class="val">${V.fate ? '있음' : '–'}</span></div>
      <div class="rg"><span class="nm">시작 간격</span><span>생명선·두뇌선 ${F.headlife ? VLABEL[F.headlife] : '–'}</span><span class="val">${V.gap != null ? V.gap.toFixed(2) + 'W' : '–'}</span></div>
      <p class="cap">W는 손바닥 폭입니다. 모든 길이는 손 크기와 무관하게 비교하도록 손바닥 폭으로 나눈 값입니다.</p>
    </div>
  </div>
  <div class="band" style="padding-top:0">
    <div class="candor"><label class="lbl" for="candor">진실도</label><input type="range" id="candor" min="1" max="10" step="1" value="${S.candor}"><output id="candor-v">${S.candor}</output><p id="candor-d">${candorDesc(S.candor)}</p></div>
  </div>
  <div class="band"><div class="area-list">${areaHTML}</div></div>
  <div class="band"><section class="story"><h2>종합 해석</h2>${narrate(E, F, V, data).map(([h, t]) => `<h3>${esc(h)}</h3><p>${esc(t)}</p>`).join('')}</section></div>
  <div class="band">${movieHTML(M, data)}</div>
  <div class="band"><div class="method"><b>이 리포트를 만드는 방법</b><p>사진에서 손 영역과 손바닥 좌표계를 잡고, 주름 강조 필터로 선을 추적한 뒤 사용자가 확인한 선만 측정합니다. 해석은 전통 수상학의 해석 원리를 옮긴 규칙표를 측정값에 그대로 적용한 것입니다. 성별에 따라 손을 고르는 전통 방식(남좌여우) 대신, 주로 쓰는 손을 지금의 모습으로 보는 현대 수상학의 기준을 따릅니다. 통계로 검증된 예측이 아니며, 같은 손금에는 언제나 같은 해석이 나옵니다.</p><p>수명, 질병, 사고처럼 단정적인 예언은 어떤 설정에서도 하지 않습니다. 자기 성찰과 재미를 위한 참고 자료로 봐 주세요.</p></div></div>`;
  for (const d of document.querySelectorAll('details.area')) d.addEventListener('toggle', () => { S.openAreas = new Set([...document.querySelectorAll('details.area[open]')].map(x => x.dataset.a)); });
  for (const a of document.querySelectorAll('a.ab')) a.addEventListener('click', e => { e.preventDefault(); const d = document.querySelector(a.getAttribute('href')); if (d) { d.open = true; d.scrollIntoView({behavior:'smooth', block:'start'}); } });
  $('#b-insta').onclick = () => makeInsta(data, M);
  const cr = $('#candor');
  cr.oninput = () => { S.candor = +cr.value; const y = window.scrollY; renderReport(data); window.scrollTo(0, y); $('#candor').focus(); };
}


/* ---------- movie protagonist: the whole reading compared to one film's lead ---------- */
// w = how much each area index pulls toward this character (mind, work, money, love, energy, change); f = palm features that fit the story
const MOVIES = [
  {id:'deoksu', actor:'황정민', name:'덕수', film:'국제시장', y:2014, w:[-0.1, 0.8, 0.5, 0.9, 0.9, 0.5], f:{'life.len':'long', 'fate.origin':'wrist'},
    log:'가족을 위해 시대의 고비마다 앞에 섰던 사람', acts:['일찍 책임을 떠안고 어른이 되는 시기', '가족을 위해 먼 곳에서 버티는 시기', '지켜 온 사람들 곁에서 숨을 고르는 시기']},
  {id:'nami', actor:'심은경·유호정', name:'나미', film:'써니', y:2011, w:[0, 0.1, 0.1, 1, 0.4, 0.3], f:{'heart.curve':'curved', 'heart.end':'between'},
    log:'잊고 지낸 친구들을 다시 모으며 자기 자신을 되찾은 사람', acts:['친구들과 함께 가장 뜨거운 시절을 보내는 시기', '각자 바쁘게 사느라 나를 잊고 지내는 시기', '오랜 인연을 다시 이으며 나를 되찾는 시기']},
  {id:'hyunsu', actor:'차태현', name:'남현수', film:'과속스캔들', y:2008, w:[-0.1, 0.5, 0.4, 0.9, 0.3, 0.7], f:{'heart.curve':'curved'},
    log:'잘나가던 인생에 갑자기 가족이 생기며 진짜 어른이 된 사람', acts:['일찍부터 주목받으며 자기 길을 달리는 시기', '예상 못 한 인연이 찾아와 삶이 뒤집히는 시기', '가족과 함께하는 무대에서 더 크게 빛나는 시기']},
  {id:'yonggu', actor:'류승룡', name:'용구', film:'7번방의 선물', y:2013, w:[-0.6, 0, -0.3, 1, 0.4, 0.3], f:{'heart.curve':'curved', 'heart.len':'long'},
    log:'계산할 줄 몰라도 사랑만큼은 누구보다 컸던 사람', acts:['꾸밈없는 마음으로 사람을 대하는 시기', '시련 속에서도 곁의 사람에게 웃음을 주는 시기', '남긴 사랑이 오래도록 누군가를 지키는 시기']},
  {id:'docheol', actor:'황정민', name:'서도철', film:'베테랑', y:2015, w:[0.3, 0.9, -0.1, 0.2, 1, 0.4], f:{'head.slope':'straight', 'life.len':'long'},
    log:'돈도 빽도 없지만 끝까지 물고 늘어지는 정의파', acts:['몸으로 부딪히며 현장을 배우는 시기', '큰 상대 앞에서도 물러서지 않는 시기', '쌓아 온 원칙이 사람들의 신뢰가 되는 시기']},
  {id:'jahong', actor:'차태현', name:'김자홍', film:'신과함께', y:2017, w:[0.1, 0.7, -0.2, 0.9, 0.6, 0.5], f:{'fate.present':'yes'},
    log:'남을 구하느라 바빴던 삶을 저승에서 돌아보게 된 사람', acts:['가족을 위해 일찍 철이 드는 시기', '남을 돕는 일에 몸을 아끼지 않는 시기', '지나온 길을 돌아보며 마음의 짐을 내려놓는 시기']},
  {id:'seokwoo', actor:'공유', name:'석우', film:'부산행', y:2016, w:[0.6, 0.9, 0.7, 0.3, 0.5, 0.6], f:{'head.slope':'straight'},
    log:'일만 보던 사람이 위기 속에서 가장 소중한 것을 깨달은 이야기', acts:['성과와 효율을 좇아 빠르게 올라가는 시기', '큰 위기 속에서 무엇이 중요한지 깨닫는 시기', '나보다 소중한 사람을 위해 결단하는 시기']},
  {id:'manseop', actor:'송강호', name:'김만섭', film:'택시운전사', y:2017, w:[-0.1, 0.6, 0.5, 0.7, 0.7, 0.9], f:{'life.sweep':'wide'},
    log:'생계만 생각하던 평범한 사람이 역사의 현장으로 핸들을 돌린 이야기', acts:['하루하루 성실하게 생계를 꾸리는 시기', '우연한 길 위에서 큰 선택을 하는 시기', '용기 낸 하루가 평생의 자부심이 되는 시기']},
  {id:'seokdo', actor:'마동석', name:'마석도', film:'범죄도시', y:2017, w:[-0.2, 0.8, 0.1, 0.3, 1, 0.2], f:{'life.len':'long', 'life.clarity':'deep'},
    log:'힘과 넉살로 문제를 정면 돌파하는 해결사', acts:['힘을 기르며 내 방식을 만드는 시기', '어떤 문제든 정면으로 부딪혀 해결하는 시기', '든든한 존재로 주변을 지키는 시기']},
  {id:'malsun', actor:'나문희·심은경', name:'오말순', film:'수상한 그녀', y:2014, w:[0.2, 0.4, 0.2, 0.8, 0.5, 1], f:{'heart.curve':'curved'},
    log:'다시 찾아온 청춘에서 못다 한 꿈을 노래한 사람', acts:['가족을 위해 내 꿈을 접어 두는 시기', '억척스럽게 버티며 자식을 키워 내는 시기', '늦게라도 다시 꿈을 꺼내 무대에 서는 시기']},
  {id:'yongnam', actor:'조정석', name:'용남', film:'엑시트', y:2019, w:[0.4, 0.3, -0.2, 0.5, 1, 0.8], f:{'life.sweep':'wide'},
    log:'취업은 막혔어도 숨은 실력 하나로 모두를 구해 낸 사람', acts:['남들이 몰라주는 특기를 갈고닦는 시기', '위기의 순간 그 특기가 빛을 보는 시기', '인정받은 실력으로 새 출발을 하는 시기']},
  {id:'haseon', actor:'이병헌', name:'하선', film:'광해, 왕이 된 남자', y:2012, w:[0.6, 0.8, 0.3, 0.6, 0.2, 1], f:{'head.slope':'gentle'},
    log:'광대에서 하루아침에 왕의 자리에 앉아 진짜 왕다운 길을 보여 준 사람', acts:['재주 하나로 밥벌이를 하며 세상을 배우는 시기', '뜻밖에 큰 자리를 맡아 능력을 증명하는 시기', '자리를 떠나도 남긴 뜻이 오래 기억되는 시기']},
  {id:'wooseok', actor:'송강호', name:'송우석', film:'변호인', y:2013, w:[0.8, 1, 0.8, 0.2, 0.5, 0.7], f:{'fate.present':'yes', 'fate.origin':'wrist'},
    log:'돈 잘 버는 변호사가 한 사건을 계기로 신념의 길을 택한 이야기', acts:['악착같이 공부해 스스로 자리를 잡는 시기', '성공 뒤에 진짜 하고 싶은 일을 발견하는 시기', '신념을 지킨 선택이 많은 사람에게 힘이 되는 시기']},
  {id:'hyewon', actor:'김태리', name:'혜원', film:'리틀 포레스트', y:2018, w:[0.5, -0.2, -0.4, 0.6, 0.1, 0.6], f:{'fate.present':'no', 'head.slope':'steep'},
    log:'도시를 떠나 고향에서 나만의 속도를 찾은 사람', acts:['남들 따라 바쁘게 달려 보는 시기', '멈춰 서서 내가 원하는 삶을 다시 짓는 시기', '계절처럼 자기 리듬으로 사는 시기']},
  {id:'gobanjang', actor:'류승룡', name:'고반장', film:'극한직업', y:2019, w:[0.2, 0.8, 0.9, 0.6, 0.6, 0.5], f:{'sun.present':'yes'},
    log:'잠복하려고 차린 치킨집이 대박 나 버린 형사', acts:['열심히 해도 잘 안 풀리는 시기', '뜻밖의 곳에서 재능이 터지는 시기', '본업과 부업 모두 자리를 잡는 시기']},
  {id:'seungmin', actor:'이제훈·엄태웅', name:'승민', film:'건축학개론', y:2012, w:[0.7, 0.7, 0.3, 0.8, 0, 0.2], f:{'head.len':'long', 'heart.curve':'straight'},
    log:'첫사랑의 기억을 품은 채 집을 짓듯 인생을 설계한 사람', acts:['서툰 첫 마음을 오래 간직하는 시기', '차근차근 내 인생의 설계도를 그리는 시기', '지난 기억을 정리하고 새로 짓는 시기']}
];
const AREA_SHORT = {mind:'사고', work:'일', money:'재물', love:'관계', energy:'체력', change:'변화'};
function matchMovie(E, F) {
  // compare the *shape* of the profile (which areas stand out), not its overall height: centre both vectors, then cosine
  const raw = AREAS.map(A => (E.areas[A.id].score - 50) / 45), mean = raw.reduce((a, b) => a + b, 0) / raw.length;
  const d = raw.map(x => x - mean + mean * 0.25), norm = v => Math.hypot(...v) || 1;
  const scored = MOVIES.map(m => {
    const wm = m.w.reduce((a, b) => a + b, 0) / m.w.length, w = m.w.map(x => x - wm);
    let s = w.reduce((a, x, i) => a + x * d[i], 0) / (norm(w) * norm(d));
    const fit = Object.entries(m.f).filter(([k, v]) => F[k] === v || (v === true && F[k] && F[k] !== 'no'));
    s += fit.length * 0.06;
    return {m, s, fit};
  }).sort((a, b) => b.s - a.s);
  const top = scored[0];
  // the strongest shared areas, in words
  const why = AREAS.map((A, i) => [A, top.m.w[i] * raw[i]]).filter(x => x[1] > 0.02).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0].name);
  const pct = s => Math.round(clamp(58 + s * 40, 52, 98));
  return {top:{...top, pct:pct(top.s), why}, runners:scored.slice(1, 3).map(x => ({...x, pct:pct(x.s)}))};
}
function movieHTML(M, data) {
  const t = M.top, m = t.m;
  const why = t.why.length ? `${t.why.join('과 ')} 지수가 높은 점이 이 인물의 이야기와 닮았어요.` : '여러 영역이 고르게 나온 점이 이 인물의 이야기와 닮았어요.';
  return `<section class="movie"><h2>내 손금이 영화라면</h2>
    <div class="mv-card"><small>일치도 ${t.pct}%</small><b class="mv-name">${esc(m.actor)} <small>(${esc(m.name)})</small></b><span class="mv-film">「${esc(m.film)}」(${m.y}) 주인공</span><p class="mv-log">${esc(m.log)}</p></div>
    <p class="mv-why">${esc(why)}${t.fit.length ? ` 손금에서도 ${t.fit.map(([k, v]) => featName(k, v)).join(', ')}이 이야기의 흐름과 맞아요.` : ''}</p>
    <ol class="mv-acts">${['초년 · 1막', '중년 · 2막', '말년 · 3막'].map((h, i) => `<li><b>${h}</b><span>${esc(m.acts[i])}</span></li>`).join('')}</ol>
    <p class="cap">비슷한 주인공: ${M.runners.map(r => `${esc(r.m.actor)}(${esc(r.m.name)}, 「${esc(r.m.film)}」, ${r.pct}%)`).join(', ')}. 영역 지수와 손금 특징을 인물별 기준표에 대어 본 재미용 비교예요.</p>
    <div class="mv-share"><img id="mv-img" alt="인스타그램 스토리용 손금 영화 카드" hidden><div class="mv-acts-row">
      ${data.img ? `<label class="mv-photo"><input type="checkbox" id="mv-photo"> 내 손 사진 넣기</label>` : ''}
      <button type="button" class="btn insta" id="b-insta"><svg class="ig" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5.2"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.3" cy="6.7" r="1.1" fill="#fff" stroke="none"/></svg><span>인스타 스토리에 올리기</span></button></div></div>
  </section>`;
}
function featName(k, v) {
  const N = {'head.slope':{straight:'곧게 뻗은 두뇌선', steep:'아래로 기운 두뇌선', gentle:'완만한 두뇌선'}, 'head.len':{long:'긴 두뇌선'}, 'life.len':{long:'긴 생명선'}, 'life.sweep':{wide:'크게 휘는 생명선'},
    'heart.curve':{curved:'둥글게 휘는 감정선', straight:'곧은 감정선'}, 'heart.len':{long:'긴 감정선'}, 'heart.end':{between:'검지와 중지 사이로 가는 감정선'}, 'fate.present':{yes:'뚜렷한 운명선', no:'흐린 운명선'},
    'fate.origin':{wrist:'손목에서 오르는 운명선'}, 'sun.present':{yes:'태양선'}, 'head.fork':{true:'끝이 갈라진 두뇌선'}, 'fate.breaks':{'1+':'끊김이 있는 운명선'}};
  return (N[k] && N[k][v]) || k;
}
// 1080x1920 story card drawn on a canvas
async function movieCard(data, M, withPhoto) {
  try { await document.fonts.ready; } catch (e) {}
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const F0 = '"IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif', font = (w, s) => { g.font = `${w} ${s}px ${F0}`; };
  g.fillStyle = '#121212'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 2; for (let x = 0; x <= W; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y <= H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  const t = M.top, m = t.m, L = 90;
  const T0 = 70; g.fillStyle = '#ffe600'; g.fillRect(L, 110 + T0, 14, 54); font(700, 40); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText('손금 측정', L + 34, 138 + T0);
  font(500, 30); g.fillStyle = '#9a9a96'; g.textAlign = 'right'; g.fillText(`No. ${reportNo(data)} · ${data.d}`, W - L, 138 + T0); g.textAlign = 'left';
  g.textBaseline = 'alphabetic'; font(500, 44); g.fillStyle = '#c8c8c4'; g.fillText('내 손금이 영화라면', L, 290 + T0);
  { // actor big, role in brackets smaller; shrink together if the line is too wide
    let big = 128; const role = ` (${m.name})`;
    for (; big > 64; big -= 4) { font(700, big); const w1 = g.measureText(m.actor).width; font(700, big * 0.5); if (w1 + g.measureText(role).width <= W - L * 2) break; }
    font(700, big); g.fillStyle = '#ffe600'; g.fillText(m.actor, L, 430 + T0); const w1 = g.measureText(m.actor).width;
    font(700, big * 0.5); g.fillStyle = '#fff'; g.fillText(role, L + w1, 430 + T0);
  }
  font(500, 44); g.fillStyle = '#fff'; g.fillText(`「${m.film}」(${m.y}) 주인공`, L, 505 + T0);
  const wrap = (txt, x, y, maxW, lh, max = 3) => { const words = txt.split(' '); let line = '', n = 0; for (const w of words) { const tst = line ? line + ' ' + w : w; if (g.measureText(tst).width > maxW && line) { g.fillText(line, x, y); y += lh; line = w; if (++n >= max - 1) {} } else line = tst; } g.fillText(line, x, y); return y + lh; };
  font(400, 40); g.fillStyle = '#d6d6d2'; let y = wrap(m.log, L, 585 + T0, W - L * 2, 58);
  // match badge
  font(700, 34); const bt = `일치도 ${t.pct}%`, bw = g.measureText(bt).width + 48; g.fillStyle = '#ffe600'; g.beginPath(); g.roundRect(L, y - 10, bw, 64, 32); g.fill(); g.fillStyle = '#111'; g.fillText(bt, L + 24, y + 34);
  // palm figure
  const fy = y + 80, fh = 470, fw = 400;
  if (withPhoto && data.img) {
    const im = new Image(); im.src = data.img; try { await im.decode(); } catch (e) {}
    const sc = Math.min(fw / im.width, fh / im.height), iw = im.width * sc, ih = im.height * sc;
    g.save(); g.beginPath(); g.roundRect(L, fy, iw, ih, 24); g.clip(); g.drawImage(im, L, fy, iw, ih); g.restore();
  } else {
    const svg = schematic(data.uv, {r:data.g.r, mirror:data.h === 'R'}).replace(/currentColor/g, '#e6e6e2');
    const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); try { await im.decode(); } catch (e) {}
    const sc = Math.min(fw / (im.width || 360), fh / (im.height || 430)); g.drawImage(im, L - 30, fy, (im.width || 360) * sc, (im.height || 430) * sc);
  }
  // area bars to the right of the figure
  const bx = L + fw + 50, bwid = W - L - bx; let by = fy + 30;
  font(500, 30); g.fillStyle = '#9a9a96'; g.fillText('영역별 지수', bx, by); by += 50;
  for (const A of AREAS) {
    const sc = data.E.areas[A.id].score; if (by > fy + fh + 20) break; font(500, 32); g.fillStyle = '#fff'; g.fillText(AREA_SHORT[A.id], bx, by);
    g.textAlign = 'right'; font(700, 32); g.fillText(String(sc), W - L, by); g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(bx, by + 16, bwid, 10); g.fillStyle = '#ffe600'; g.fillRect(bx, by + 16, bwid * sc / 100, 10);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(bx + bwid / 2 - 1, by + 10, 2, 22); by += 76;
  }
  // three acts
  y = fy + fh + 40;
  ['1막 · 초년', '2막 · 중년', '3막 · 말년'].forEach((h, i) => {
    y += 34; g.fillStyle = '#ffe600'; font(700, 32); g.fillText(h, L, y + 20);
    g.fillStyle = '#fff'; font(400, 34); y = wrap(m.acts[i], L + 220, y + 20, W - L * 2 - 220, 48, 2) - 14;
  });
  // tags + footer
  font(500, 30); g.fillStyle = '#c8c8c4'; wrap(data.E.tags.slice(0, 3).map(x => '#' + x.replace(/\s/g, '')).join(' '), L, y + 44, W - L * 2, 44, 2);
  g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(L, H - 250, W - L * 2, 2);
  font(500, 30); g.fillStyle = '#9a9a96'; g.fillText('내 손도 측정해 보기', L, H - 190); g.textAlign = 'right'; g.fillStyle = '#fff'; g.fillText(siteBase().replace(/^https?:\/\//, '').replace(/\/$/, ''), W - L, H - 190); g.textAlign = 'left';
  return c;
}
function siteBase() { return CFG.SITE_URL || (location.origin + location.pathname); }
async function makeInsta(data, M) {
  const b = $('#b-insta'); b.disabled = true; const lab = b.querySelector('span'); lab.textContent = '이미지 만드는 중…';
  try {
    const withPhoto = !!($('#mv-photo') && $('#mv-photo').checked);
    const c = await movieCard(data, M, withPhoto);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const file = new File([blob], `palm-movie-${reportNo(data)}.png`, {type:'image/png'});
    const img = $('#mv-img'); if (img.src) URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(blob); img.hidden = false;
    if (navigator.canShare && navigator.canShare({files:[file]})) {
      try { await navigator.share({files:[file]}); toast('공유 메뉴에서 Instagram을 고르면 스토리에 올릴 수 있어요.'); }
      catch (e) { if (e.name !== 'AbortError') toast('이미지를 길게 눌러 저장한 뒤 인스타그램에 올려 주세요.'); }
    } else {
      const a = document.createElement('a'); a.href = img.src; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      toast('이미지를 저장했어요. 저장이 안 되면 이미지를 길게 눌러 저장해 주세요.');
    }
  } catch (e) { console.warn(e); toast('이미지를 만들지 못했어요.'); }
  b.disabled = false; lab.textContent = '인스타 스토리에 올리기';
}

/* ---------- narrative summary: the whole reading as flowing prose ---------- */
function narrate(E, F, V, data) {
  const shape = SHAPES[F.shape], A = E.areas;
  const rank = it => it.r.t === 'p' ? 0 : it.r.t === 'n' ? 1 : 2;
  const join = (list, lead = '') => {
    const items = [...list].sort((a, b) => S.candor >= 9 ? rank(b) - rank(a) : rank(a) - rank(b));
    const out = []; let posN = 0, cauN = 0, before = 0;
    for (const it of items) {
      let t = it.text;
      if (it.r.t === 'p') { if (posN > 0) t = ['또 ', '여기에 ', '그리고 '][Math.min(2, posN - 1)] + t; posN++; }
      else if (it.r.t === 'c') { if (before && cauN === 0) t = '다만 ' + t; else if (cauN > 0) t = '또한 ' + t; cauN++; }
      if (!out.length && lead) t = lead + ' ' + t;
      out.push(t); before++;
      if (it.r.adv) out.push((it.r.t === 'c' ? '이럴 땐 ' : '') + it.r.adv);
    }
    return out.join(' ');
  };
  const allOf = ids => ids.flatMap(id => (A[id].byP.all || []));
  const perOf = p => AREAS.flatMap(x => A[x.id].byP[p] || []);
  const paras = [];
  const lines = ['life', 'head', 'heart', 'fate'].filter(t => V[t]).map(t => LT[t].name);
  paras.push(['한눈에 보기', `${shape.name} 손(${shape.desc})에서 ${lines.join(', ')}을 측정했어요. 한마디로 줄이면 ${E.tags.length ? E.tags.map(t => `‘${t}’`).join(', ') + '의 손' : '균형 잡힌 손'}이에요. ${(() => { const r = AREAS.map(x => [x.name, A[x.id].score]).sort((a, b) => b[1] - a[1]); return `지수가 가장 높은 영역은 ${r[0][0]}(${r[0][1]}), ${r[1][0]}(${r[1][1]})이고, 상대적으로 낮은 영역은 ${r[r.length - 1][0]}(${r[r.length - 1][1]})이에요`; })()}.`]);
  const groups = [['성격과 사고방식', ['mind']], ['일과 재물', ['work', 'money']], ['사람과 관계', ['love']], ['체력과 생활의 변화', ['energy', 'change']]];
  for (const [title, ids] of groups) { const t = join(allOf(ids)); if (t) paras.push([title, t]); }
  const flow = [['early', '20대까지는'], ['mid', '30~40대에는'], ['late', '50대 이후에는']].map(([p, lead]) => { return join(perOf(p), lead); }).filter(Boolean);
  if (flow.length) paras.push(['시기별 흐름', flow.join(' ')]);
  const advs = AREAS.flatMap(x => Object.values(A[x.id].byP).flat()).filter(it => it.r.adv).sort((a, b) => a.r.s - b.r.s).slice(0, 3).map(it => it.r.adv.replace(/\.$/, ''));
  paras.push(['정리하면', `${advs.length ? `지금 바로 해 볼 만한 것은 ${advs.length}가지예요. ${advs.map((a, i) => `${['첫째', '둘째', '셋째'][i]}, ${a}.`).join(' ')} ` : ''}손금은 정해진 운명이 아니라 지금의 경향을 보여 주는 지도예요. 같은 손도 습관과 선택에 따라 달라지니, 강점은 더 쓰고 약점은 위의 방법으로 다뤄 보세요.`]);
  return paras;
}

/* ---------- sharing ---------- */
function b64e(obj) { const s = JSON.stringify(obj), bytes = new TextEncoder().encode(s); let bin = ''; bytes.forEach(b => bin += String.fromCharCode(b)); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64d(str) { const s = str.replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s + '==='.slice((s.length + 3) % 4)); return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)))); }
function compact(data) {
  const uv = {}; for (const t in data.uv) uv[t] = data.uv[t].map(p => [+p[0].toFixed(3), +p[1].toFixed(3)]);
  const mt = {}; for (const t in data.meta) mt[t] = [data.meta[t].clarity[0], data.meta[t].breaks, data.meta[t].fork ? 1 : 0];
  return {v:1, h:data.h, d:data.d, g:data.g, s:data.s, ed:data.ed, uv, mt};
}
function expand(o) {
  const C = {d:'deep', m:'mid', f:'faint'}, meta = {};
  for (const t in o.mt) meta[t] = {clarity:C[o.mt[t][0]] || 'mid', breaks:+o.mt[t][1] || 0, fork:!!o.mt[t][2]};
  const uv = {}; for (const t in o.uv) if (LT[t] && Array.isArray(o.uv[t])) uv[t] = o.uv[t].map(p => [+p[0] || 0, +p[1] || 0]);
  return {v:1, h:o.h === 'L' ? 'L' : 'R', d:String(o.d || '').slice(0, 10), g:{r:clamp(+o.g.r || 1.1, 0.6, 1.8), f:clamp(+o.g.f || 0.8, 0.3, 1.5)}, s:SHAPES[o.s] ? o.s : null, ed:+o.ed || 0, uv, meta};
}
const isPreview = () => !CFG.SITE_URL && /claude|anthropic/.test(location.hostname + document.referrer);
function shareURL(data) { const base = CFG.SITE_URL || (location.origin + location.pathname); return `${base}${base.includes('?') ? '&' : '?'}r=${b64e(compact(data))}`; }
function shareText(data, withLink) {
  const E = data.E, F = data.F;
  const lines = [`[손금 측정 리포트 No. ${reportNo(data)}]`, E.tags.join(' · '), '', ...AREAS.map(A => `${A.name} ${E.areas[A.id].score}`), '', `손 모양 ${SHAPES[F.shape].name} · 두뇌선 ${VLABEL[F['head.slope']] || '-'} · 감정선 ${VLABEL[F['heart.end']] || '-'}`];
  if (withLink) lines.push('', shareURL(data));
  return lines.join('\n');
}
async function copyText(txt, okMsg) {
  try { await navigator.clipboard.writeText(txt); toast(okMsg); }
  catch (e) { $('#modal-text').value = txt; $('#modal').hidden = false; $('#modal-text').select(); }
}
let kakaoReady = null;
function loadKakao() {
  if (!CFG.KAKAO_JS_KEY) return Promise.resolve(false);
  if (!kakaoReady) kakaoReady = new Promise(res => {
    const s = document.createElement('script'); s.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js'; s.crossOrigin = 'anonymous';
    s.onload = () => { try { if (!window.Kakao.isInitialized()) window.Kakao.init(CFG.KAKAO_JS_KEY); res(true); } catch (e) { res(false); } };
    s.onerror = () => res(false); document.head.appendChild(s);
  });
  return kakaoReady;
}
$('#b-kakao').onclick = async () => {
  const data = S.report; if (!data) return;
  const ok = await loadKakao();
  if (ok && window.Kakao && window.Kakao.Share) {
    const url = shareURL(data), base = CFG.SITE_URL || (location.origin + location.pathname);
    try {
      window.Kakao.Share.sendDefault({objectType:'feed', content:{title:`손금 측정 리포트: ${data.E.tags.join(' · ')}`, description:AREAS.slice(0, 4).map(A => `${A.name} ${data.E.areas[A.id].score}`).join(' · '), imageUrl:new URL('og.png', base).href, link:{mobileWebUrl:url, webUrl:url}}, buttons:[{title:'리포트 보기', link:{mobileWebUrl:url, webUrl:url}}, {title:'내 손도 측정하기', link:{mobileWebUrl:base, webUrl:base}}]});
      return;
    } catch (e) { console.warn(e); }
  }
  if (!isPreview() && navigator.share) { try { await navigator.share({title:'손금 측정 리포트', text:shareText(data, false), url:shareURL(data)}); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copyText(shareText(data, !isPreview()), CFG.KAKAO_JS_KEY ? '카카오톡을 열 수 없어 내용을 복사했어요.' : '카카오 연결 전이라 리포트 내용을 복사했어요. 카톡에 붙여 넣어 주세요.');
};
$('#b-copy').onclick = () => { const data = S.report; if (!data) return; if (isPreview()) copyText(shareText(data, false), '미리보기에서는 링크 대신 리포트 요약을 복사했어요.'); else copyText(shareURL(data), '링크를 복사했어요.'); };
$('#b-modal-close').onclick = () => { $('#modal').hidden = true; };
function restart() {
  S.openAreas = null; S.photo = null; S.lines = {}; S.report = null; S.shared = false; S.sel = null; S.undo = []; S.candor = 6;
  $('#f-cam').value = ''; $('#f-pick').value = '';
  if (location.search.includes('r=')) { try { history.replaceState(null, '', location.pathname); } catch (e) {} }
  show('start');
}
$('#b-restart').onclick = restart;
$('#brand').onclick = e => { e.preventDefault(); restart(); };


/* ---------- capture guide & live camera ---------- */
function frameDiagram() {
  const m = S.hand === 'L', X = x => m ? 300 - x : x;
  const dots = [[226, 200], [74, 196], [150, 332]].map(([x, y]) => `<circle cx="${X(x)}" cy="${y}" r="13" fill="#ffe600" stroke="#111" stroke-width="4"/>`).join('');
  return handOutline(m, {stroke:3, fill:0.18}).replace('</svg>', `<line x1="${X(74)}" y1="196" x2="${X(226)}" y2="200" stroke="#ffe600" stroke-width="4" stroke-dasharray="8 6"/>${dots}</svg>`);
}
function handOutline(mirror, opts = {}) {
  const cap = (x, y, a, len, w) => `<rect x="${-w / 2}" y="${-len}" width="${w}" height="${len + 24}" rx="${w / 2}" transform="translate(${x} ${y}) rotate(${a})"/>`;
  const shapes = `<rect x="68" y="168" width="164" height="166" rx="52"/><rect x="104" y="300" width="92" height="80" rx="12"/>` +
    cap(84, 200, -38, 112, 34) + cap(122, 180, -15, 146, 38) + cap(166, 172, 5, 158, 40) + cap(210, 186, 25, 136, 38) + cap(226, 280, 60, 104, 46);
  const id = 'ho' + Math.random().toString(36).slice(2, 7), col = opts.color || 'currentColor';
  return `<svg viewBox="-40 0 380 390" xmlns="http://www.w3.org/2000/svg"><defs><filter id="${id}" x="-5%" y="-5%" width="110%" height="110%"><feMorphology in="SourceAlpha" operator="dilate" radius="${opts.stroke || 2.5}" result="d"/><feComposite in="d" in2="SourceAlpha" operator="out" result="o"/><feFlood flood-color="${col}"/><feComposite in2="o" operator="in"/></filter></defs>` +
    `<g transform="${mirror ? 'translate(300 0) scale(-1 1)' : ''}"><g fill="${col}" opacity="${opts.fill ?? 0.12}">${shapes}</g><g filter="url(#${id})" fill="#000"${opts.dash ? ' stroke-dasharray="6 6"' : ''}>${shapes}</g></g></svg>`;
}
const GUIDE = [
  ['손가락을 최대한 쫙 벌려 주세요', '손가락 사이가 벌어져야 손바닥 경계를 정확히 잡아요.'],
  ['손목 주름까지 화면에 다 들어오게', '손이 화면의 3분의 2 정도를 채우면 가장 좋아요.'],
  ['손바닥을 카메라와 평행하게', '손가락은 위로, 손바닥은 정면을 보게 해 주세요.'],
  ['무늬 없는 배경 앞에서', '흰 벽이나 단색 천처럼 손과 색이 다른 배경이 좋아요. 나무 책상은 피해 주세요.'],
  ['밝은 곳에서, 빛은 옆에서', '옆에서 빛이 들면 주름에 그림자가 생겨 선이 잘 보여요. 플래시는 꺼 주세요.']
];
const liveCam = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext && window.self === window.top);
function renderGuide() {
  $('#guide-fig').innerHTML = handOutline(S.hand === 'L', {stroke:2});
  $('#guide-list').innerHTML = GUIDE.map(([b, t]) => `<li><span><b>${b}</b><span>${t}</span></span></li>`).join('');
  $('#guide-acts').innerHTML = (liveCam() ? `<button type="button" class="btn primary" id="b-live">촬영 시작</button>` : `<label class="btn primary" for="f-cam" id="b-native">촬영 시작</label>`) + `<button type="button" class="btn" id="b-guide-close">닫기</button>`;
  $('#b-guide-close').onclick = () => { $('#guide').hidden = true; };
  if ($('#b-live')) $('#b-live').onclick = () => { $('#guide').hidden = true; openCam(); };
  if ($('#b-native')) $('#b-native').onclick = () => { setTimeout(() => { $('#guide').hidden = true; }, 300); };
}
$('#tip-list').innerHTML = GUIDE.slice(0, 3).map(([b, t]) => `<li><b>${b}</b><span>${t}</span></li>`).join('');
$('#b-cam').onclick = () => { renderGuide(); $('#guide').hidden = false; };
let camStream = null;
async function openCam() {
  $('#cam-ov').innerHTML = handOutline(S.hand === 'L', {color:'#ffe600', fill:0.06, stroke:3});
  $('#cam').hidden = false;
  try {
    camStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}, width:{ideal:1920}, height:{ideal:1440}}, audio:false});
    const v = $('#cam-v'); v.srcObject = camStream; await v.play();
  } catch (e) {
    closeCam(); toast('카메라를 열 수 없어 기본 카메라로 찍을게요.'); $('#f-cam').click();
  }
}
function closeCam() { if (camStream) camStream.getTracks().forEach(t => t.stop()); camStream = null; $('#cam').hidden = true; }
$('#b-cam-close').onclick = closeCam;
$('#b-shutter').onclick = () => {
  const v = $('#cam-v'); if (!v.videoWidth) return;
  // keep only what the person saw on screen (object-fit: cover), capped at 1600px
  const vw = v.videoWidth, vh = v.videoHeight, sw = window.innerWidth, sh = window.innerHeight, sc = Math.max(sw / vw, sh / vh);
  const cw = sw / sc, ch = sh / sc, sx = (vw - cw) / 2, sy = (vh - ch) / 2, out = Math.min(1, 1600 / Math.max(cw, ch));
  const c = document.createElement('canvas'); c.width = Math.round(cw * out); c.height = Math.round(ch * out);
  c.getContext('2d').drawImage(v, sx, sy, cw, ch, 0, 0, c.width, c.height);
  closeCam(); startDetect(c);
};
$('#f-pick').addEventListener('change', () => { if (!$('#cam').hidden) closeCam(); });

/* ---------- start screen wiring ---------- */
for (const b of document.querySelectorAll('#hand-seg button')) b.onclick = () => { S.hand = b.dataset.v; for (const x of document.querySelectorAll('#hand-seg button')) x.setAttribute('aria-checked', x === b); };
for (const id of ['#f-cam', '#f-pick']) $(id).addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) loadFile(f); });
$('#b-sample').onclick = () => { S.hand = 'R'; for (const x of document.querySelectorAll('#hand-seg button')) x.setAttribute('aria-checked', x.dataset.v === 'R'); startDetect(makeSample()); };
drawHero();

/* shared result link */
try {
  const q = new URLSearchParams(location.search).get('r');
  if (q) { const data = expand(b64d(q)); S.shared = true; S.report = data; S.hand = data.h; renderReport(data); show('result'); }
} catch (e) { console.warn('공유 링크를 읽지 못했습니다', e); }
if (CFG.KAKAO_JS_KEY) loadKakao();
window.__palm = {S, detect, features, runEngine, makeSample, matchMovie, AREAS};
}
