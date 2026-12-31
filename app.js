{
'use strict';
const CFG = Object.assign({KAKAO_JS_KEY:'', SITE_URL:'', USE_MEDIAPIPE:true, ADSENSE_CLIENT:'', ADSENSE_SLOT:''}, window.PALM_CONFIG || {});
const $ = s => document.querySelector(s);
const isMobile = () => matchMedia('(max-width:900px)').matches;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const LANG = (document.documentElement.lang || 'ko').slice(0, 2);
const CJK = LANG === 'ja' || LANG === 'zh', LATIN = LANG === 'en' || LANG === 'es';
const SP = CJK ? '' : ' ', CM = CJK ? '、' : ', ', ST = CJK ? '。' : '.';
// joins a connector ("Also, ") and a sentence; in English/Spanish the sentence's first letter drops to lower case
const pre = (c, t) => !c ? t : c + (LATIN && /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ ]/.test(t) && !/^I /.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
const LANGS = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh', '中文'], ['es', 'Español']];
const MOVIE_ON = true;
// short line name for labels drawn on the photo ("Línea del corazón" -> "Corazón")
const lname = t => LANG === 'es' ? LT[t].name.replace(/^Línea de(l| la) /, '').replace(/^./, c => c.toUpperCase()) : LANG === 'en' ? LT[t].name.replace(/ line$/, '') : LT[t].name;
const QF = t => LANG === 'zh' ? `《${t}》` : LANG === 'es' ? `«${t}»` : LANG === 'en' ? `“${t}”` : `「${t}」`;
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

/* line drawing of the palm for shared links and cards without a photo */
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
  return s + `</svg>`;
}
/* hero: measured lines over a realistic palm image (hero-palm.webp). Coordinates are image pixels, traced along the creases in it. */
const HERO = {w:1024, h:1150, x0:252, x1:680, top:490, base:990, lines:{
  heart:[[265,692],[340,672],[400,658],[460,634],[500,598],[540,540]],
  head:[[672,585],[600,602],[545,632],[480,670],[400,714],[348,748]],
  life:[[655,592],[590,624],[553,668],[530,725],[520,800],[521,870],[536,930],[565,985]],
  fate:[[499,945],[485,880],[480,780],[484,680],[498,596]]
}};
function drawHero() {
  const G = HERO, my = G.base + 80, mx = 965;
  const label = (x, y, anchor, text, t, to) => `<path d="M${x + (anchor === 'end' ? 10 : -10)} ${y - 10} L${to[0]} ${to[1]}" stroke="${LT[t].color}" stroke-width="2" fill="none"/><text x="${x}" y="${y}" text-anchor="${anchor}" fill="${LT[t].color}">${esc(text)}</text>`;
  let s = `<svg viewBox="0 0 ${G.w} ${G.h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc('손바닥 사진 위에 측정한 4개의 선과 치수')}"><g class="hero-grid">`;
  for (const q of [0, 0.25, 0.5, 0.75, 1]) { const x = G.x0 + (G.x1 - G.x0) * q, y = G.top + (G.base - G.top) * q; s += `<path d="M${x} ${G.top}V${G.base}M${G.x0} ${y}H${G.x1}"/>`; }
  s += `</g>`;
  for (const cls of ['hero-halo', 'hero-line']) for (const t in G.lines) s += `<polyline class="${cls}" stroke="${LT[t].color}" points="${spline(G.lines[t], 10).map(q => q.map(n => n.toFixed(1)).join()).join(' ')}"/>`;
  s += `<g class="hero-dim"><path d="M${G.x0} ${my}H${G.x1}M${G.x0} ${my - 12}v24M${G.x1} ${my - 12}v24"/><g class="hero-len"><path d="M${mx} ${G.top}V${G.base}M${mx - 12} ${G.top}h24M${mx - 12} ${G.base}h24"/>
<text transform="translate(${mx + 30} ${(G.top + G.base) / 2 + 60}) rotate(90)" text-anchor="middle">${esc('길이 1.17W')}</text></g><text x="${G.x0 + 90}" y="${my + 54}" text-anchor="end">${esc('손바닥 폭 W = 1.00')}</text></g>`;
  s += `<g class="hero-lbl">${label(228, 660, 'end', '감정선 0.77W', 'heart', G.lines.heart[0])}${label(228, 800, 'end', '두뇌선 27°', 'head', G.lines.head[4])}${label(692, 1032, 'start', '생명선 0.38W', 'life', G.lines.life[7])}</g></svg>`;
  $('#hero-fig').insertAdjacentHTML('beforeend', s);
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
    const fs = Math.max(12, Math.round(view.w / 34)); g.font = `700 ${fs}px "IBM Plex Sans KR",sans-serif`; const nm = lname(t), tw = g.measureText(nm).width;
    const lx = clamp(e[0] + 8, 2, view.w - tw - 12), ly = clamp(e[1] - 10, 14, view.h - 6);
    g.fillStyle = 'rgba(17,17,17,.78)'; g.beginPath(); g.roundRect(lx - 4, ly - fs - 1, tw + 8, fs + 6, 4); g.fill(); g.fillStyle = '#fff'; g.fillText(nm, lx, ly);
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
`;
  $('#report2').innerHTML = `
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
  ${MOVIE_ON ? `<div class="band">${movieHTML(M, data)}</div>` : ''}
  <div class="band"><div class="method"><b>이 리포트를 만드는 방법</b><p>사진에서 손 영역과 손바닥 좌표계를 잡고, 주름 강조 필터로 선을 추적한 뒤 사용자가 확인한 선만 측정합니다. 해석은 전통 수상학의 해석 원리를 옮긴 규칙표를 측정값에 그대로 적용한 것입니다. 성별에 따라 손을 고르는 전통 방식(남좌여우) 대신, 주로 쓰는 손을 지금의 모습으로 보는 현대 수상학의 기준을 따릅니다. 통계로 검증된 예측이 아니며, 같은 손금에는 언제나 같은 해석이 나옵니다.</p><p>수명, 질병, 사고처럼 단정적인 예언은 어떤 설정에서도 하지 않습니다. 자기 성찰과 재미를 위한 참고 자료로 봐 주세요.</p></div></div>`;
  for (const d of document.querySelectorAll('details.area')) d.addEventListener('toggle', () => { S.openAreas = new Set([...document.querySelectorAll('details.area[open]')].map(x => x.dataset.a)); });
  for (const a of document.querySelectorAll('a.ab')) a.addEventListener('click', e => { e.preventDefault(); const d = document.querySelector(a.getAttribute('href')); if (d) { d.open = true; d.scrollIntoView({behavior:'smooth', block:'start'}); } });
  S.movie = MOVIE_ON ? M : null;
  if (MOVIE_ON) $('#b-insta').onclick = () => makeInsta(data, M);
  adsInit(); setTimeout(() => { adsFill('ad-top'); adsFill('ad-result'); }, 300);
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
    log:'첫사랑의 기억을 품은 채 집을 짓듯 인생을 설계한 사람', acts:['서툰 첫 마음을 오래 간직하는 시기', '차근차근 내 인생의 설계도를 그리는 시기', '지난 기억을 정리하고 새로 짓는 시기']},
  {id:"gwoemul", actor:"송강호", name:"박강두", film:"괴물", y:2006, w:[-0.3, 0.2, -0.2, 1.0, 0.7, 0.6], f:{"heart.curve": "curved"}, log:"늘 졸던 매점 아저씨가 딸을 찾으려고 괴물에게 맞선 이야기", acts:["어수룩해 보여도 마음만은 따뜻한 시기", "가족을 지키려고 누구보다 용감해지는 시기", "지켜 낸 사람과 소박한 일상을 누리는 시기"]},
  {id:"goni", actor:"조승우", name:"고니", film:"타짜", y:2006, w:[0.8, 0.6, 0.9, 0.2, 0.4, 0.9], f:{"head.slope": "straight", "fate.present": "yes"}, log:"손재주와 배짱 하나로 판의 정점에 오른 승부사", acts:["빠르게 실력을 익히며 세상을 배우는 시기", "큰 판에서 승부를 걸며 이름을 알리는 시기", "욕심을 내려놓을 때를 아는 시기"]},
  {id:"hanna", actor:"김아중", name:"강한나", film:"미녀는 괴로워", y:2006, w:[0.2, 0.7, 0.2, 0.8, 0.3, 1.0], f:{"heart.curve": "curved"}, log:"노래 실력을 숨기던 사람이 무대 위에서 자기 목소리를 찾은 이야기", acts:["재능을 가진 채 그늘에서 기회를 기다리는 시기", "모습을 바꾸고 새 무대에 서는 시기", "있는 그대로의 나로 사랑받는 시기"]},
  {id:"taegu", actor:"송강호", name:"윤태구", film:"좋은 놈, 나쁜 놈, 이상한 놈", y:2008, w:[0.3, 0.4, 0.8, 0.1, 0.8, 1.0], f:{"life.sweep": "wide"}, log:"넉살 하나로 거친 벌판을 누비며 보물을 좇은 풍운아", acts:["떠돌며 생존 감각을 키우는 시기", "큰 기회를 쫓아 거침없이 달리는 시기", "모은 것보다 지나온 길이 재산이 되는 시기"]},
  {id:"heontae", actor:"하정우", name:"차헌태", film:"국가대표", y:2009, w:[0.0, 0.7, 0.2, 0.6, 1.0, 0.7], f:{"life.len": "long"}, log:"오합지졸 팀과 함께 불가능해 보이던 하늘을 난 사람", acts:["자리를 찾지 못해 이리저리 부딪히는 시기", "동료들과 한 팀이 되어 도약하는 시기", "함께 이룬 기억이 평생 힘이 되는 시기"]},
  {id:"mansik", actor:"설경구", name:"최만식", film:"해운대", y:2009, w:[-0.2, 0.4, 0.1, 1.0, 0.8, 0.5], f:{"heart.len": "long"}, log:"무뚝뚝하지만 큰 파도 앞에서 사랑하는 사람을 끝까지 지킨 사람", acts:["상처를 안고 묵묵히 일하는 시기", "서툴러도 마음을 표현해 보는 시기", "위기 속에서 진심이 드러나는 시기"]},
  {id:"sooji", actor:"김하늘", name:"안수지", film:"7급 공무원", y:2009, w:[0.6, 0.9, 0.3, 0.6, 0.7, 0.6], f:{"head.slope": "straight"}, log:"평범한 직장인인 척 비밀 임무를 척척 해내는 프로", acts:["정체를 숨기고 실력을 쌓는 시기", "일과 사랑을 동시에 지켜 내는 시기", "숨김없이 함께할 사람을 찾는 시기"]},
  {id:"taesik", actor:"원빈", name:"차태식", film:"아저씨", y:2010, w:[0.5, 0.6, -0.2, 0.7, 1.0, 0.4], f:{"head.len": "long", "heart.curve": "straight"}, log:"세상과 담을 쌓았던 사람이 한 아이를 위해 다시 세상으로 나온 이야기", acts:["조용히 상처를 숨기고 사는 시기", "소중한 사람을 위해 모든 걸 거는 시기", "닫았던 마음을 다시 여는 시기"]},
  {id:"nami2", actor:"박해일", name:"남이", film:"최종병기 활", y:2011, w:[0.6, 0.5, -0.1, 0.8, 1.0, 0.8], f:{"life.sweep": "wide"}, log:"활 하나로 하나뿐인 가족을 되찾으러 떠난 사람", acts:["홀로 실력을 갈고닦는 시기", "소중한 사람을 위해 먼 길을 달리는 시기", "지켜 낸 인연과 새 삶을 여는 시기"]},
  {id:"wandeuk", actor:"유아인", name:"도완득", film:"완득이", y:2011, w:[0.0, 0.5, -0.2, 0.7, 0.9, 0.8], f:{"fate.present": "no"}, log:"삐딱하던 청춘이 좋은 어른을 만나 자기 길을 찾은 이야기", acts:["세상이 못마땅해 반항하는 시기", "나를 믿어 주는 사람 덕에 방향을 잡는 시기", "땀 흘려 얻은 자신감으로 서는 시기"]},
  {id:"macao", actor:"김윤석", name:"마카오 박", film:"도둑들", y:2012, w:[0.9, 0.8, 0.9, 0.3, 0.4, 0.7], f:{"head.slope": "straight", "head.len": "long"}, log:"여러 수를 미리 읽고 큰 판을 설계하는 전략가", acts:["사람과 판을 읽는 법을 익히는 시기", "큰 계획을 세워 실행에 옮기는 시기", "이득보다 지킬 것을 고르는 시기"]},
  {id:"cheolsu", actor:"송중기", name:"철수", film:"늑대소년", y:2012, w:[-0.4, 0.0, -0.3, 1.0, 0.6, 0.3], f:{"heart.curve": "curved", "heart.len": "long"}, log:"말 대신 기다림으로 사랑을 지킨 순수한 존재", acts:["세상을 처음 배우는 시기", "한 사람을 위해 모든 걸 바치는 시기", "오래 품은 약속을 끝까지 지키는 시기"]},
  {id:"jungin", actor:"임수정", name:"연정인", film:"내 아내의 모든 것", y:2012, w:[0.8, 0.4, 0.1, 0.6, 0.3, 0.4], f:{"head.slope": "steep"}, log:"날카로운 말 속에 누구보다 섬세한 마음을 숨긴 사람", acts:["생각이 많고 기준이 높은 시기", "오해를 넘어 진짜 마음을 나누는 시기", "있는 그대로 이해받는 편안함을 얻는 시기"]},
  {id:"naegyeong", actor:"송강호", name:"김내경", film:"관상", y:2013, w:[0.9, 0.6, 0.5, 0.4, 0.2, 0.8], f:{"head.len": "long"}, log:"얼굴을 보면 사람의 앞날이 보이던 천재 관상가", acts:["재능을 숨긴 채 조용히 지내는 시기", "재능이 알려져 큰 판에 불려 나가는 시기", "흐름을 읽는 눈으로 물러설 때를 아는 시기"]},
  {id:"ryuhwan", actor:"김수현", name:"원류환", film:"은밀하게 위대하게", y:2013, w:[0.6, 0.8, -0.1, 0.7, 0.9, 0.6], f:{"life.len": "long"}, log:"바보인 척 동네에 숨어 지낸 엘리트 요원", acts:["혹독하게 실력을 단련하는 시기", "정체를 숨긴 채 평범함 속에서 정을 배우는 시기", "정든 사람들을 위해 진짜 모습을 드러내는 시기"]},
  {id:"jaseong", actor:"이정재", name:"이자성", film:"신세계", y:2013, w:[0.9, 0.7, 0.8, -0.2, 0.5, 0.9], f:{"head.slope": "straight"}, log:"두 세계 사이에서 끝내 자기 자리를 만든 사람", acts:["위험한 임무를 맡아 버티는 시기", "어느 편에 설지 선택해야 하는 시기", "스스로 판의 주인이 되는 시기"]},
  {id:"sunsin", actor:"최민식", name:"이순신", film:"명량", y:2014, w:[0.9, 0.9, 0.1, 0.3, 0.9, 0.4], f:{"head.slope": "straight", "life.len": "long"}, log:"열두 척으로 거대한 적에 맞선 흔들림 없는 리더", acts:["원칙을 지키며 묵묵히 실력을 쌓는 시기", "불리한 판에서도 물러서지 않는 시기", "남긴 결단이 오래 기억되는 시기"]},
  {id:"sajeong", actor:"김남길", name:"장사정", film:"해적: 바다로 간 산적", y:2014, w:[-0.1, 0.4, 0.7, 0.5, 0.9, 1.0], f:{"life.sweep": "wide"}, log:"산을 떠나 바다로 뛰어든 유쾌한 산적 두목", acts:["무리를 이끌며 자유롭게 사는 시기", "낯선 바다에서 큰 보물을 좇는 시기", "모험을 함께한 사람들과 웃는 시기"]},
  {id:"geonsu", actor:"이선균", name:"고건수", film:"끝까지 간다", y:2014, w:[0.6, 0.6, 0.2, 0.2, 0.9, 0.8], f:{"life.clarity": "deep"}, log:"꼬일 대로 꼬인 하루를 끝까지 버텨 빠져나온 사람", acts:["작은 실수가 일을 키우는 시기", "위기를 하나씩 수습하며 버티는 시기", "끝까지 간 사람만 얻는 반전을 맞는 시기"]},
  {id:"okyun", actor:"전지현", name:"안옥윤", film:"암살", y:2015, w:[0.7, 0.9, -0.2, 0.3, 0.9, 0.7], f:{"head.slope": "straight", "fate.present": "yes"}, log:"신념 하나로 목숨을 건 작전에 나선 명사수", acts:["흔들림 없이 실력을 다지는 시기", "큰 임무를 맡아 앞장서는 시기", "지켜 온 뜻을 끝까지 완수하는 시기"]},
  {id:"sado", actor:"유아인", name:"사도", film:"사도", y:2015, w:[0.5, 0.2, -0.3, 0.6, 0.4, 0.6], f:{"head.slope": "steep", "heart.curve": "curved"}, log:"인정받고 싶었던 마음과 엇갈린 기대 사이에서 흔들린 사람", acts:["큰 기대 속에서 자라는 시기", "인정받고 싶은 마음이 커지는 시기", "내 마음을 이해해 줄 사람을 찾는 시기"]},
  {id:"sanggu", actor:"이병헌", name:"안상구", film:"내부자들", y:2015, w:[0.6, 0.7, 0.6, 0.1, 0.8, 0.9], f:{"life.clarity": "deep"}, log:"모든 걸 잃고도 끝까지 판을 뒤집은 사람", acts:["큰손들 곁에서 일하며 세상을 배우는 시기", "밑바닥까지 떨어져 이를 악무는 시기", "오래 준비한 반격으로 판을 뒤집는 시기"]},
  {id:"hongkil", actor:"황정민", name:"엄홍길", film:"히말라야", y:2015, w:[0.3, 0.8, -0.2, 0.9, 1.0, 0.6], f:{"life.len": "long"}, log:"정상보다 동료를 먼저 생각한 산악 대장", acts:["한계를 시험하며 체력을 쌓는 시기", "동료들과 함께 큰 산을 오르는 시기", "이름보다 의리를 남기는 시기"]},
  {id:"chiho", actor:"김우빈", name:"치호", film:"스물", y:2015, w:[-0.2, 0.0, 0.3, 0.9, 0.5, 0.6], f:{"heart.curve": "curved"}, log:"뭘 해도 즐거운 스무 살, 친구들과 청춘을 통과한 사람", acts:["친구들과 철없이 웃는 시기", "하고 싶은 걸 찾아 헤매는 시기", "같이 웃던 친구가 평생 재산이 되는 시기"]},
  {id:"chiwon", actor:"강동원", name:"한치원", film:"검사외전", y:2016, w:[0.7, 0.6, 0.6, 0.5, 0.4, 0.8], f:{"sun.present": "yes"}, log:"말솜씨와 넉살로 위기를 기회로 바꾼 사기꾼", acts:["말재주로 세상을 헤쳐 나가는 시기", "뜻밖의 동업으로 큰일을 해내는 시기", "재치가 진짜 실력으로 인정받는 시기"]},
  {id:"jungsu", actor:"하정우", name:"이정수", film:"터널", y:2016, w:[0.4, 0.4, 0.1, 0.8, 1.0, 0.3], f:{"life.len": "long"}, log:"무너진 터널 안에서 유머와 끈기로 버틴 평범한 가장", acts:["평범하게 가족을 위해 일하는 시기", "갑자기 닥친 고립을 버텨 내는 시기", "버틴 시간만큼 단단해진 일상을 되찾는 시기"]},
  {id:"hyungwook", actor:"유해진", name:"형욱", film:"럭키", y:2016, w:[0.2, 0.8, 0.4, 0.7, 0.6, 1.0], f:{"heart.curve": "curved"}, log:"기억을 잃고 전혀 다른 삶을 살며 진짜 나를 찾은 사람", acts:["정해진 역할대로 사는 시기", "전혀 다른 삶에서 새 재능을 발견하는 시기", "두 삶을 지나 진짜 원하는 걸 아는 시기"]},
  {id:"jeongchul", actor:"송강호", name:"이정출", film:"밀정", y:2016, w:[0.8, 0.6, 0.4, 0.2, 0.4, 1.0], f:{"head.slope": "gentle"}, log:"어느 편에 설지 끝까지 고민하다 자기 답을 찾은 사람", acts:["현실에 맞춰 자리를 지키는 시기", "두 길 사이에서 갈등하는 시기", "스스로 고른 편에 끝까지 서는 시기"]},
  {id:"cheolryeong", actor:"현빈", name:"림철령", film:"공조", y:2017, w:[0.6, 0.9, 0.1, 0.4, 1.0, 0.7], f:{"head.slope": "straight", "life.len": "long"}, log:"말보다 행동이 빠른 원칙주의 형사", acts:["흔들림 없이 실력을 다지는 시기", "낯선 곳에서 뜻밖의 파트너와 일하는 시기", "함께한 사람과 진짜 신뢰를 쌓는 시기"]},
  {id:"gijun", actor:"박서준", name:"기준", film:"청년경찰", y:2017, w:[-0.1, 0.6, 0.0, 0.8, 0.9, 0.7], f:{"heart.curve": "curved"}, log:"어설퍼도 의리와 열정으로 사건을 해결한 신참", acts:["친구와 함께 꿈을 향해 달리는 시기", "부딪치며 배우고 성장하는 시기", "함께 쌓은 우정이 실력이 되는 시기"]},
  {id:"seunghee", actor:"박보영", name:"환승희", film:"너의 결혼식", y:2018, w:[0.3, 0.6, 0.2, 1.0, 0.4, 0.8], f:{"heart.end": "between"}, log:"엇갈리는 타이밍 속에서도 자기 길을 씩씩하게 걸은 사람", acts:["설레는 첫 만남이 찾아오는 시기", "일과 사랑의 타이밍이 엇갈리는 시기", "추억을 품고 내 삶을 단단히 꾸리는 시기"]},
  {id:"woojin", actor:"소지섭", name:"우진", film:"지금 만나러 갑니다", y:2018, w:[-0.1, 0.2, 0.0, 1.0, 0.3, 0.4], f:{"heart.len": "long"}, log:"서툴지만 한결같은 사랑으로 가족을 지킨 사람", acts:["조심스럽게 마음을 키워 가는 시기", "가족과 함께 소박한 행복을 쌓는 시기", "함께한 기억을 품고 다정하게 사는 시기"]},
  {id:"joha", actor:"이병헌", name:"김조하", film:"그것만이 내 세상", y:2018, w:[0.0, 0.4, 0.1, 0.9, 0.8, 0.6], f:{"heart.curve": "curved"}, log:"한물간 복서가 동생과 함께 다시 가족이 되어 가는 이야기", acts:["홀로 거칠게 버티는 시기", "뜻밖의 가족과 다시 엮이는 시기", "서로의 세상이 되어 주는 시기"]},
  {id:"sunho", actor:"정우성", name:"양순호", film:"증인", y:2019, w:[0.7, 0.7, 0.4, 0.8, 0.3, 0.6], f:{"head.slope": "gentle"}, log:"이기는 것보다 좋은 사람으로 남는 길을 택한 변호사", acts:["이상과 현실 사이에서 타협하는 시기", "한 사람과의 만남으로 마음이 바뀌는 시기", "좋은 사람으로 사는 길을 고르는 시기"]},
  {id:"inchang", actor:"하정우", name:"조인창", film:"백두산", y:2019, w:[0.5, 0.8, 0.0, 0.5, 0.9, 0.8], f:{"life.sweep": "wide"}, log:"얼떨결에 큰 임무를 맡아 끝까지 해낸 사람", acts:["맡은 일을 성실히 하는 시기", "준비 없이 큰 임무에 뛰어드는 시기", "해낸 경험이 자신감이 되는 시기"]},
  {id:"pansu", actor:"유해진", name:"김판수", film:"말모이", y:2019, w:[-0.2, 0.7, 0.2, 0.9, 0.7, 0.6], f:{"heart.curve": "curved"}, log:"글을 몰랐던 사람이 우리말을 지키는 일에 함께한 이야기", acts:["먹고살기 바빠 배움을 미루는 시기", "좋은 사람들과 뜻깊은 일을 배우는 시기", "내가 지킨 것이 남에게 이어지는 시기"]},
  {id:"ilhyun", actor:"류준열", name:"조일현", film:"돈", y:2019, w:[0.7, 0.9, 1.0, 0.1, 0.6, 0.8], f:{"fate.present": "yes"}, log:"부자가 되겠다는 꿈 하나로 여의도에 뛰어든 신입", acts:["성공을 꿈꾸며 바닥부터 시작하는 시기", "큰돈이 오가는 판에서 빠르게 성장하는 시기", "돈보다 지킬 것을 고르는 시기"]},
  {id:"taekil", actor:"박정민", name:"택일", film:"시동", y:2019, w:[-0.3, 0.4, 0.2, 0.6, 0.7, 1.0], f:{"fate.present": "no"}, log:"무작정 집을 나와 세상 밖에서 진짜 어른을 배운 청춘", acts:["무작정 뛰쳐나가 부딪히는 시기", "뜻밖의 사람들에게 일과 정을 배우는 시기", "돌아갈 곳의 소중함을 아는 시기"]},
  {id:"jeongseok", actor:"강동원", name:"정석", film:"반도", y:2020, w:[0.6, 0.6, 0.2, 0.6, 1.0, 0.9], f:{"life.sweep": "wide"}, log:"폐허가 된 곳으로 돌아가 다시 사람을 구한 사람", acts:["큰 상실을 안고 떠나는 시기", "다시 위험 속으로 돌아가는 시기", "사람을 구하며 스스로도 구원받는 시기"]},
  {id:"sinseong", actor:"김윤석", name:"한신성", film:"모가디슈", y:2021, w:[0.8, 0.8, 0.1, 0.6, 0.6, 0.8], f:{"head.slope": "straight"}, log:"낯선 땅에서 사람들을 이끌고 탈출로를 연 외교관", acts:["자리를 지키며 묵묵히 일하는 시기", "위기 속에서 사람들을 이끄는 시기", "함께 살아남은 사람들과 길을 여는 시기"]},
  {id:"haejun", actor:"박해일", name:"장해준", film:"헤어질 결심", y:2022, w:[0.9, 0.8, 0.2, 0.6, -0.1, 0.4], f:{"head.slope": "steep", "head.len": "long"}, log:"꼼꼼하고 예민한 눈으로 사건과 마음을 끝까지 들여다본 형사", acts:["원칙대로 꼼꼼하게 일하는 시기", "예상 못 한 감정에 흔들리는 시기", "오래 남는 기억을 품고 사는 시기"]},
  {id:"gyeongsu", actor:"류준열", name:"경수", film:"올빼미", y:2022, w:[0.7, 0.6, 0.0, 0.4, 0.5, 0.8], f:{"head.slope": "gentle"}, log:"남들이 못 보는 것을 보고도 끝까지 진실을 말한 사람", acts:["남다른 감각을 숨기고 지내는 시기", "우연히 본 진실 앞에서 선택하는 시기", "용기 낸 진실이 길을 여는 시기"]},
  {id:"chunja", actor:"김혜수", name:"조춘자", film:"밀수", y:2023, w:[0.6, 0.7, 0.9, 0.4, 0.8, 0.9], f:{"fate.present": "yes"}, log:"바다 위에서 배짱과 수완으로 판을 주도한 사람", acts:["바다에서 생존 감각을 키우는 시기", "큰돈이 오가는 판에 뛰어드는 시기", "내 사람들과 판을 마무리하는 시기"]},
  {id:"taesin", actor:"정우성", name:"이태신", film:"서울의 봄", y:2023, w:[0.8, 0.9, -0.1, 0.2, 0.8, 0.3], f:{"head.slope": "straight"}, log:"모두가 흔들릴 때 끝까지 원칙을 지킨 사람", acts:["원칙을 몸에 새기는 시기", "큰 압박 속에서도 물러서지 않는 시기", "지킨 원칙이 사람들 기억에 남는 시기"]},
  {id:"jeongyeol", actor:"강하늘", name:"정열", film:"30일", y:2023, w:[0.4, 0.3, 0.1, 1.0, 0.5, 0.7], f:{"heart.curve": "curved"}, log:"헤어지기 직전 기억을 잃고 사랑을 다시 시작한 사람", acts:["불꽃처럼 사랑에 빠지는 시기", "사소한 다툼으로 멀어지는 시기", "처음 마음을 다시 찾는 시기"]},
  {id:"hwarim", actor:"김고은", name:"이화림", film:"파묘", y:2024, w:[0.8, 0.9, 0.7, 0.2, 0.6, 0.7], f:{"head.len": "long"}, log:"눈에 보이지 않는 것을 읽어 내는 젊은 무속인", acts:["남다른 감각을 일찍 깨닫는 시기", "실력으로 큰 의뢰를 맡는 시기", "감각과 경험이 깊은 통찰이 되는 시기"]},
  {id:"jeongwoo", actor:"조정석", name:"한정우", film:"파일럿", y:2024, w:[0.3, 0.9, 0.5, 0.6, 0.6, 1.0], f:{"sun.present": "yes"}, log:"모든 걸 잃은 스타 기장이 전혀 다른 모습으로 다시 하늘에 오른 이야기", acts:["잘나가며 주목받는 시기", "한순간에 추락해 다시 시작하는 시기", "낮은 곳에서 배운 것으로 더 높이 나는 시기"]},
  {id:"dongju", actor:"강하늘", name:"윤동주", film:"동주", y:2016, w:[1.0, 0.4, -0.4, 0.6, 0.0, 0.3], f:{"head.slope": "steep", "head.len": "long"}, log:"부끄럼 없는 삶을 바라며 조용히 시를 쓴 청년", acts:["책과 글 속에서 생각을 키우는 시기", "시대의 무게 속에서 자기 목소리를 지키는 시기", "남긴 글이 오래 사람들 마음에 남는 시기"]},
  {id:"minwoo", actor:"김상경", name:"민우", film:"화려한 휴가", y:2007, w:[0.2, 0.4, 0.0, 0.9, 0.8, 0.7], f:{"heart.curve": "curved"}, log:"평범한 택시기사가 이웃을 지키려고 용기를 낸 이야기", acts:["소박한 일상과 첫사랑을 키우는 시기", "이웃을 위해 두려움을 넘는 시기", "지켜 낸 마음이 오래 기억되는 시기"]},
  {id:"sinae", actor:"전도연", name:"이신애", film:"밀양", y:2007, w:[0.5, 0.3, 0.0, 0.7, 0.2, 0.9], f:{"head.slope": "steep"}, log:"낯선 도시에서 새 삶을 시작하며 마음의 답을 찾아간 사람", acts:["새 출발을 꿈꾸며 떠나는 시기", "큰 흔들림 속에서 답을 찾는 시기", "스스로를 다독이며 다시 서는 시기"]},
  {id:"misook", actor:"문소리", name:"한미숙", film:"우리 생애 최고의 순간", y:2008, w:[0.1, 0.8, -0.1, 0.7, 1.0, 0.4], f:{"life.len": "long"}, log:"다시 코트에 선 베테랑이 동료들과 끝까지 뛴 이야기", acts:["운동으로 젊음을 불태우는 시기", "생활에 쫓기면서도 다시 도전하는 시기", "함께 땀 흘린 동료가 재산이 되는 시기"]},
  {id:"misook2", actor:"공효진", name:"양미숙", film:"미쓰 홍당무", y:2008, w:[0.5, 0.5, -0.1, 0.7, 0.5, 0.6], f:{"heart.end": "between"}, log:"얼굴이 빨개져도 자기 마음에 끝까지 솔직했던 사람", acts:["남들 눈치에 쉽게 얼굴이 붉어지는 시기", "엉뚱해도 내 마음대로 밀고 나가는 시기", "솔직함이 매력이 되는 시기"]},
  {id:"suni", actor:"수애", name:"순이", film:"님은 먼곳에", y:2008, w:[0.2, 0.6, 0.1, 0.9, 0.7, 1.0], f:{"life.sweep": "wide"}, log:"남편을 찾아 전쟁터 한복판까지 노래하며 간 사람", acts:["조용히 참고 지내는 시기", "큰 결심으로 먼 길을 떠나는 시기", "스스로 강해진 나를 발견하는 시기"]},
  {id:"mother", actor:"김혜자", name:"엄마", film:"마더", y:2009, w:[0.4, 0.4, 0.0, 1.0, 0.6, 0.5], f:{"heart.len": "long"}, log:"아들을 위해서라면 무엇이든 하는 집념의 엄마", acts:["자식을 위해 모든 걸 쏟는 시기", "아무도 믿지 않을 때 홀로 진실을 쫓는 시기", "품었던 짐을 내려놓는 법을 배우는 시기"]},
  {id:"dongcheol", actor:"박중훈", name:"동철", film:"내 깡패 같은 애인", y:2010, w:[-0.3, 0.2, -0.2, 0.9, 0.7, 0.4], f:{"heart.curve": "curved"}, log:"겉은 거칠어도 옆집 청춘의 꿈을 묵묵히 응원한 사람", acts:["센 척하며 버티는 시기", "뜻밖의 이웃에게 마음이 가는 시기", "누군가의 든든한 응원군이 되는 시기"]},
  {id:"byeonghun", actor:"엄태웅", name:"병훈", film:"시라노; 연애조작단", y:2010, w:[0.7, 0.7, 0.4, 0.8, 0.2, 0.4], f:{"head.slope": "gentle"}, log:"남의 사랑은 척척 이어 주면서 자기 사랑엔 서툰 연애 설계자", acts:["남의 마음을 읽는 법을 익히는 시기", "일과 내 마음이 엇갈리는 시기", "내 진심을 직접 말하는 용기를 내는 시기"]},
  {id:"haeguk", actor:"박해일", name:"유해국", film:"이끼", y:2010, w:[0.8, 0.4, 0.0, 0.2, 0.6, 0.7], f:{"head.len": "long"}, log:"낯선 마을의 비밀을 끈질기게 파고든 사람", acts:["아버지의 그늘에서 멀어져 사는 시기", "낯선 곳에서 숨은 진실을 캐는 시기", "알아낸 진실로 마음을 정리하는 시기"]},
  {id:"hangyu", actor:"송강호", name:"이한규", film:"의형제", y:2010, w:[0.5, 0.6, 0.5, 0.7, 0.6, 0.6], f:{"heart.curve": "curved"}, log:"적이었던 사람과 끝내 형제가 된 넉살 좋은 해결사", acts:["생계를 위해 이것저것 해 보는 시기", "뜻밖의 동업자와 정이 드는 시기", "미움 대신 의리를 고르는 시기"]},
  {id:"jeonghye", actor:"김윤진", name:"홍정혜", film:"하모니", y:2010, w:[0.3, 0.6, 0.0, 1.0, 0.5, 0.5], f:{"heart.len": "long"}, log:"마음이 무너진 곳에서 합창으로 서로를 일으킨 사람", acts:["큰 아픔을 안고 견디는 시기", "노래로 사람들과 마음을 나누는 시기", "함께 만든 화음이 위로가 되는 시기"]},
  {id:"cheolgi", actor:"황정민", name:"최철기", film:"부당거래", y:2010, w:[0.7, 0.9, 0.6, 0.0, 0.7, 0.6], f:{"head.slope": "straight"}, log:"성과를 위해 위험한 거래에 발을 들인 형사", acts:["실력으로 인정받으려 애쓰는 시기", "성과와 원칙 사이에서 줄타기하는 시기", "무엇을 지켜야 하는지 깨닫는 시기"]},
  {id:"sua", actor:"김하늘", name:"민수아", film:"블라인드", y:2011, w:[0.8, 0.5, 0.0, 0.4, 0.6, 0.7], f:{"head.len": "long"}, log:"눈 대신 감각과 기억으로 진실을 쫓은 사람", acts:["큰 상실 뒤 다시 일어서는 시기", "남다른 감각으로 위기를 헤쳐 나가는 시기", "새로운 방식으로 세상을 보는 시기"]},
  {id:"junsik", actor:"장동건", name:"김준식", film:"마이 웨이", y:2011, w:[0.2, 0.7, 0.0, 0.5, 1.0, 1.0], f:{"life.len": "long"}, log:"달리기 하나로 대륙을 가로지른 사람", acts:["꿈을 품고 달리는 시기", "원치 않는 먼 길을 버텨 내는 시기", "끝까지 달려 꿈을 지키는 시기"]},
  {id:"jeonghwa", actor:"엄정화", name:"정화", film:"댄싱퀸", y:2012, w:[0.2, 0.7, 0.3, 0.8, 0.8, 0.9], f:{"sun.present": "yes"}, log:"평범한 주부가 숨겨 둔 춤과 노래의 꿈을 다시 꺼낸 이야기", acts:["재능을 품고 꿈을 꾸던 시기", "가족을 챙기느라 꿈을 미뤄 둔 시기", "늦게라도 무대에서 빛나는 시기"]},
  {id:"jaehyuk", actor:"김명민", name:"재혁", film:"연가시", y:2012, w:[0.6, 0.7, 0.5, 0.9, 0.8, 0.5], f:{"head.slope": "straight"}, log:"가족을 살리려고 위기의 도시를 뛰어다닌 가장", acts:["일에 쫓기며 바쁘게 사는 시기", "위기 속에서 가족을 위해 달리는 시기", "가족의 소중함을 다시 아는 시기"]},
  {id:"jongseong", actor:"하정우", name:"표종성", film:"베를린", y:2013, w:[0.7, 0.9, 0.0, 0.6, 1.0, 0.8], f:{"life.clarity": "deep"}, log:"모두에게 쫓기면서도 끝까지 아내를 지킨 요원", acts:["최고의 실력으로 인정받는 시기", "믿었던 곳에서 등을 돌리는 위기를 겪는 시기", "홀로 새 길을 개척하는 시기"]},
  {id:"yunju", actor:"한효주", name:"하윤주", film:"감시자들", y:2013, w:[0.9, 0.8, 0.0, 0.4, 0.6, 0.5], f:{"head.len": "long"}, log:"한 번 본 것은 놓치지 않는 기억력의 신참 감시자", acts:["남다른 기억력을 갈고닦는 시기", "현장에서 실력을 증명하는 시기", "믿을 만한 팀의 핵심이 되는 시기"]},
  {id:"seongsu", actor:"손현주", name:"성수", film:"숨바꼭질", y:2013, w:[0.6, 0.6, 0.6, 0.8, 0.5, 0.4], f:{"head.slope": "steep"}, log:"꼼꼼하고 예민한 성격으로 가족을 지켜 낸 가장", acts:["안정을 위해 열심히 쌓는 시기", "불안을 이겨 내며 가족을 지키는 시기", "걱정을 내려놓고 편안해지는 시기"]},
  {id:"donghun", actor:"설경구", name:"동훈", film:"소원", y:2013, w:[0.0, 0.4, 0.0, 1.0, 0.6, 0.4], f:{"heart.len": "long"}, log:"딸의 웃음을 되찾으려고 무엇이든 한 아빠", acts:["평범하게 가족을 위해 일하는 시기", "큰 시련 속에서 가족을 붙드는 시기", "다시 찾은 웃음을 지키는 시기"]},
  {id:"jigu", actor:"장혁", name:"강지구", film:"감기", y:2013, w:[0.3, 0.8, 0.0, 0.8, 0.9, 0.5], f:{"life.len": "long"}, log:"위기의 도시에서 몸을 아끼지 않고 사람을 구한 구조대원", acts:["몸으로 부딪히며 일을 배우는 시기", "위기 속에서 남을 먼저 구하는 시기", "지킨 사람들과 새 인연을 맺는 시기"]},
  {id:"jeongjo", actor:"현빈", name:"정조", film:"역린", y:2014, w:[0.9, 0.8, 0.3, 0.3, 0.8, 0.6], f:{"head.slope": "straight"}, log:"위협 속에서도 몸과 마음을 단련하며 왕의 자리를 지킨 사람", acts:["조심스럽게 힘을 기르는 시기", "사방의 위협을 견디며 자리를 지키는 시기", "뜻을 세워 나라를 바꾸는 시기"]},
  {id:"dochi", actor:"하정우", name:"도치", film:"군도: 민란의 시대", y:2014, w:[-0.2, 0.6, 0.2, 0.6, 1.0, 0.9], f:{"life.sweep": "wide"}, log:"백정에서 의적이 되어 칼을 든 사람", acts:["억울한 일을 겪으며 버티는 시기", "동료들과 함께 세상에 맞서는 시기", "자기 이름으로 살아가는 시기"]},
  {id:"daegil", actor:"최승현", name:"함대길", film:"타짜: 신의 손", y:2014, w:[0.5, 0.5, 0.9, 0.6, 0.6, 0.9], f:{"fate.present": "yes"}, log:"타고난 손기술로 큰 판을 오간 청춘", acts:["재능을 일찍 발견하는 시기", "큰 판에서 오르내림을 겪는 시기", "욕심과 사람 사이에서 답을 찾는 시기"]},
  {id:"gilyong", actor:"김윤석", name:"공길용", film:"극비수사", y:2015, w:[0.8, 0.9, 0.0, 0.7, 0.7, 0.4], f:{"head.slope": "straight"}, log:"남들이 믿지 않는 방법도 끝까지 붙잡아 아이를 찾은 형사", acts:["꾸준히 현장을 지키는 시기", "끝까지 믿고 밀어붙이는 시기", "드러나지 않아도 해낸 일에 만족하는 시기"]},
  {id:"isu", actor:"한효주", name:"이수", film:"뷰티 인사이드", y:2015, w:[0.5, 0.6, 0.2, 1.0, 0.3, 0.6], f:{"heart.curve": "curved"}, log:"매일 모습이 바뀌는 사람을 마음으로 알아본 사람", acts:["차분하게 내 일을 꾸리는 시기", "특별한 사랑 앞에서 고민하는 시기", "겉모습보다 마음을 믿는 시기"]},
  {id:"choibuje", actor:"강동원", name:"최부제", film:"검은 사제들", y:2015, w:[0.6, 0.7, -0.2, 0.5, 0.6, 0.8], f:{"head.slope": "steep"}, log:"두려움을 이겨 내고 끝까지 의식을 지켜 낸 젊은 사제", acts:["두려움을 품은 채 배우는 시기", "위험한 일을 맡아 끝까지 버티는 시기", "두려움을 넘어선 자신을 만나는 시기"]},
  {id:"deokhye", actor:"손예진", name:"덕혜옹주", film:"덕혜옹주", y:2016, w:[0.4, 0.3, 0.2, 0.8, 0.2, 0.9], f:{"heart.len": "long"}, log:"먼 타국에서도 고향으로 돌아갈 날을 놓지 않은 사람", acts:["사랑받으며 자라는 시기", "먼 곳에서 그리움을 견디는 시기", "오래 기다린 귀향을 이루는 시기"]},
  {id:"jaemyeong", actor:"강동원", name:"김재명", film:"마스터", y:2016, w:[0.8, 0.9, 0.5, 0.3, 0.8, 0.7], f:{"head.slope": "straight"}, log:"거대한 사기꾼을 끝까지 쫓은 집념의 수사관", acts:["원칙을 세우고 실력을 쌓는 시기", "거대한 상대를 끈질기게 쫓는 시기", "정의가 결실을 맺는 시기"]},
  {id:"juyeon", actor:"김혜수", name:"고주연", film:"굿바이 싱글", y:2016, w:[0.2, 0.7, 0.8, 0.8, 0.5, 0.8], f:{"sun.present": "yes"}, log:"철없던 톱스타가 진짜 가족을 만나며 철든 이야기", acts:["화려한 주목을 받는 시기", "뜻밖의 인연으로 생활이 바뀌는 시기", "진짜 내 편과 함께하는 시기"]},
  {id:"dusik", actor:"조정석", name:"고두식", film:"형", y:2016, w:[0.2, 0.4, 0.4, 0.8, 0.6, 0.8], f:{"heart.curve": "curved"}, log:"넉살 좋은 사고뭉치가 동생과 다시 가족이 된 이야기", acts:["제멋대로 사는 시기", "떨어져 지낸 가족과 다시 엮이는 시기", "서로 기대며 진짜 가족이 되는 시기"]},
  {id:"okbun", actor:"나문희", name:"나옥분", film:"아이 캔 스피크", y:2017, w:[0.5, 0.6, 0.1, 0.8, 0.6, 0.8], f:{"life.len": "long"}, log:"동네 민원왕 할머니가 영어를 배워 자기 목소리를 낸 이야기", acts:["말 못 할 사연을 품고 사는 시기", "씩씩하게 동네 일을 챙기는 시기", "배움으로 내 이야기를 세상에 전하는 시기"]},
  {id:"myeonggil", actor:"이병헌", name:"최명길", film:"남한산성", y:2017, w:[1.0, 0.8, 0.2, 0.3, 0.3, 0.5], f:{"head.slope": "straight", "head.len": "long"}, log:"명분보다 사람을 살리는 길을 끝까지 주장한 사람", acts:["생각을 깊고 넓게 다지는 시기", "어려운 선택 앞에서 현실을 말하는 시기", "비난을 견디며 지킨 판단이 인정받는 시기"]},
  {id:"jiseong", actor:"현빈", name:"황지성", film:"꾼", y:2017, w:[0.9, 0.7, 0.8, 0.2, 0.5, 0.8], f:{"head.len": "long"}, log:"사기꾼을 속이는 사기꾼, 판을 짜는 데 천재인 사람", acts:["사람의 심리를 읽는 법을 익히는 시기", "팀을 꾸려 큰 판을 설계하는 시기", "숨겨 둔 목적을 끝내 이루는 시기"]},
  {id:"cheolwoo", actor:"정우성", name:"엄철우", film:"강철비", y:2017, w:[0.5, 0.8, -0.1, 0.7, 1.0, 0.8], f:{"life.len": "long"}, log:"낯선 곳으로 내려와 뜻밖의 동료와 위기를 막은 요원", acts:["명령에 따라 묵묵히 일하는 시기", "낯선 곳에서 새 동료를 만나는 시기", "서로 다른 사람과 마음을 나누는 시기"]},
  {id:"yeonhee", actor:"김태리", name:"연희", film:"1987", y:2017, w:[0.6, 0.3, 0.0, 0.7, 0.5, 0.9], f:{"head.slope": "gentle"}, log:"세상일에 무관심하던 대학생이 광장으로 나선 이야기", acts:["나와는 상관없다고 생각하는 시기", "가까운 사람 덕에 눈을 뜨는 시기", "용기 낸 한 걸음이 큰 물결이 되는 시기"]},
  {id:"wonho", actor:"조진웅", name:"원호", film:"독전", y:2018, w:[0.7, 0.9, 0.0, 0.2, 0.9, 0.6], f:{"life.clarity": "deep"}, log:"오랜 시간 끈질기게 한 사건만 쫓은 형사", acts:["한 목표에 몰두하는 시기", "집요하게 실마리를 좇는 시기", "긴 추적 끝에 답을 마주하는 시기"]},
  {id:"jayun", actor:"김다미", name:"자윤", film:"마녀", y:2018, w:[0.8, 0.6, 0.1, 0.6, 1.0, 0.8], f:{"head.slope": "steep"}, log:"평범한 시골 소녀인 줄 알았지만 엄청난 힘을 숨긴 사람", acts:["평범하게 가족과 지내는 시기", "숨은 힘이 깨어나는 시기", "그 힘으로 내 길을 정하는 시기"]},
  {id:"seokyeong", actor:"황정민", name:"박석영", film:"공작", y:2018, w:[0.9, 0.9, 0.5, 0.4, 0.6, 0.8], f:{"head.len": "long"}, log:"사업가로 위장해 적진 한복판에서 신뢰를 쌓은 공작원", acts:["정체를 숨기고 준비하는 시기", "적진에서 사람과 신뢰를 쌓는 시기", "맡은 임무 너머의 우정을 남기는 시기"]},
  {id:"manchun", actor:"조인성", name:"양만춘", film:"안시성", y:2018, w:[0.7, 0.9, 0.1, 0.7, 1.0, 0.4], f:{"life.len": "long"}, log:"열세 속에서도 성을 끝까지 지킨 성주", acts:["내 사람들을 챙기며 자리를 지키는 시기", "큰 적 앞에서 흔들리지 않고 이끄는 시기", "함께 지켜 낸 사람들의 신뢰를 얻는 시기"]},
  {id:"seokho", actor:"조진웅", name:"석호", film:"완벽한 타인", y:2018, w:[0.6, 0.6, 0.5, 0.7, 0.4, 0.4], f:{"heart.curve": "curved"}, log:"친구들과의 저녁 식사에서 숨은 속마음을 마주한 사람", acts:["오랜 친구들과 정을 쌓는 시기", "드러난 비밀로 관계가 흔들리는 시기", "솔직함이 관계를 다시 다지는 시기"]},
  {id:"sihyun", actor:"김혜수", name:"한시현", film:"국가부도의 날", y:2018, w:[1.0, 0.9, 0.7, 0.2, 0.6, 0.5], f:{"head.slope": "straight"}, log:"모두가 낙관할 때 홀로 위기를 경고한 전문가", acts:["숫자로 세상을 읽는 법을 익히는 시기", "아무도 믿지 않을 때 홀로 경고하는 시기", "판단이 옳았음이 증명되는 시기"]},
  {id:"sanga", actor:"한지민", name:"백상아", film:"미쓰백", y:2018, w:[0.4, 0.5, -0.2, 0.8, 0.8, 0.7], f:{"heart.curve": "straight"}, log:"세상에 날 세웠던 사람이 한 아이를 지키려고 다시 일어선 이야기", acts:["홀로 상처를 견디는 시기", "외면하던 손을 잡는 시기", "누군가의 든든한 어른이 되는 시기"]},
  {id:"sunnam", actor:"전도연", name:"순남", film:"생일", y:2019, w:[0.3, 0.5, 0.1, 1.0, 0.4, 0.4], f:{"heart.len": "long"}, log:"큰 상실 뒤에도 가족과 함께 다시 하루를 살아 낸 사람", acts:["가족을 위해 바쁘게 사는 시기", "큰 아픔을 함께 견디는 시기", "서로 기대어 다시 웃는 시기"]},
  {id:"haecheol", actor:"유해진", name:"황해철", film:"봉오동 전투", y:2019, w:[-0.1, 0.7, 0.0, 0.7, 1.0, 0.7], f:{"life.len": "long"}, log:"칼 한 자루와 넉살로 동지들을 이끈 독립군", acts:["몸으로 부딪히며 실력을 쌓는 시기", "동지들과 큰 싸움에 나서는 시기", "함께 지킨 땅에서 숨을 고르는 시기"]},
  {id:"gutak", actor:"김상중", name:"오구탁", film:"나쁜 녀석들: 더 무비", y:2019, w:[0.7, 0.8, 0.1, 0.4, 0.8, 0.6], f:{"head.slope": "straight"}, log:"거친 녀석들을 모아 더 큰 악을 잡는 팀을 만든 리더", acts:["원칙대로 일하다 부딪히는 시기", "색다른 팀을 꾸려 판을 뒤집는 시기", "팀의 든든한 기둥이 되는 시기"]},
  {id:"woongjae", actor:"이정재", name:"박웅재", film:"사바하", y:2019, w:[0.9, 0.7, 0.4, 0.2, 0.5, 0.6], f:{"head.len": "long"}, log:"사이비를 파헤치다 더 깊은 비밀에 닿은 목사", acts:["의심하며 진실을 캐는 시기", "예상 못 한 비밀에 다가가는 시기", "진실 앞에서 내 믿음을 다시 세우는 시기"]},
  {id:"jaehun", actor:"김래원", name:"재훈", film:"가장 보통의 연애", y:2019, w:[0.2, 0.4, 0.3, 1.0, 0.3, 0.6], f:{"heart.curve": "curved"}, log:"이별 후유증에 허우적대다 새 사랑을 만난 사람", acts:["사랑에 모든 걸 거는 시기", "이별 뒤 흔들리는 시기", "솔직한 사람과 다시 시작하는 시기"]},
  {id:"jun", actor:"권상우", name:"준", film:"히트맨", y:2020, w:[0.3, 0.7, 0.3, 0.8, 0.9, 1.0], f:{"sun.present": "yes"}, log:"전직 요원이 웹툰 작가로 변신해 제2의 인생을 연 이야기", acts:["혹독하게 단련되는 시기", "과감하게 진로를 바꾸는 시기", "좋아하는 일로 인정받는 시기"]},
  {id:"gyupyeong", actor:"이병헌", name:"김규평", film:"남산의 부장들", y:2020, w:[0.9, 0.9, 0.4, 0.1, 0.5, 0.6], f:{"head.slope": "straight"}, log:"권력의 한가운데서 끝까지 고민한 2인자", acts:["실력으로 높은 자리에 오르는 시기", "충성과 소신 사이에서 갈등하는 시기", "스스로 판단을 내리는 시기"]},
  {id:"jeongin", actor:"신혜선", name:"안정인", film:"결백", y:2020, w:[0.9, 0.9, 0.4, 0.8, 0.6, 0.6], f:{"head.slope": "straight"}, log:"엄마의 결백을 밝히려고 고향으로 돌아간 변호사", acts:["고향을 떠나 실력을 쌓는 시기", "가족을 위해 진실을 파헤치는 시기", "가족과 화해하며 짐을 내려놓는 시기"]},
  {id:"miyoung", actor:"엄정화", name:"미영", film:"오케이 마담", y:2020, w:[0.4, 0.8, 0.5, 0.8, 0.9, 0.8], f:{"life.len": "long"}, log:"평범한 꽈배기집 사장님이 숨겨 둔 실력으로 모두를 구한 이야기", acts:["숨은 실력을 감추고 평범하게 사는 시기", "위기의 순간 실력을 드러내는 시기", "가족과 함께 여유를 누리는 시기"]},
  {id:"duseok", actor:"성동일", name:"두석", film:"담보", y:2020, w:[-0.2, 0.5, 0.4, 1.0, 0.6, 0.5], f:{"heart.len": "long"}, log:"빚 대신 맡은 아이를 끝내 딸처럼 키운 사람", acts:["거칠게 생계를 꾸리는 시기", "뜻밖의 인연에 정이 드는 시기", "피보다 진한 가족을 얻는 시기"]},
  {id:"taeho", actor:"송중기", name:"김태호", film:"승리호", y:2021, w:[0.5, 0.7, 0.8, 0.8, 0.8, 1.0], f:{"life.sweep": "wide"}, log:"우주 쓰레기를 주우며 살다 큰 사건에 휘말린 조종사", acts:["잘나가던 시절을 지나 떠도는 시기", "돈과 사람 사이에서 선택하는 시기", "새 가족 같은 동료와 날아오르는 시기"]},
  {id:"yakjeon", actor:"설경구", name:"정약전", film:"자산어보", y:2021, w:[1.0, 0.5, -0.2, 0.7, 0.3, 0.6], f:{"head.len": "long"}, log:"외딴섬에서 물고기를 연구하며 배움을 나눈 학자", acts:["넓게 배우고 생각하는 시기", "낯선 곳에서 새로운 공부를 시작하는 시기", "배운 것을 기록으로 남기는 시기"]},
  {id:"dongwon", actor:"김성균", name:"동원", film:"싱크홀", y:2021, w:[0.2, 0.8, 0.8, 0.8, 0.7, 0.6], f:{"life.len": "long"}, log:"십 년 만에 마련한 내 집과 함께 땅속으로 떨어진 가장", acts:["성실하게 내 집 마련을 꿈꾸는 시기", "큰 위기 속에서 이웃과 힘을 합치는 시기", "다시 일어나 새 터전을 꾸리는 시기"]},
  {id:"joongyeong", actor:"박정민", name:"준경", film:"기적", y:2021, w:[0.9, 0.7, 0.0, 0.8, 0.5, 0.7], f:{"head.slope": "straight"}, log:"기찻길만 있고 역이 없는 마을에 간이역을 만든 수학 천재", acts:["남다른 재능을 숨기고 지내는 시기", "마을을 위해 끈질기게 문을 두드리는 시기", "꿈을 위해 새 길로 떠나는 시기"]},
  {id:"haerang", actor:"한효주", name:"해랑", film:"해적: 도깨비 깃발", y:2022, w:[0.6, 0.9, 0.7, 0.5, 0.9, 1.0], f:{"life.sweep": "wide"}, log:"바다를 누비며 해적단을 이끈 단주", acts:["바다에서 실력을 쌓는 시기", "동료를 이끌고 보물을 좇는 시기", "모험 끝에 믿을 사람들과 남는 시기"]},
  {id:"inho", actor:"송강호", name:"인호", film:"비상선언", y:2022, w:[0.5, 0.8, 0.1, 0.9, 0.7, 0.6], f:{"heart.len": "long"}, log:"위기 속에서 끝까지 사람을 구하려 뛴 형사", acts:["묵묵히 현장을 지키는 시기", "위기 속에서 가족과 사람을 위해 뛰는 시기", "지킨 사람들과 일상으로 돌아가는 시기"]},
  {id:"cheonwoo", actor:"고경표", name:"천우", film:"육사오", y:2022, w:[0.4, 0.4, 1.0, 0.6, 0.6, 0.8], f:{"sun.present": "yes"}, log:"날아간 로또 한 장 때문에 생각지 못한 우정을 만든 병장", acts:["평범하게 하루를 버티는 시기", "뜻밖의 행운을 쫓아 소동을 겪는 시기", "돈보다 귀한 인연을 얻는 시기"]},
  {id:"sangsuk", actor:"라미란", name:"주상숙", film:"정직한 후보", y:2020, w:[0.4, 0.8, 0.6, 0.5, 0.7, 0.8], f:{"sun.present": "yes"}, log:"하루아침에 거짓말을 못 하게 된 정치인의 대소동", acts:["말솜씨로 높이 올라가는 시기", "솔직함 때문에 소동을 겪는 시기", "진심이 오히려 힘이 되는 시기"]},
  {id:"deokhee", actor:"라미란", name:"덕희", film:"시민덕희", y:2024, w:[0.5, 0.7, 0.7, 0.8, 0.9, 0.7], f:{"life.clarity": "deep"}, log:"보이스피싱을 당한 평범한 시민이 직접 범인을 쫓은 이야기", acts:["생계를 위해 열심히 사는 시기", "억울함을 딛고 직접 나서는 시기", "동료들과 해낸 일로 당당해지는 시기"]},
  {id:"jaeho", actor:"황정민", name:"정재호", film:"교섭", y:2023, w:[0.9, 0.9, 0.2, 0.6, 0.6, 0.8], f:{"head.slope": "straight"}, log:"낯선 땅에서 사람을 구하려고 끝까지 협상한 외교관", acts:["원칙과 실력을 쌓는 시기", "불리한 판에서 끈질기게 협상하는 시기", "구해 낸 사람들의 고마움을 안는 시기"]},
  {id:"hongdae", actor:"박서준", name:"홍대", film:"드림", y:2023, w:[0.2, 0.7, 0.2, 0.8, 0.8, 0.8], f:{"heart.curve": "curved"}, log:"사고뭉치 축구 선수가 특별한 팀과 함께 다시 꿈을 꾼 이야기", acts:["재능만 믿고 달리는 시기", "뜻밖의 팀을 맡아 함께 부딪치는 시기", "함께 이룬 꿈으로 다시 서는 시기"]},
  {id:"yeongtak", actor:"이병헌", name:"영탁", film:"콘크리트 유토피아", y:2023, w:[0.4, 0.9, 0.5, 0.4, 0.8, 0.7], f:{"life.clarity": "deep"}, log:"무너진 도시에서 하루아침에 주민 대표가 된 사람", acts:["평범하게 눈에 띄지 않던 시기", "위기에서 갑자기 큰 책임을 맡는 시기", "맡았던 자리의 무게를 깨닫는 시기"]},
  {id:"sujin", actor:"정유미", name:"수진", film:"잠", y:2023, w:[0.7, 0.6, 0.3, 0.9, 0.4, 0.6], f:{"head.slope": "steep"}, log:"가족을 지키려고 밤마다 불안과 싸운 사람", acts:["행복한 신혼을 꾸리는 시기", "알 수 없는 불안과 맞서는 시기", "가족을 지키는 법을 스스로 찾는 시기"]},
  {id:"eunsim", actor:"나문희", name:"은심", film:"소풍", y:2024, w:[0.3, 0.3, 0.3, 1.0, 0.4, 0.6], f:{"heart.len": "long"}, log:"오랜 친구와 고향으로 떠나 지난 삶을 돌아본 사람", acts:["친구와 함께 꿈을 나누는 시기", "가족을 위해 바쁘게 사는 시기", "오랜 친구와 마지막 소풍을 떠나는 시기"]},
  {id:"gyunam", actor:"이제훈", name:"규남", film:"탈주", y:2024, w:[0.8, 0.6, 0.0, 0.3, 1.0, 1.0], f:{"life.sweep": "wide"}, log:"정해진 운명 대신 자기가 고른 실패를 원하며 달린 사람", acts:["정해진 틀 안에서 몰래 준비하는 시기", "모든 걸 걸고 달리는 시기", "스스로 고른 길 위에 서는 시기"]},
  {id:"jaehee", actor:"김고은", name:"재희", film:"대도시의 사랑법", y:2024, w:[0.3, 0.5, 0.2, 1.0, 0.6, 0.8], f:{"heart.curve": "curved"}, log:"남의 시선보다 내 방식대로 사랑하고 웃은 사람", acts:["자유롭게 나를 표현하는 시기", "친구와 서로의 버팀목이 되는 시기", "있는 그대로의 나를 사랑하는 시기"]},
  {id:"junggeun", actor:"현빈", name:"안중근", film:"하얼빈", y:2024, w:[0.8, 0.8, -0.2, 0.6, 0.8, 0.8], f:{"head.slope": "straight", "life.len": "long"}, log:"흔들리면서도 끝내 뜻을 이룬 독립운동가", acts:["동지들과 뜻을 세우는 시기", "큰 좌절 속에서 다시 일어서는 시기", "이룬 뜻이 오래 기억되는 시기"]},
  {id:"hunhyun", actor:"이병헌", name:"조훈현", film:"승부", y:2025, w:[1.0, 0.9, 0.6, 0.4, 0.4, 0.6], f:{"head.slope": "straight", "head.len": "long"}, log:"최고의 자리에서 제자에게 도전받으며 다시 성장한 바둑 기사", acts:["일찍 재능을 꽃피우는 시기", "정상에서 새로운 도전을 맞는 시기", "경쟁자에게 배우며 다시 성장하는 시기"]},
  {id:"junghwan", actor:"조정석", name:"정환", film:"좀비딸", y:2025, w:[0.4, 0.5, 0.1, 1.0, 0.8, 0.7], f:{"heart.len": "long"}, log:"좀비가 된 딸을 끝까지 지키며 훈련시킨 아빠", acts:["평범하게 딸을 키우는 시기", "세상이 바뀌어도 딸을 지키는 시기", "어떤 모습이든 가족은 가족임을 아는 시기"]},
  {id:"mansu", actor:"이병헌", name:"만수", film:"어쩔수가없다", y:2025, w:[0.6, 0.9, 0.6, 0.8, 0.6, 0.8], f:{"life.clarity": "deep"}, log:"갑작스러운 실직 뒤 가족을 지키려고 필사적으로 버틴 가장", acts:["안정된 일로 가정을 꾸리는 시기", "갑자기 흔들린 일자리 앞에서 버티는 시기", "내가 지키려던 게 무엇인지 돌아보는 시기"]},
  {id:"sieun", actor:"임수정", name:"시은", film:"각설탕", y:2006, w:[0.3, 0.8, 0.0, 0.9, 0.8, 0.6], f:{"heart.curve": "curved"}, log:"말과 함께 자라 여성 기수의 꿈을 이룬 사람", acts:["동물과 교감하며 자라는 시기", "편견을 넘어 경주에 도전하는 시기", "함께 달린 기억이 힘이 되는 시기"]},
  {id:"byeongdu", actor:"조인성", name:"병두", film:"비열한 거리", y:2006, w:[0.3, 0.6, 0.7, 0.6, 0.8, 0.8], f:{"life.clarity": "deep"}, log:"가족을 먹여 살리려 거친 세계에 뛰어든 청춘", acts:["가족을 책임지느라 일찍 철드는 시기", "위험한 기회 앞에서 흔들리는 시기", "진짜 지킬 것을 깨닫는 시기"]},
  {id:"choigon", actor:"박중훈", name:"최곤", film:"라디오 스타", y:2006, w:[0.1, 0.5, 0.1, 0.9, 0.4, 0.6], f:{"heart.curve": "curved"}, log:"한물간 스타가 시골 라디오에서 진짜 위로를 전한 이야기", acts:["화려하게 주목받는 시기", "빛이 바래 작은 무대로 가는 시기", "곁을 지켜 준 사람의 고마움을 아는 시기"]},
  {id:"giyoung", actor:"정진영", name:"기영", film:"즐거운 인생", y:2007, w:[0.1, 0.4, 0.0, 0.9, 0.7, 0.8], f:{"sun.present": "yes"}, log:"직장인 아저씨들이 다시 밴드를 결성해 무대에 선 이야기", acts:["친구들과 음악에 빠지는 시기", "생활에 쫓겨 꿈을 미뤄 둔 시기", "다시 모여 무대에서 즐거워지는 시기"]},
  {id:"seongchan", actor:"김강우", name:"성찬", film:"식객", y:2007, w:[0.5, 0.9, 0.3, 0.7, 0.6, 0.5], f:{"sun.present": "yes"}, log:"손맛과 정성 하나로 최고의 요리사 자리에 도전한 사람", acts:["기본기를 묵묵히 익히는 시기", "큰 대회에서 실력을 겨루는 시기", "요리에 담은 진심이 인정받는 시기"]},
  {id:"yeongsu", actor:"황정민", name:"영수", film:"행복", y:2007, w:[0.0, 0.3, 0.4, 0.9, 0.1, 0.7], f:{"heart.curve": "curved"}, log:"도시의 화려함과 소박한 행복 사이에서 길을 고른 사람", acts:["도시에서 즐겁게 사는 시기", "쉬어 가며 소박한 사랑을 만나는 시기", "무엇이 진짜 행복인지 깨닫는 시기"]},
  {id:"yunsu", actor:"강동원", name:"윤수", film:"우리들의 행복한 시간", y:2006, w:[0.4, 0.2, -0.3, 0.9, 0.2, 0.4], f:{"heart.len": "long"}, log:"닫혔던 마음이 한 사람과의 만남으로 열린 이야기", acts:["상처를 안고 마음을 닫는 시기", "한 사람과 진심을 나누는 시기", "짧아도 깊은 행복을 아는 시기"]},
  {id:"gangpae", actor:"소지섭", name:"강패", film:"영화는 영화다", y:2008, w:[0.4, 0.6, 0.4, 0.3, 0.9, 0.8], f:{"life.clarity": "deep"}, log:"진짜 싸움꾼이 영화 속에서 배우가 되어 본 이야기", acts:["거친 세계에서 살아남는 시기", "낯선 무대에서 새로운 나를 만나는 시기", "진짜와 연기 사이에서 내 자리를 찾는 시기"]},
  {id:"sanghyun", actor:"송강호", name:"상현", film:"박쥐", y:2009, w:[0.7, 0.5, 0.0, 0.7, 0.6, 0.9], f:{"head.slope": "steep"}, log:"남을 돕고 싶던 신부가 예상치 못한 몸의 변화를 맞은 이야기", acts:["남을 위해 헌신하는 시기", "큰 변화로 욕망과 신념이 부딪히는 시기", "스스로 결말을 고르는 시기"]},
  {id:"jongwoo", actor:"김명민", name:"종우", film:"내 사랑 내 곁에", y:2009, w:[0.3, 0.2, -0.2, 1.0, 0.2, 0.4], f:{"heart.len": "long"}, log:"몸이 점점 굳어 가도 사랑하는 사람을 끝까지 웃게 한 사람", acts:["자기 몸과 싸우며 버티는 시기", "한 사람과 깊은 사랑을 나누는 시기", "함께한 시간을 소중히 쌓는 시기"]},
  {id:"wuchi", actor:"강동원", name:"전우치", film:"전우치", y:2009, w:[0.6, 0.5, 0.4, 0.6, 0.8, 1.0], f:{"sun.present": "yes"}, log:"장난기 많은 도사가 시대를 건너 요괴를 잡은 이야기", acts:["재주를 믿고 장난치는 시기", "시대를 건너 큰 사건에 휘말리는 시기", "재주를 제대로 쓰는 법을 아는 시기"]},
  {id:"jiwook", actor:"장동건", name:"차지욱", film:"굿모닝 프레지던트", y:2009, w:[0.8, 0.9, 0.4, 0.6, 0.6, 0.5], f:{"head.slope": "straight"}, log:"젊은 대통령이 원칙과 사랑 사이에서 고민한 이야기", acts:["실력으로 빠르게 오르는 시기", "큰 자리에서 원칙을 지키려 애쓰는 시기", "사람다운 결정을 내리는 시기"]},
  {id:"mija", actor:"윤정희", name:"미자", film:"시", y:2010, w:[0.6, 0.2, -0.2, 0.7, 0.2, 0.5], f:{"head.slope": "steep"}, log:"일흔에 시를 배우며 세상을 새롭게 본 사람", acts:["소녀처럼 감수성을 품고 사는 시기", "늦게 시작한 배움에 빠지는 시기", "아름다움을 찾아 시로 남기는 시기"]},
  {id:"wongwang", actor:"박희순", name:"김원광", film:"맨발의 꿈", y:2010, w:[0.2, 0.8, 0.1, 0.9, 0.8, 0.9], f:{"sun.present": "yes"}, log:"먼 나라 아이들에게 축구로 꿈을 심어 준 사람", acts:["여러 번 실패하며 떠도는 시기", "낯선 곳에서 아이들과 꿈을 키우는 시기", "키운 꿈이 큰 결실을 맺는 시기"]},
  {id:"manseok", actor:"이순재", name:"김만석", film:"그대를 사랑합니다", y:2011, w:[0.0, 0.3, 0.0, 1.0, 0.4, 0.5], f:{"heart.len": "long"}, log:"무뚝뚝한 할아버지가 늦게 찾아온 사랑에 서툴게 다가간 이야기", acts:["무뚝뚝하게 혼자 사는 시기", "늦게 찾아온 인연에 마음을 여는 시기", "늦어도 진심을 전하는 시기"]},
  {id:"eunpyo", actor:"신하균", name:"강은표", film:"고지전", y:2011, w:[0.7, 0.6, 0.0, 0.6, 0.8, 0.6], f:{"head.slope": "gentle"}, log:"전쟁터 한복판에서 사람의 마음을 지킨 중위", acts:["원칙대로 맡은 일을 하는 시기", "혼란 속에서 사람다움을 지키는 시기", "오래 남는 질문을 품고 사는 시기"]},
  {id:"inho2", actor:"공유", name:"강인호", film:"도가니", y:2011, w:[0.6, 0.6, -0.2, 0.8, 0.6, 0.7], f:{"heart.curve": "straight"}, log:"외면할 수 없는 진실 앞에서 아이들 편에 선 교사", acts:["새 일터에서 조용히 시작하는 시기", "불의를 보고 외면하지 않는 시기", "약한 사람의 편에 끝까지 서는 시기"]},
  {id:"hyeonjun", actor:"송새벽", name:"현준", film:"위험한 상견례", y:2011, w:[0.3, 0.5, 0.1, 1.0, 0.5, 0.7], f:{"heart.curve": "curved"}, log:"사랑을 지키려고 정체를 숨긴 채 처가를 설득한 사람", acts:["몰래 키운 사랑을 지키는 시기", "어려운 관문을 넘으려 애쓰는 시기", "진심으로 가족의 인정을 받는 시기"]},
  {id:"ikhyun", actor:"최민식", name:"최익현", film:"범죄와의 전쟁", y:2012, w:[0.4, 0.7, 0.9, 0.6, 0.6, 0.8], f:{"fate.present": "yes"}, log:"넉살과 인맥으로 판을 넓혀 간 생존의 달인", acts:["인맥을 쌓으며 기회를 엿보는 시기", "큰 판에서 오르내림을 겪는 시기", "무엇이 남았는지 돌아보는 시기"]},
  {id:"gyeongho", actor:"안성기", name:"김경호", film:"부러진 화살", y:2012, w:[0.9, 0.6, 0.0, 0.2, 0.6, 0.5], f:{"head.slope": "straight", "head.len": "long"}, log:"원칙 하나로 거대한 조직에 맞선 고집쟁이 교수", acts:["원칙대로 사는 시기", "홀로 큰 벽에 맞서는 시기", "굽히지 않은 태도가 메시지가 되는 시기"]},
  {id:"yeonggi", actor:"설경구", name:"강영기", film:"타워", y:2012, w:[0.3, 0.8, 0.0, 0.8, 1.0, 0.5], f:{"life.len": "long"}, log:"불길 속으로 가장 먼저 뛰어든 베테랑 소방관", acts:["현장에서 몸으로 배우는 시기", "위기 때 앞장서 사람을 구하는 시기", "후배와 가족에게 든든한 기둥이 되는 시기"]},
  {id:"gwangho", actor:"박신양", name:"광호", film:"박수건달", y:2013, w:[0.3, 0.6, 0.6, 0.7, 0.5, 1.0], f:{"sun.present": "yes"}, log:"하루아침에 무당이 되어 버린 건달의 인생 역전", acts:["거친 세계에서 이름을 날리는 시기", "뜻밖에 전혀 다른 길을 걷는 시기", "새 길에서 사람을 돕는 보람을 아는 시기"]},
  {id:"inmo", actor:"박해일", name:"인모", film:"고령화 가족", y:2013, w:[0.6, 0.2, -0.4, 0.8, 0.3, 0.6], f:{"head.slope": "steep"}, log:"실패한 영화감독이 엄마 집에 돌아와 다시 가족을 배운 이야기", acts:["꿈을 좇아 집을 떠나는 시기", "실패 뒤 가족에게 돌아오는 시기", "티격태격하며 다시 일어서는 시기"]},
  {id:"taeseok", actor:"정우성", name:"태석", film:"신의 한 수", y:2014, w:[0.9, 0.6, 0.5, 0.2, 0.9, 0.7], f:{"head.slope": "straight"}, log:"모든 걸 잃은 바둑 기사가 실력을 갈고닦아 판을 뒤집은 이야기", acts:["재능 하나로 승부하는 시기", "모든 걸 잃고 다시 단련하는 시기", "준비한 한 수로 판을 뒤집는 시기"]},
  {id:"ilyoung", actor:"김고은", name:"일영", film:"차이나타운", y:2015, w:[0.6, 0.8, 0.4, 0.6, 0.9, 0.8], f:{"life.clarity": "deep"}, log:"거친 세계에서 살아남아 스스로 운명을 바꾼 사람", acts:["살아남기 위해 강해지는 시기", "처음으로 다른 삶을 꿈꾸는 시기", "스스로 판의 주인이 되는 시기"]},
  {id:"mandeok", actor:"최민식", name:"천만덕", film:"대호", y:2015, w:[0.5, 0.5, -0.2, 0.8, 0.8, 0.4], f:{"life.len": "long"}, log:"산을 알고 생명을 아끼던 명포수의 마지막 이야기", acts:["산에서 실력을 쌓는 시기", "총을 내려놓고 가족을 지키는 시기", "산과 함께 조용히 마무리하는 시기"]},
  {id:"jonggu", actor:"곽도원", name:"종구", film:"곡성", y:2016, w:[0.2, 0.4, 0.0, 1.0, 0.6, 0.6], f:{"head.slope": "steep"}, log:"어수룩한 시골 경찰이 딸을 지키려고 미스터리에 뛰어든 이야기", acts:["평범하게 마을을 지키는 시기", "가족을 위해 모든 걸 의심하는 시기", "믿음과 의심 사이에서 답을 찾는 시기"]},
  {id:"sookhee", actor:"김태리", name:"숙희", film:"아가씨", y:2016, w:[0.8, 0.7, 0.6, 0.9, 0.6, 1.0], f:{"heart.curve": "curved"}, log:"계획대로 움직이다 마음이 가는 쪽을 택한 영리한 사람", acts:["살아남으려 재빠르게 머리를 쓰는 시기", "계획과 마음 사이에서 흔들리는 시기", "스스로 고른 사람과 새 길을 여는 시기"]},
  {id:"jaehyuk2", actor:"김남길", name:"재혁", film:"판도라", y:2016, w:[0.2, 0.7, 0.1, 0.9, 1.0, 0.5], f:{"life.len": "long"}, log:"평범한 발전소 직원이 위기에서 가족과 마을을 지킨 이야기", acts:["일상에 투덜대며 사는 시기", "위기 속에서 앞장서는 시기", "지킨 사람들의 마음에 남는 시기"]},
  {id:"ikho", actor:"한석규", name:"정익호", film:"프리즌", y:2017, w:[0.8, 0.8, 0.7, 0.1, 0.6, 0.5], f:{"head.len": "long"}, log:"갇힌 곳에서도 판을 쥐고 흔든 전략가", acts:["힘과 인맥을 쌓는 시기", "보이지 않는 곳에서 판을 움직이는 시기", "쌓은 것의 무게를 마주하는 시기"]},
  {id:"hakssu", actor:"박정민", name:"학수", film:"변산", y:2018, w:[0.5, 0.6, -0.2, 0.8, 0.5, 0.7], f:{"head.slope": "steep"}, log:"꿈을 좇던 래퍼가 고향에 돌아와 진짜 이야기를 찾은 사람", acts:["꿈을 위해 고향을 떠나는 시기", "돌아온 고향에서 지난 상처를 마주하는 시기", "진짜 내 이야기로 무대에 서는 시기"]},
  {id:"miyoung2", actor:"라미란", name:"미영", film:"걸캅스", y:2019, w:[0.4, 0.8, 0.0, 0.8, 0.9, 0.6], f:{"life.clarity": "deep"}, log:"밀려났던 전직 형사가 동료와 함께 다시 현장에 뛰어든 이야기", acts:["현장에서 날리던 시기", "한발 물러나 일상에 묻히는 시기", "다시 뛰어들어 실력을 증명하는 시기"]},
  {id:"innam", actor:"황정민", name:"인남", film:"다만 악에서 구하소서", y:2020, w:[0.5, 0.8, 0.4, 0.7, 1.0, 0.8], f:{"life.clarity": "deep"}, log:"마지막 임무를 마치려다 지켜야 할 사람을 만난 요원", acts:["혹독한 일을 묵묵히 해내는 시기", "떠나려는 순간 큰 사건을 맞는 시기", "지킬 사람을 위해 모든 걸 거는 시기"]},
  {id:"giheon", actor:"공유", name:"기헌", film:"서복", y:2021, w:[0.6, 0.6, 0.0, 0.7, 0.5, 0.8], f:{"head.slope": "gentle"}, log:"마지막 임무에서 특별한 존재와 동행하며 삶을 다시 본 요원", acts:["큰 상처를 안고 사는 시기", "뜻밖의 동행으로 생각이 바뀌는 시기", "삶과 죽음의 의미를 다시 아는 시기"]},
  {id:"sanghyun2", actor:"송강호", name:"상현", film:"브로커", y:2022, w:[0.3, 0.5, 0.5, 0.9, 0.4, 1.0], f:{"heart.curve": "curved"}, log:"버려진 아기를 계기로 엉뚱한 가족 여행을 떠난 사람", acts:["생계를 위해 이것저것 하는 시기", "낯선 사람들과 길 위에서 가족이 되는 시기", "서로의 존재를 고마워하는 시기"]},
  {id:"pyeongho", actor:"이정재", name:"박평호", film:"헌트", y:2022, w:[0.9, 0.9, 0.2, 0.3, 0.8, 0.7], f:{"head.slope": "straight"}, log:"조직 안의 스파이를 쫓다 자기 신념을 마주한 요원", acts:["조직에서 실력으로 인정받는 시기", "서로를 의심하는 긴장 속에서 버티는 시기", "숨겨 둔 신념대로 결단하는 시기"]},
  {id:"nami3", actor:"천우희", name:"나미", film:"스마트폰을 떨어뜨렸을 뿐인데", y:2023, w:[0.5, 0.7, 0.2, 0.8, 0.6, 0.6], f:{"head.slope": "gentle"}, log:"폰 하나 잃어버린 뒤 일상을 지키려 싸운 평범한 직장인", acts:["평범하게 하루를 사는 시기", "작은 실수로 큰 위기를 맞는 시기", "위기를 넘어 더 단단해지는 시기"]},
  {id:"mureuk", actor:"류준열", name:"무륵", film:"외계+인", y:2022, w:[0.4, 0.6, 0.5, 0.6, 0.8, 1.0], f:{"sun.present": "yes"}, log:"어설픈 도사가 시간을 넘나들며 큰 비밀에 휘말린 이야기", acts:["재주를 믿고 떠도는 시기", "시대를 넘는 모험에 휘말리는 시기", "숨은 힘을 깨닫고 성장하는 시기"]},
  {id:"suyoung", actor:"전도연", name:"하수영", film:"리볼버", y:2024, w:[0.7, 0.8, 0.8, 0.1, 0.8, 0.8], f:{"life.clarity": "deep"}, log:"모든 걸 잃고 나와 약속된 몫을 끝까지 받아 낸 사람", acts:["약속을 믿고 견디는 시기", "잃은 것을 되찾으려 홀로 나서는 시기", "스스로 판을 정리하는 시기"]},
  {id:"junia", actor:"송혜교", name:"유니아", film:"검은 수녀들", y:2025, w:[0.7, 0.8, -0.1, 0.8, 0.7, 0.7], f:{"head.slope": "steep"}, log:"규칙보다 아이를 살리는 일을 먼저 택한 수녀", acts:["믿음을 키우며 수행하는 시기", "규칙을 넘어서라도 사람을 구하는 시기", "스스로 믿는 길을 끝까지 가는 시기"]},
  {id:"geuntae", actor:"정우", name:"오근태", film:"쎄시봉", y:2015, w:[0.1, 0.5, 0.0, 1.0, 0.4, 0.6], f:{"heart.curve": "curved"}, log:"노래하는 친구들과 첫사랑 사이에서 청춘을 보낸 사람", acts:["음악과 첫사랑에 빠지는 시기", "사랑과 우정 사이에서 고민하는 시기", "그 시절 노래를 추억으로 품는 시기"]},
  {id:"gangil", actor:"고수", name:"강일", film:"반창꼬", y:2012, w:[0.2, 0.8, 0.0, 0.8, 0.9, 0.4], f:{"heart.len": "long"}, log:"상처를 숨긴 소방관이 다시 사랑을 시작한 이야기", acts:["큰 상실을 안고 일에 몰두하는 시기", "밀어내도 다가오는 인연을 만나는 시기", "다시 사랑하는 용기를 내는 시기"]},
  {id:"yeori", actor:"손예진", name:"여리", film:"오싹한 연애", y:2011, w:[0.6, 0.5, 0.0, 0.9, 0.3, 0.6], f:{"head.slope": "steep"}, log:"남들이 못 보는 것을 보는 사람이 용기 내 연애를 시작한 이야기", acts:["남다른 감각 때문에 혼자 지내는 시기", "뜻밖의 사람에게 마음을 여는 시기", "있는 그대로 이해받는 사랑을 얻는 시기"]},
  {id:"gisu", actor:"이민기", name:"한기수", film:"퀵", y:2011, w:[0.2, 0.7, 0.4, 0.6, 1.0, 0.9], f:{"life.sweep": "wide"}, log:"오토바이 하나로 도시를 가로지르며 위기를 넘은 퀵서비스 기사", acts:["속도에 빠져 질주하는 시기", "큰 사건에 휘말려 도시를 누비는 시기", "속도보다 사람을 지키는 법을 아는 시기"]},
  {id:"mrkim", actor:"정재영", name:"김씨", film:"김씨 표류기", y:2009, w:[0.5, 0.2, -0.4, 0.6, 0.6, 0.8], f:{"fate.present": "no"}, log:"도시 한가운데 섬에서 홀로 다시 살아 보기로 한 사람", acts:["빚과 실패에 지쳐 있는 시기", "고립된 섬에서 스스로 살아가는 법을 익히는 시기", "누군가와 다시 연결되는 시기"]},
  {id:"junghoh", actor:"김윤석", name:"엄중호", film:"추격자", y:2008, w:[0.5, 0.6, 0.5, 0.4, 1.0, 0.6], f:{"life.clarity": "deep"}, log:"전직 형사가 사라진 사람을 찾아 밤새 도시를 뛴 이야기", acts:["거칠게 생계를 꾸리는 시기", "한 사람을 찾으려 끝까지 쫓는 시기", "사람을 구하는 일의 의미를 아는 시기"]},
  {id:"kimmin", actor:"김명민", name:"김민", film:"조선명탐정: 각시투구꽃의 비밀", y:2011, w:[0.9, 0.7, 0.3, 0.5, 0.6, 0.8], f:{"sun.present": "yes"}, log:"허당 같지만 결정적인 순간에 사건을 푸는 명탐정", acts:["엉뚱한 호기심으로 세상을 보는 시기", "큰 사건을 맡아 재치로 해결하는 시기", "믿을 만한 짝과 명성을 쌓는 시기"]},
  {id:"sangryeol", actor:"임시완", name:"한상렬", film:"오빠생각", y:2016, w:[0.5, 0.6, 0.0, 1.0, 0.5, 0.6], f:{"heart.len": "long"}, log:"전쟁고아들과 합창단을 만들어 희망을 노래한 군인", acts:["큰 상실을 겪는 시기", "아이들과 노래로 다시 마음을 여는 시기", "함께 만든 화음으로 희망을 남기는 시기"]},
  {id:"junyoung", actor:"정우", name:"이준영", film:"재심", y:2017, w:[0.7, 0.8, 0.6, 0.6, 0.7, 0.8], f:{"fate.present": "yes"}, log:"돈만 좇던 변호사가 억울한 사람을 만나 진짜 변호를 시작한 이야기", acts:["성공을 좇아 바쁘게 사는 시기", "한 사건을 계기로 마음이 바뀌는 시기", "옳은 일로 진짜 인정받는 시기"]},
  {id:"daeho", actor:"이성민", name:"대호", film:"보안관", y:2017, w:[0.1, 0.5, 0.2, 0.8, 0.8, 0.5], f:{"heart.curve": "curved"}, log:"동네 일이라면 누구보다 먼저 나서는 오지랖 해결사", acts:["동네를 누비며 정을 쌓는 시기", "수상한 사람을 쫓아 끈질기게 나서는 시기", "동네 사람들의 든든한 맏형이 되는 시기"]},
  {id:"geonwoo", actor:"강동원", name:"김건우", film:"골든슬럼버", y:2018, w:[0.4, 0.5, 0.1, 0.9, 0.9, 0.8], f:{"heart.curve": "curved"}, log:"억울한 누명을 쓰고도 친구들의 도움으로 끝까지 달아난 사람", acts:["착하게 친구들과 지내는 시기", "억울한 일에 쫓기며 버티는 시기", "옛 친구들의 의리로 다시 서는 시기"]},
  {id:"gwibo", actor:"유해진", name:"귀보", film:"레슬러", y:2018, w:[0.1, 0.6, 0.2, 1.0, 0.8, 0.6], f:{"heart.len": "long"}, log:"아들을 위해 살던 아빠가 다시 자기 꿈을 돌아본 이야기", acts:["운동선수로 땀 흘리던 시기", "아들 뒷바라지에 모든 걸 쏟는 시기", "내 인생도 소중하다는 걸 아는 시기"]},
  {id:"jangmi", actor:"유호정", name:"홍장미", film:"그대 이름은 장미", y:2019, w:[0.2, 0.5, 0.2, 1.0, 0.6, 0.8], f:{"heart.curve": "curved"}, log:"가수의 꿈 대신 딸을 택했던 엄마의 반짝이던 청춘", acts:["무대를 꿈꾸며 노래하던 시기", "딸을 위해 꿈을 접어 두는 시기", "숨겨 둔 꿈이 다시 빛을 보는 시기"]},
  {id:"sechul", actor:"김래원", name:"장세출", film:"롱 리브 더 킹: 목포 영웅", y:2019, w:[0.3, 0.7, 0.5, 0.8, 0.8, 1.0], f:{"sun.present": "yes"}, log:"사랑 때문에 인생을 바꾸기로 결심한 상남자", acts:["거칠게 이름을 날리는 시기", "한 사람을 위해 완전히 다른 길을 가는 시기", "사람들의 지지를 받는 새 자리에 서는 시기"]},
  {id:"duwon", actor:"이희준", name:"두원", film:"오! 문희", y:2020, w:[0.3, 0.6, 0.2, 1.0, 0.7, 0.6], f:{"heart.len": "long"}, log:"엄마와 티격태격하며 직접 진실을 쫓은 아들", acts:["가족을 위해 바쁘게 사는 시기", "엉뚱한 콤비로 진실을 쫓는 시기", "가족의 소중함을 다시 아는 시기"]},
  {id:"seyeon", actor:"염정아", name:"세연", film:"인생은 아름다워", y:2022, w:[0.3, 0.3, 0.2, 1.0, 0.4, 0.8], f:{"heart.curve": "curved"}, log:"첫사랑을 찾아 떠난 여행에서 지난 인생을 노래한 사람", acts:["가족을 위해 나를 미뤄 두는 시기", "지난 시간을 되짚는 여행을 떠나는 시기", "곁에 있던 사랑을 다시 보는 시기"]},
  {id:"yanghyun", actor:"안재홍", name:"강양현", film:"리바운드", y:2023, w:[0.5, 0.9, 0.0, 0.8, 0.8, 0.6], f:{"sun.present": "yes"}, log:"여섯 명뿐인 농구부를 이끌고 기적을 만든 신참 코치", acts:["좋아하는 일을 끝까지 붙드는 시기", "부족한 팀과 함께 도전하는 시기", "함께 쓴 기적이 오래 남는 시기"]},
  {id:"jeongdo", actor:"김우빈", name:"이정도", film:"무도실무관", y:2024, w:[0.3, 0.8, 0.1, 0.8, 1.0, 0.6], f:{"life.len": "long"}, log:"태권도와 유도로 다진 몸으로 사람을 지키는 일을 택한 청년", acts:["하루하루를 즐겁게 사는 시기", "우연히 맡은 일에서 사명감을 찾는 시기", "누군가를 지키는 보람으로 사는 시기"]},
  {id:"woojin2", actor:"송강호", name:"김우진", film:"1승", y:2024, w:[0.4, 0.8, 0.1, 0.7, 0.6, 0.7], f:{"sun.present": "yes"}, log:"만년 꼴찌 감독이 꼴찌 팀과 단 1승에 도전한 이야기", acts:["실패를 거듭하며 버티는 시기", "꼴찌 팀과 함께 다시 도전하는 시기", "작은 승리로 큰 자신감을 얻는 시기"]},
  {id:"gangsu", actor:"강하늘", name:"이강수", film:"야당", y:2025, w:[0.7, 0.8, 0.6, 0.3, 0.8, 1.0], f:{"life.clarity": "deep"}, log:"억울하게 무너진 삶을 정보와 수완으로 다시 일으킨 사람", acts:["평범하게 살다 크게 넘어지는 시기", "정보와 수완으로 판에 뛰어드는 시기", "스스로 판을 정리하고 다시 서는 시기"]},
  {id:"mina", actor:"최강희", name:"이미나", film:"달콤, 살벌한 연인", y:2006, w:[0.6, 0.6, 0.4, 0.9, 0.7, 0.8], f:{"heart.curve": "curved"}, log:"사랑스럽지만 알면 알수록 반전이 있는 연인", acts:["평범해 보이는 일상을 꾸리는 시기", "숨긴 비밀과 사랑 사이에서 줄타기하는 시기", "있는 그대로의 나를 받아들이는 시기"]},
  {id:"ingu", actor:"송강호", name:"강인구", film:"우아한 세계", y:2007, w:[0.2, 0.7, 0.8, 0.9, 0.6, 0.5], f:{"fate.present": "yes"}, log:"거친 일을 하면서도 가족에게 인정받고 싶었던 가장", acts:["가족을 위해 무엇이든 하는 시기", "일과 가족 사이에서 외로워지는 시기", "가족의 웃음이 가장 큰 보상이 되는 시기"]},
  {id:"jiyeon", actor:"김윤진", name:"유지연", film:"세븐 데이즈", y:2007, w:[1.0, 0.9, 0.5, 0.9, 0.8, 0.6], f:{"head.slope": "straight", "head.len": "long"}, log:"딸을 구하려고 일주일 안에 불가능한 재판을 뒤집은 변호사", acts:["승률로 이름을 날리는 시기", "가족을 위해 모든 능력을 쏟는 시기", "지켜 낸 것의 무게를 아는 시기"]},
  {id:"seungryong", actor:"차태현", name:"승룡", film:"바보", y:2008, w:[-0.6, 0.4, 0.0, 1.0, 0.6, 0.3], f:{"heart.curve": "curved", "heart.len": "long"}, log:"토스트 하나에 진심을 담아 사람을 위로한 순수한 청년", acts:["꾸밈없이 하루를 성실하게 사는 시기", "한 사람을 위해 묵묵히 곁을 지키는 시기", "남긴 따뜻함이 오래 기억되는 시기"]},
  {id:"seolju", actor:"정재영", name:"설주", film:"신기전", y:2008, w:[0.7, 0.8, 0.6, 0.6, 0.8, 0.7], f:{"sun.present": "yes"}, log:"장사꾼에서 비밀 무기를 지키는 영웅이 된 사람", acts:["이익을 좇아 수완을 기르는 시기", "뜻밖의 임무로 큰일에 휘말리는 시기", "돈보다 큰 뜻을 지키는 시기"]},
  {id:"ina", actor:"손예진", name:"주인아", film:"아내가 결혼했다", y:2008, w:[0.7, 0.6, 0.4, 0.9, 0.6, 1.0], f:{"heart.end": "between"}, log:"사랑도 인생도 자기 방식대로 정의한 자유로운 사람", acts:["자유롭게 세상을 즐기는 시기", "사랑의 모양을 스스로 정하는 시기", "남의 시선 대신 내 행복을 고르는 시기"]},
  {id:"jinho", actor:"황정민", name:"홍진호", film:"그림자 살인", y:2009, w:[0.8, 0.7, 0.6, 0.4, 0.7, 0.7], f:{"sun.present": "yes"}, log:"돈만 밝히는 줄 알았던 탐정이 진짜 사건을 풀어낸 이야기", acts:["잡일로 생계를 꾸리는 시기", "큰 사건에 뛰어들어 실력을 보이는 시기", "동료와 명성을 함께 얻는 시기"]},
  {id:"pilseong", actor:"김윤석", name:"조필성", film:"거북이 달린다", y:2009, w:[0.1, 0.6, 0.2, 0.8, 1.0, 0.5], f:{"life.len": "long"}, log:"느려 보여도 끝까지 물고 늘어져 탈주범을 잡은 시골 형사", acts:["평범하게 동네를 지키는 시기", "체면을 걸고 끈질기게 쫓는 시기", "버틴 끝에 가족 앞에 당당해지는 시기"]},
  {id:"jangbeom", actor:"최승현", name:"오장범", film:"포화 속으로", y:2010, w:[0.3, 0.7, 0.0, 0.7, 0.9, 0.8], f:{"life.sweep": "wide"}, log:"어린 나이에 동료들을 이끌고 끝까지 자리를 지킨 학도병", acts:["두려움 속에서 책임을 맡는 시기", "동료들과 버티며 강해지는 시기", "함께한 기억이 평생의 이야기가 되는 시기"]},
  {id:"taesik2", actor:"설경구", name:"강태식", film:"해결사", y:2010, w:[0.6, 0.7, 0.5, 0.6, 1.0, 0.8], f:{"life.clarity": "deep"}, log:"누명을 쓰고도 하루 안에 판을 뒤집은 흥신소 사장", acts:["발로 뛰며 일을 해결하는 시기", "함정에 빠져 쫓기는 시기", "끝내 진실을 밝혀 내는 시기"]},
  {id:"jeongbae", actor:"이선균", name:"정배", film:"쩨쩨한 로맨스", y:2010, w:[0.7, 0.7, 0.0, 0.8, 0.4, 0.6], f:{"head.slope": "gentle"}, log:"그림은 잘 그리지만 연애는 서툰 만화가의 티격태격 로맨스", acts:["실력은 있어도 기회를 기다리는 시기", "뜻밖의 파트너와 부딪치며 작업하는 시기", "함께 만든 작품과 사랑을 얻는 시기"]},
  {id:"gunam", actor:"하정우", name:"구남", film:"황해", y:2010, w:[0.3, 0.6, 0.4, 0.6, 1.0, 1.0], f:{"life.sweep": "wide"}, log:"빚을 갚으려고 바다를 건너 끝까지 살아남은 사람", acts:["궁지에 몰려 버티는 시기", "낯선 곳에서 쫓기며 살아남는 시기", "끝까지 찾고 싶은 것을 찾아가는 시기"]},
  {id:"byeongwoo", actor:"류승범", name:"배병우", film:"수상한 고객들", y:2011, w:[0.5, 0.9, 0.9, 0.7, 0.6, 0.6], f:{"sun.present": "yes"}, log:"실적만 보던 보험왕이 고객들의 삶에 진심이 된 이야기", acts:["성과를 내며 잘나가는 시기", "뜻밖의 고객들에게 마음이 쓰이는 시기", "사람을 남기는 일의 가치를 아는 시기"]},
  {id:"cheolmin", actor:"소지섭", name:"장철민", film:"오직 그대만", y:2011, w:[-0.2, 0.5, 0.0, 1.0, 0.9, 0.5], f:{"heart.len": "long"}, log:"과거를 묻고 한 사람만을 위해 모든 걸 건 사람", acts:["상처를 숨기고 거칠게 사는 시기", "한 사람을 만나 다시 웃는 시기", "사랑을 지키려 모든 걸 거는 시기"]},
  {id:"munho", actor:"이선균", name:"장문호", film:"화차", y:2012, w:[0.7, 0.6, 0.4, 0.9, 0.6, 0.6], f:{"head.slope": "steep"}, log:"사라진 약혼자를 찾아 그 사람의 진짜 삶을 알게 된 이야기", acts:["평범하게 결혼을 준비하는 시기", "사라진 사람의 흔적을 쫓는 시기", "알게 된 진실을 받아들이는 시기"]},
  {id:"junghwa", actor:"하지원", name:"현정화", film:"코리아", y:2012, w:[0.5, 0.9, 0.1, 0.8, 1.0, 0.7], f:{"life.len": "long"}, log:"남과 북이 한 팀이 되어 함께 세계 정상에 오른 탁구 선수", acts:["최고를 향해 땀 흘리는 시기", "낯선 동료와 한 팀이 되는 시기", "함께 이룬 우승이 평생 남는 시기"]},
  {id:"deokgyu", actor:"황정민", name:"임덕규", film:"전설의 주먹", y:2013, w:[0.1, 0.6, 0.3, 0.9, 1.0, 0.6], f:{"heart.curve": "curved"}, log:"평범한 국숫집 사장이 다시 링에 올라 가족을 지킨 이야기", acts:["주먹 하나로 이름을 날리던 시기", "생활에 묻혀 조용히 사는 시기", "다시 일어서 가족의 자랑이 되는 시기"]},
  {id:"hagyeong", actor:"엄정화", name:"하경", film:"몽타주", y:2013, w:[0.8, 0.6, 0.2, 1.0, 0.7, 0.5], f:{"heart.len": "long"}, log:"오랜 시간이 지나도 진실을 포기하지 않은 엄마", acts:["큰 상실을 견디는 시기", "포기하지 않고 끝까지 진실을 쫓는 시기", "진실 앞에서 마음을 정리하는 시기"]},
  {id:"yeonghwa", actor:"하정우", name:"윤영화", film:"더 테러 라이브", y:2013, w:[0.8, 0.9, 0.6, 0.2, 0.6, 0.8], f:{"head.slope": "straight"}, log:"생방송 한가운데서 순간마다 판단을 내린 앵커", acts:["정상에 있다 밀려나는 시기", "위기를 기회로 삼아 판에 뛰어드는 시기", "무엇이 진짜 중요한지 깨닫는 시기"]},
  {id:"hyunsook", actor:"김희애", name:"현숙", film:"우아한 거짓말", y:2014, w:[0.6, 0.7, 0.3, 1.0, 0.6, 0.6], f:{"heart.len": "long"}, log:"씩씩한 엄마가 딸의 마음을 뒤늦게 알아 가는 이야기", acts:["바쁘게 가족을 꾸리는 시기", "미처 몰랐던 마음을 알게 되는 시기", "남은 가족과 서로를 더 아끼는 시기"]},
  {id:"cheolju", actor:"김윤석", name:"철주", film:"해무", y:2014, w:[0.5, 0.9, 0.7, 0.4, 0.9, 0.6], f:{"life.clarity": "deep"}, log:"배와 선원들을 지키려고 무리한 선택을 한 선장", acts:["배 하나로 생계를 꾸리는 시기", "위기 속에서 무거운 선택을 하는 시기", "책임의 무게를 마주하는 시기"]},
  {id:"minchul", actor:"박해일", name:"윤민철", film:"제보자", y:2014, w:[0.9, 0.9, 0.0, 0.4, 0.7, 0.6], f:{"head.slope": "straight"}, log:"모두가 믿는 성과 뒤의 진실을 끈질기게 파헤친 기자", acts:["원칙대로 취재하는 시기", "큰 반발 속에서도 진실을 쫓는 시기", "밝혀낸 진실이 인정받는 시기"]},
  {id:"sunhee", actor:"염정아", name:"한선희", film:"카트", y:2014, w:[0.3, 0.8, 0.5, 0.9, 0.8, 0.6], f:{"life.len": "long"}, log:"성실하던 직원이 동료들과 함께 목소리를 낸 이야기", acts:["묵묵히 성실하게 일하는 시기", "동료들과 함께 부당함에 맞서는 시기", "함께 지킨 일터에서 당당해지는 시기"]},
  {id:"jongdae", actor:"이민호", name:"김종대", film:"강남 1970", y:2015, w:[0.4, 0.8, 1.0, 0.6, 0.8, 0.9], f:{"fate.present": "yes"}, log:"맨손에서 시작해 땅과 돈의 시대에 뛰어든 청년", acts:["가진 것 없이 버티는 시기", "큰 기회의 땅에 뛰어드는 시기", "얻은 것과 잃은 것을 돌아보는 시기"]},
  {id:"seongchil", actor:"박근형", name:"김성칠", film:"장수상회", y:2015, w:[0.0, 0.5, 0.3, 1.0, 0.3, 0.4], f:{"heart.len": "long"}, log:"무뚝뚝한 동네 마트 직원 할아버지의 뒤늦은 설렘", acts:["무뚝뚝하게 혼자 일하는 시기", "이웃의 응원 속에 연애를 시작하는 시기", "곁의 사람들이 준 사랑을 깨닫는 시기"]},
  {id:"daeman", actor:"권상우", name:"강대만", film:"탐정: 더 비기닝", y:2015, w:[0.8, 0.4, 0.2, 0.8, 0.5, 0.7], f:{"sun.present": "yes"}, log:"만화방 주인이자 추리 마니아가 진짜 사건을 푼 이야기", acts:["좋아하는 추리에 빠져 사는 시기", "뜻밖의 파트너와 사건을 쫓는 시기", "취미가 진짜 실력으로 인정받는 시기"]},
  {id:"rahee", actor:"박보영", name:"도라희", film:"열정같은소리하고있네", y:2015, w:[0.4, 0.9, 0.1, 0.6, 0.8, 0.7], f:{"life.len": "long"}, log:"사회 초년생 기자가 호랑이 부장 밑에서 버티며 성장한 이야기", acts:["사회에 첫발을 내딛는 시기", "혹독한 현장에서 버티는 시기", "자기 목소리를 내는 프로가 되는 시기"]},
  {id:"taesu", actor:"조인성", name:"박태수", film:"더 킹", y:2017, w:[0.8, 0.9, 0.9, 0.3, 0.5, 0.7], f:{"fate.present": "yes"}, log:"권력의 맨 위를 꿈꾸다 진짜 내 편을 다시 생각한 검사", acts:["성공을 꿈꾸며 공부하는 시기", "권력의 중심에서 빠르게 오르는 시기", "무엇이 남는지 돌아보며 다시 서는 시기"]},
  {id:"minjae", actor:"임시완", name:"민재", film:"원라인", y:2017, w:[0.8, 0.7, 0.9, 0.4, 0.6, 0.8], f:{"sun.present": "yes"}, log:"말솜씨 하나로 금융의 빈틈을 파고든 청년", acts:["빠르게 세상 돌아가는 법을 익히는 시기", "큰돈이 오가는 판에서 활약하는 시기", "돈보다 지킬 선을 정하는 시기"]},
  {id:"parkyeol", actor:"이제훈", name:"박열", film:"박열", y:2017, w:[0.8, 0.6, -0.3, 0.7, 0.8, 0.8], f:{"head.slope": "straight"}, log:"당당함 하나로 거대한 권력에 맞선 청년", acts:["생각을 날카롭게 다지는 시기", "동지와 함께 거대한 상대에 맞서는 시기", "굽히지 않은 태도가 이야기로 남는 시기"]},
  {id:"mija2", actor:"안서현", name:"미자", film:"옥자", y:2017, w:[0.2, 0.4, -0.3, 1.0, 1.0, 1.0], f:{"life.sweep": "wide"}, log:"단짝을 구하려고 산골에서 대도시까지 달려간 소녀", acts:["자연 속에서 단짝과 자라는 시기", "단짝을 위해 멀리까지 달려가는 시기", "되찾은 일상을 소중히 지키는 시기"]},
  {id:"hyeongmin", actor:"김윤석", name:"김형민", film:"암수살인", y:2018, w:[1.0, 0.9, 0.0, 0.4, 0.6, 0.4], f:{"head.len": "long"}, log:"아무도 믿지 않는 사건을 끝까지 쫓은 형사", acts:["원칙대로 꼼꼼하게 일하는 시기", "아무도 관심 없는 사건에 매달리는 시기", "끈기로 진실을 밝혀내는 시기"]},
  {id:"dongsu", actor:"마동석", name:"장동수", film:"악인전", y:2019, w:[0.4, 0.8, 0.8, 0.1, 1.0, 0.6], f:{"life.clarity": "deep"}, log:"힘과 배짱으로 더 큰 악을 쫓은 보스", acts:["힘으로 판을 장악하는 시기", "뜻밖의 동업으로 더 큰 상대를 쫓는 시기", "힘의 쓰임을 다시 생각하는 시기"]},
  {id:"yonghu", actor:"박서준", name:"박용후", film:"사자", y:2019, w:[0.3, 0.7, 0.5, 0.4, 1.0, 0.8], f:{"life.clarity": "deep"}, log:"믿음을 잃었던 격투기 챔피언이 특별한 힘을 깨달은 이야기", acts:["정상에 오르며 이름을 날리는 시기", "뜻밖의 힘을 발견하고 혼란스러운 시기", "그 힘을 사람을 위해 쓰는 시기"]},
  {id:"misu", actor:"김고은", name:"미수", film:"유열의 음악앨범", y:2019, w:[0.3, 0.5, 0.1, 1.0, 0.4, 0.8], f:{"heart.curve": "curved"}, log:"라디오처럼 엇갈리고 다시 만나는 인연을 지켜 낸 사람", acts:["설레는 인연을 만나는 시기", "타이밍이 엇갈리며 각자 사는 시기", "돌고 돌아 다시 만나는 시기"]},
  {id:"minhyuk", actor:"조진웅", name:"양민혁", film:"블랙머니", y:2019, w:[0.7, 0.9, 0.4, 0.3, 0.9, 0.6], f:{"life.clarity": "deep"}, log:"막무가내 검사가 거대한 금융 비리의 실체를 파헤친 이야기", acts:["거침없이 일하다 부딪히는 시기", "억울함에서 시작해 큰 비리를 쫓는 시기", "끝까지 파헤친 진실이 빛을 보는 시기"]},
  {id:"taein", actor:"유아인", name:"태인", film:"소리도 없이", y:2020, w:[0.2, 0.6, 0.3, 0.7, 0.8, 0.7], f:{"fate.present": "no"}, log:"말없이 성실하던 청년이 뜻밖의 아이를 맡아 흔들린 이야기", acts:["말없이 시키는 일을 하는 시기", "뜻밖의 인연으로 일상이 흔들리는 시기", "처음으로 지키고 싶은 것을 아는 시기"]},
  {id:"jayoung", actor:"고아성", name:"이자영", film:"삼진그룹 영어토익반", y:2020, w:[0.8, 0.9, 0.4, 0.8, 0.7, 0.6], f:{"head.slope": "straight"}, log:"고졸 사원 셋이 회사의 비리를 직접 파헤친 이야기", acts:["꼼꼼하게 실무를 익히는 시기", "동료들과 회사의 비밀을 캐는 시기", "실력으로 당당히 인정받는 시기"]},
  {id:"donggu", actor:"이제훈", name:"강동구", film:"도굴", y:2020, w:[0.8, 0.7, 0.9, 0.5, 0.7, 0.9], f:{"sun.present": "yes"}, log:"땅속 보물을 찾는 데 천부적인 감각을 가진 도굴꾼", acts:["남다른 감각을 키우는 시기", "팀을 꾸려 큰 판에 뛰어드는 시기", "보물보다 귀한 걸 얻는 시기"]},
  {id:"daegwon", actor:"정우", name:"대권", film:"이웃사촌", y:2020, w:[0.6, 0.8, 0.2, 0.8, 0.6, 0.7], f:{"heart.curve": "curved"}, log:"감시하던 이웃에게 정이 들어 버린 도청 팀장", acts:["명령대로 일하는 시기", "감시하던 사람에게 마음이 가는 시기", "일보다 사람을 고르는 시기"]},
  {id:"seonggyu", actor:"조우진", name:"성규", film:"발신제한", y:2021, w:[0.6, 0.9, 0.7, 0.9, 0.7, 0.5], f:{"life.clarity": "deep"}, log:"자동차에 갇힌 채 아이들을 지키려 도시를 질주한 은행센터장", acts:["성과를 내며 바쁘게 일하는 시기", "갑작스러운 위기 속에서 가족을 지키는 시기", "일상의 소중함을 다시 아는 시기"]},
  {id:"seojun", actor:"변요한", name:"서준", film:"보이스", y:2021, w:[0.7, 0.8, 0.6, 0.8, 0.9, 0.7], f:{"life.clarity": "deep"}, log:"보이스피싱으로 잃은 돈을 되찾으려고 조직에 잠입한 사람", acts:["성실하게 가족을 꾸리는 시기", "억울함을 안고 직접 조직에 뛰어드는 시기", "되찾은 일상을 지키는 시기"]},
  {id:"unbeom", actor:"설경구", name:"김운범", film:"킹메이커", y:2022, w:[0.8, 0.9, 0.4, 0.6, 0.7, 0.6], f:{"head.slope": "straight"}, log:"여러 번 떨어져도 신념을 지키며 큰 꿈에 도전한 정치인", acts:["낙선을 거듭하며 버티는 시기", "좋은 참모를 만나 판을 키우는 시기", "방법보다 신념을 지키는 시기"]},
  {id:"hakseong", actor:"최민식", name:"이학성", film:"이상한 나라의 수학자", y:2022, w:[1.0, 0.6, 0.0, 0.8, 0.3, 0.4], f:{"head.len": "long"}, log:"숨은 수학 천재가 학생에게 문제 푸는 법보다 생각하는 법을 가르친 이야기", acts:["재능을 숨기고 조용히 사는 시기", "한 학생을 만나 다시 가르치는 시기", "가르친 것이 다음 세대로 이어지는 시기"]},
  {id:"chakyung", actor:"이하늬", name:"박차경", film:"유령", y:2023, w:[0.7, 0.8, 0.2, 0.7, 1.0, 0.7], f:{"life.clarity": "deep"}, log:"정체를 숨긴 채 끝까지 임무를 완수한 사람", acts:["정체를 숨기고 일하는 시기", "의심 속에서 동지를 지키는 시기", "임무를 완수하고 이름을 남기는 시기"]},
  {id:"boksoon", actor:"전도연", name:"길복순", film:"길복순", y:2023, w:[0.7, 1.0, 0.8, 0.8, 0.9, 0.5], f:{"life.clarity": "deep"}, log:"일에서는 최고 실력자, 집에서는 사춘기 딸과 씨름하는 엄마", acts:["실력으로 업계 최고가 되는 시기", "일과 육아 사이에서 고민하는 시기", "딸과 진심으로 마주하는 시기"]},
  {id:"minjun", actor:"하정우", name:"이민준", film:"비공식작전", y:2023, w:[0.6, 0.8, 0.2, 0.6, 0.9, 1.0], f:{"life.sweep": "wide"}, log:"낯선 나라에서 동료를 구하려고 비공식 작전에 뛰어든 외교관", acts:["승진을 꿈꾸며 일하는 시기", "아무도 안 가려는 임무에 자원하는 시기", "구해 낸 사람과 함께 돌아오는 시기"]},
  {id:"chiho2", actor:"유해진", name:"치호", film:"달짝지근해: 7510", y:2023, w:[0.7, 0.8, 0.0, 1.0, 0.3, 0.5], f:{"heart.curve": "curved"}, log:"과자만 알던 연구원이 처음으로 달콤한 사랑에 빠진 이야기", acts:["한 가지 일에 푹 빠져 사는 시기", "뜻밖의 사람에게 마음이 열리는 시기", "서툴러도 진심으로 사랑하는 시기"]},
  {id:"kimyeol", actor:"송강호", name:"김열", film:"거미집", y:2023, w:[0.8, 0.9, 0.3, 0.4, 0.6, 0.8], f:{"sun.present": "yes"}, log:"더 좋은 결말을 위해 모든 걸 걸고 다시 찍은 영화감독", acts:["인정받지 못해도 계속 만드는 시기", "모든 걸 걸고 다시 도전하는 시기", "만든 작품으로 나를 증명하는 시기"]},
  {id:"cheonbaksa", actor:"강동원", name:"천박사", film:"천박사 퇴마 연구소: 설경의 비밀", y:2023, w:[0.8, 0.7, 0.8, 0.4, 0.6, 0.8], f:{"sun.present": "yes"}, log:"귀신을 믿지 않지만 사람 마음은 기막히게 읽는 가짜 퇴마사", acts:["말솜씨로 생계를 꾸리는 시기", "진짜 사건을 맞아 실력을 시험받는 시기", "숨겨 온 진짜 힘을 마주하는 시기"]},
  {id:"sangjin", actor:"손석구", name:"임상진", film:"댓글부대", y:2024, w:[0.9, 0.8, 0.3, 0.2, 0.6, 0.8], f:{"head.slope": "steep"}, log:"큰 기사를 좇다 보이지 않는 여론의 세계를 들여다본 기자", acts:["특종을 좇아 뛰어다니는 시기", "진실과 조작 사이에서 혼란스러운 시기", "스스로 믿는 진실을 정하는 시기"]},
  {id:"youngil", actor:"강동원", name:"영일", film:"설계자", y:2024, w:[1.0, 0.9, 0.7, 0.2, 0.5, 0.6], f:{"head.len": "long"}, log:"사고처럼 보이게 모든 걸 설계하는 치밀한 사람", acts:["빈틈없이 계획하는 법을 익히는 시기", "모든 것을 의심하며 판을 짜는 시기", "믿을 것을 다시 고르는 시기"]},
  {id:"taein2", actor:"하정우", name:"태인", film:"하이재킹", y:2024, w:[0.6, 0.9, 0.1, 0.8, 0.9, 0.6], f:{"life.len": "long"}, log:"위기의 하늘에서 끝까지 승객을 지킨 부기장", acts:["원칙대로 실력을 쌓는 시기", "큰 위기 속에서 침착하게 버티는 시기", "지킨 사람들의 고마움을 안고 사는 시기"]},
  {id:"inhu", actor:"조정석", name:"정인후", film:"행복의 나라", y:2024, w:[0.8, 0.9, 0.5, 0.6, 0.7, 0.7], f:{"head.slope": "straight"}, log:"이기는 재판만 하던 변호사가 한 사람을 위해 끝까지 싸운 이야기", acts:["이기는 법을 익혀 이름을 알리는 시기", "한 사람을 위해 불리한 싸움을 하는 시기", "진심으로 싸운 기억을 품는 시기"]},
  {id:"pilseon", actor:"이혜리", name:"추필선", film:"빅토리", y:2024, w:[0.2, 0.7, 0.0, 0.9, 1.0, 0.8], f:{"heart.curve": "curved"}, log:"춤 하나로 친구들을 모아 응원단을 만든 고등학생", acts:["친구와 춤에 빠지는 시기", "응원단을 꾸려 함께 땀 흘리는 시기", "모두를 응원하는 힘이 내 힘이 되는 시기"]},
  {id:"jaewan", actor:"설경구", name:"재완", film:"보통의 가족", y:2024, w:[0.8, 0.9, 0.9, 0.5, 0.5, 0.5], f:{"head.slope": "straight"}, log:"원칙대로 살던 변호사가 가족 문제 앞에서 흔들린 이야기", acts:["성공한 삶을 꾸리는 시기", "가족 문제로 원칙이 흔들리는 시기", "무엇이 옳은지 다시 정하는 시기"]},
  {id:"cheonyoung", actor:"강동원", name:"천영", film:"전,란", y:2024, w:[0.6, 0.7, 0.0, 0.6, 1.0, 0.9], f:{"life.sweep": "wide"}, log:"노비에서 의병이 되어 자기 이름으로 싸운 검객", acts:["남의 그늘에서 실력을 기르는 시기", "혼란 속에서 스스로 칼을 드는 시기", "자기 이름으로 서는 시기"]},
  {id:"jinbong", actor:"류승룡", name:"진봉", film:"아마존 활명수", y:2024, w:[0.2, 0.7, 0.4, 0.8, 0.8, 1.0], f:{"sun.present": "yes"}, log:"한물간 양궁 선수가 아마존 전사들을 가르쳐 기적을 만든 이야기", acts:["정상에서 내려와 방황하는 시기", "낯선 곳에서 새 제자들을 만나는 시기", "함께 만든 기적으로 다시 웃는 시기"]},
  {id:"cheolwoong", actor:"주원", name:"철웅", film:"소방관", y:2024, w:[0.3, 0.8, 0.0, 0.9, 1.0, 0.5], f:{"life.len": "long"}, log:"신참 소방관이 동료들과 함께 불길 속으로 뛰어든 이야기", acts:["두려움 속에서 일을 배우는 시기", "동료와 함께 위험을 견디는 시기", "지켜 낸 사람들 속에서 단단해지는 시기"]}
];
// calibrated offsets (30,000 random palms) so no character dominates the matches
const MOVIE_BIAS = {"deoksu":-0.222,"nami":-0.192,"hyunsu":-0.183,"yonggu":-0.413,"docheol":-0.272,"jahong":-0.502,"seokwoo":0.173,"manseop":-0.279,"seokdo":-0.153,"malsun":-0.338,"yongnam":-0.355,"haseon":-0.029,"wooseok":0.156,"hyewon":-0.111,"gobanjang":0.2,"seungmin":0.18,"gwoemul":-0.5,"goni":0.272,"hanna":-0.24,"taegu":0.119,"heontae":-0.442,"mansik":-0.448,"sooji":-0.326,"taesik":-0.338,"nami2":-0.419,"wandeuk":-0.537,"macao":0.276,"cheolsu":-0.4,"jungin":-0.044,"naegyeong":0.169,"ryuhwan":-0.498,"jaseong":0.098,"sunsin":-0.124,"sajeong":-0.086,"geonsu":-0.198,"okyun":-0.336,"sado":-0.319,"sanggu":-0.035,"hongkil":-0.584,"chiho":-0.166,"chiwon":0.195,"jungsu":-0.179,"hyungwook":-0.262,"jeongchul":0.059,"cheolryeong":-0.346,"gijun":-0.551,"seunghee":-0.376,"woojin":-0.376,"joha":-0.5,"sunho":-0.033,"inchang":-0.463,"pansu":-0.398,"ilhyun":0.158,"taekil":-0.345,"jeongseok":-0.372,"sinseong":-0.332,"haejun":0.115,"gyeongsu":-0.251,"chunja":0.141,"taesin":-0.205,"jeongyeol":-0.354,"hwarim":0.04,"jeongwoo":-0.127,"dongju":-0.107,"minwoo":-0.514,"sinae":-0.207,"misook":-0.482,"misook2":-0.479,"suni":-0.489,"mother":-0.405,"dongcheol":-0.493,"byeonghun":0.089,"haeguk":-0.129,"hangyu":-0.481,"jeonghye":-0.478,"cheolgi":0.015,"sua":-0.238,"junsik":-0.431,"jeonghwa":-0.513,"jaehyuk":-0.184,"jongseong":-0.46,"yunju":-0.243,"seongsu":0.255,"donghun":-0.479,"jigu":-0.546,"jeongjo":-0.146,"dochi":-0.418,"daegil":0.253,"gilyong":-0.285,"isu":-0.255,"choibuje":-0.387,"deokhye":-0.148,"jaemyeong":-0.124,"juyeon":0.027,"dusik":-0.311,"okbun":-0.488,"myeonggil":-0.011,"jiseong":0.161,"cheolwoo":-0.544,"yeonhee":-0.263,"wonho":-0.29,"jayun":-0.283,"seokyeong":-0.069,"manchun":-0.29,"seokho":0.199,"sihyun":0.175,"sanga":-0.515,"sunnam":-0.35,"haecheol":-0.535,"gutak":-0.352,"woongjae":-0.019,"jaehun":-0.234,"jun":-0.494,"gyupyeong":-0.038,"jeongin":-0.146,"miyoung":-0.509,"duseok":-0.274,"taeho":-0.117,"yakjeon":-0.202,"dongwon":-0.016,"joongyeong":-0.303,"haerang":-0.112,"inho":-0.501,"cheonwoo":0.305,"sangsuk":-0.073,"deokhee":-0.165,"jaeho":-0.255,"hongdae":-0.547,"yeongtak":-0.131,"sujin":-0.191,"eunsim":-0.225,"gyunam":-0.233,"jaehee":-0.494,"junggeun":-0.4,"hunhyun":0.156,"junghwan":-0.501,"mansu":-0.109,"sieun":-0.54,"byeongdu":-0.101,"choigon":-0.451,"giyoung":-0.503,"seongchan":-0.222,"yeongsu":-0.073,"yunsu":-0.327,"gangpae":-0.195,"sanghyun":-0.341,"jongwoo":-0.325,"wuchi":-0.151,"jiwook":-0.091,"mija":-0.248,"wongwang":-0.518,"manseok":-0.459,"eunpyo":-0.364,"inho2":-0.473,"hyeonjun":-0.495,"ikhyun":0.176,"gyeongho":-0.128,"yeonggi":-0.536,"gwangho":-0.087,"inmo":-0.332,"taeseok":0.11,"ilyoung":-0.421,"mandeok":-0.382,"jonggu":-0.511,"sookhee":-0.106,"jaehyuk2":-0.501,"ikho":0.158,"hakssu":-0.477,"miyoung2":-0.556,"innam":-0.47,"giheon":-0.394,"sanghyun2":-0.148,"pyeongho":-0.244,"nami3":-0.492,"mureuk":-0.248,"suyoung":0.059,"junia":-0.462,"geuntae":-0.477,"gangil":-0.465,"yeori":-0.306,"gisu":-0.383,"mrkim":-0.35,"junghoh":-0.017,"kimmin":-0.14,"sangryeol":-0.453,"junyoung":-0.115,"daeho":-0.476,"geonwoo":-0.489,"gwibo":-0.527,"jangmi":-0.489,"sechul":-0.419,"duwon":-0.535,"seyeon":-0.296,"yanghyun":-0.499,"jeongdo":-0.551,"woojin2":-0.437,"gangsu":-0.079,"mina":-0.453,"ingu":0.067,"jiyeon":-0.064,"seungryong":-0.347,"seolju":-0.2,"ina":-0.273,"jinho":0.024,"pilseong":-0.433,"jangbeom":-0.56,"taesik2":-0.28,"jeongbae":-0.304,"gunam":-0.325,"byeongwoo":0.306,"cheolmin":-0.502,"munho":-0.219,"junghwa":-0.559,"deokgyu":-0.424,"hagyeong":-0.194,"yeonghwa":-0.014,"hyunsook":-0.382,"cheolju":0.071,"minchul":-0.297,"sunhee":-0.335,"jongdae":0.118,"seongchil":-0.189,"daeman":-0.146,"rahee":-0.442,"taesu":0.2,"minjae":0.24,"parkyeol":-0.412,"mija2":-0.502,"hyeongmin":-0.17,"dongsu":0.124,"yonghu":-0.198,"misu":-0.422,"minhyuk":-0.144,"taein":-0.515,"jayoung":-0.257,"donggu":0.231,"daegwon":-0.421,"seonggyu":0.093,"seojun":-0.378,"unbeom":-0.224,"hakseong":-0.103,"chakyung":-0.429,"boksoon":0.191,"minjun":-0.409,"chiho2":-0.215,"kimyeol":-0.164,"cheonbaksa":0.164,"sangjin":-0.118,"youngil":0.123,"taein2":-0.489,"inhu":-0.194,"pilseon":-0.574,"jaewan":0.372,"cheonyoung":-0.459,"jinbong":-0.452,"cheolwoong":-0.531};
for (const m of MOVIES) m.b = MOVIE_BIAS[m.id] || 0;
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
    s -= m.b || 0; // calibration so every character comes up about equally often over random palms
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
    <p class="mv-why">${esc(why)}${t.fit.length ? ` 손금에서도 ${t.fit.map(([k, v]) => featName(k, v)).join(CM)}이 이야기의 흐름과 맞아요.` : ''}</p>
    <ol class="mv-acts">${['초년 · 1막', '중년 · 2막', '말년 · 3막'].map((h, i) => `<li><b>${h}</b><span>${esc(m.acts[i])}</span></li>`).join('')}</ol>
    <p class="cap">비슷한 주인공: ${M.runners.map(r => `${esc(r.m.actor)}${LATIN ? " " : ""}(${esc(r.m.name)}${CM}${QF(esc(r.m.film))}${CM}${r.pct}%)`).join(CM)}. 영역 지수와 손금 특징을 인물별 기준표에 대어 본 재미용 비교예요.</p>
    <div class="mv-share"><img id="mv-img" alt="인스타그램 스토리용 손금 영화 카드" hidden><div class="mv-acts-row">
      ${data.img ? `<label class="mv-photo"><input type="checkbox" id="mv-photo" checked> 내 손 사진 넣기</label>` : ''}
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
  const F0 = (LANG === 'ja' ? '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Noto Sans CJK JP","Yu Gothic",' : LANG === 'zh' ? '"PingFang SC","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",' : '') + '"IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif', font = (w, s) => { g.font = `${w} ${s}px ${F0}`; };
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
  const wrap = (txt, x, y, maxW, lh, max = 3) => { const words = CJK ? Array.from(txt) : txt.split(' '), J = CJK ? '' : ' '; let line = '', n = 0; for (const w of words) { const tst = line ? line + J + w : w; if (g.measureText(tst).width > maxW && line) { if (++n >= max) { line += '…'; break; } g.fillText(line, x, y); y += lh; line = w; } else line = tst; } g.fillText(line, x, y); return y + lh; };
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
  const ACTH = ['1막 · 초년', '2막 · 중년', '3막 · 말년'];
  font(700, 32); const IND = Math.max(220, ...ACTH.map(h => g.measureText(h).width + 28));
  const stack = IND > 360; // long labels (e.g. Spanish) go on their own line
  ACTH.forEach((h, i) => {
    y += 34; g.fillStyle = '#ffe600'; font(700, 32); g.fillText(h, L, y + 20);
    if (stack) y += 46;
    const x0 = stack ? L : L + IND;
    g.fillStyle = '#fff'; font(400, 34); y = wrap(m.acts[i], x0, y + 20, W - L - x0, 48, 2) - 14;
  });
  // tags + footer
  font(500, 30); g.fillStyle = '#c8c8c4'; if (y + 44 < H - 290) wrap(data.E.tags.slice(0, 3).map(x => '#' + (LATIN ? x.replace(/(^|\s)(\S)/g, (_, a, c) => c.toUpperCase()) : x).replace(/\s/g, '')).join(' '), L, y + 44, W - L * 2, 44, y + 44 < H - 340 ? 2 : 1);
  g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(L, H - 250, W - L * 2, 2);
  font(500, 30); g.fillStyle = '#9a9a96'; g.fillText('내 손도 측정해 보기', L, H - 190); g.textAlign = 'right'; g.fillStyle = '#fff'; font(700, 36); g.fillText(siteBase().replace(/^https?:\/\//, '').replace(/\/$/, ''), W - L, H - 190); g.textAlign = 'left';
  return c;
}
function siteBase() { return CFG.SITE_URL || (location.origin + location.pathname); }
// the result card as a PNG file (same card as the Instagram one; palm photo only if the box is checked)
async function cardFile(data, M) {
  const withPhoto = !!($('#mv-photo') && $('#mv-photo').checked);
  const c = await movieCard(data, M, withPhoto);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  return { blob, file: new File([blob], `palm-${reportNo(data)}.png`, {type:'image/png'}) };
}
async function makeInsta(data, M) {
  const b = $('#b-insta'); b.disabled = true; const lab = b.querySelector('span'); lab.textContent = '이미지 만드는 중…';
  try {
    const { blob, file } = await cardFile(data, M);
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
      if (it.r.t === 'p') { if (posN > 0) t = pre(['또 ', '여기에 ', '그리고 '][Math.min(2, posN - 1)], t); posN++; }
      else if (it.r.t === 'c') { if (before && cauN === 0) t = pre('다만 ', t); else if (cauN > 0) t = pre('또한 ', t); cauN++; }
      if (!out.length && lead) t = pre(lead + SP, t);
      out.push(t); before++;
      if (it.r.adv) out.push(pre(it.r.t === 'c' ? '이럴 땐 ' : '', it.r.adv));
    }
    return out.join(SP);
  };
  const allOf = ids => ids.flatMap(id => (A[id].byP.all || []));
  const perOf = p => AREAS.flatMap(x => A[x.id].byP[p] || []);
  const paras = [];
  const lines = ['life', 'head', 'heart', 'fate'].filter(t => V[t]).map(t => LT[t].name);
  paras.push(['한눈에 보기', `${shape.name} 손(${shape.desc})에서 ${lines.join(CM)}을 측정했어요. 한마디로 줄이면 ${E.tags.length ? E.tags.map(t => LANG === 'ja' ? `「${t}」` : LANG === 'zh' ? `“${t}”` : `‘${t}’`).join(CM) + '의 손' : '균형 잡힌 손'}이에요. ${(() => { const r = AREAS.map(x => [x.name, A[x.id].score]).sort((a, b) => b[1] - a[1]); return `지수가 가장 높은 영역은 ${r[0][0]}(${r[0][1]}), ${r[1][0]}(${r[1][1]})이고, 상대적으로 낮은 영역은 ${r[r.length - 1][0]}(${r[r.length - 1][1]})이에요`; })()}.`]);
  const groups = [['성격과 사고방식', ['mind']], ['일과 재물', ['work', 'money']], ['사람과 관계', ['love']], ['체력과 생활의 변화', ['energy', 'change']]];
  for (const [title, ids] of groups) { const t = join(allOf(ids)); if (t) paras.push([title, t]); }
  const flow = [['early', '20대까지는'], ['mid', '30~40대에는'], ['late', '50대 이후에는']].map(([p, lead]) => { return join(perOf(p), lead); }).filter(Boolean);
  if (flow.length) paras.push(['시기별 흐름', flow.join(SP)]);
  const advs = AREAS.flatMap(x => Object.values(A[x.id].byP).flat()).filter(it => it.r.adv).sort((a, b) => a.r.s - b.r.s).slice(0, 3).map(it => it.r.adv.replace(/[.。]$/, ''));
  paras.push(['정리하면', `${advs.length ? `지금 바로 해 볼 만한 것은 ${advs.length}가지예요. ${advs.map((a, i) => `${pre(['첫째', '둘째', '셋째'][i] + (LANG === 'zh' ? '，' : CM), a)}${ST}`).join(SP)}${SP}` : ''}손금은 정해진 운명이 아니라 지금의 경향을 보여 주는 지도예요. 같은 손도 습관과 선택에 따라 달라지니, 강점은 더 쓰고 약점은 위의 방법으로 다뤄 보세요.`]);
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
// share = the result card image. Kakao SDK (when a key is set): upload the image, then send it as a feed card with a link.
// Otherwise the phone's share sheet with the image file only (pick KakaoTalk there), else save the image.
$('#b-kakao').onclick = async () => {
  const data = S.report; if (!data) return;
  const b = $('#b-kakao'); if (b.disabled) return;
  if (!S.movie) return shareTextFallback(data);
  b.disabled = true;
  try {
    const { blob, file } = await cardFile(data, S.movie);
    const ok = LANG === 'ko' && await loadKakao();
    if (ok && window.Kakao && window.Kakao.Share && window.Kakao.Share.uploadImage) {
      try {
        const up = await window.Kakao.Share.uploadImage({file:[file]});
        const img = up.infos.original, url = shareURL(data), base = siteBase();
        window.Kakao.Share.sendDefault({objectType:'feed', content:{title:`손금 측정 리포트: ${data.E.tags.join(' · ')}`, description:AREAS.slice(0, 4).map(A => `${A.name} ${data.E.areas[A.id].score}`).join(' · '), imageUrl:img.url, imageWidth:img.width, imageHeight:img.height, link:{mobileWebUrl:url, webUrl:url}}, buttons:[{title:'리포트 보기', link:{mobileWebUrl:url, webUrl:url}}, {title:'내 손도 측정하기', link:{mobileWebUrl:base, webUrl:base}}]});
        return;
      } catch (e) { console.warn(e); }
    }
    if (navigator.canShare && navigator.canShare({files:[file]})) {
      const msg = {files:[file], text:`내 손금도 측정해 보기 👉 ${siteBase()}`};
      try { await navigator.share(navigator.canShare(msg) ? msg : {files:[file]}); } catch (e) { if (e.name !== 'AbortError') toast('이미지를 길게 눌러 저장한 뒤 보내 주세요.'); }
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('결과 이미지를 저장했어요. 카카오톡에서 사진으로 보내 주세요.');
  } catch (e) { console.warn(e); toast('이미지를 만들지 못했어요.'); }
  finally { b.disabled = false; }
};
async function shareTextFallback(data) {
  if (!isPreview() && navigator.share) { try { await navigator.share({title:'손금 측정 리포트', text:shareText(data, false), url:shareURL(data)}); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copyText(shareText(data, !isPreview()), '리포트 내용을 복사했어요.');
}
// outside Korea KakaoTalk is rare: the same button becomes a plain share button (Web Share, else copy)
if (LANG !== 'ko') { const k = $('#b-kakao'); k.classList.remove('kakao'); k.querySelector('svg').innerHTML = '<path d="M12 15V4M8 8l4-4 4 4M5 12v7h14v-7"/>'; }
$('#b-copy').onclick = () => { const data = S.report; if (!data) return; if (isPreview()) copyText(shareText(data, false), '미리보기에서는 링크 대신 리포트 요약을 복사했어요.'); else copyText(shareURL(data), '링크를 복사했어요.'); };
$('#b-modal-close').onclick = () => { $('#modal').hidden = true; };
function restart() {
  S.openAreas = null; S.photo = null; S.lines = {}; S.report = null; S.shared = false; S.sel = null; S.undo = []; S.candor = 3;
  $('#f-cam').value = ''; $('#f-pick').value = '';
  if (location.search.includes('r=')) { try { history.replaceState(null, '', location.pathname); } catch (e) {} }
  show('start');
}
$('#b-restart').onclick = restart;
$('#brand').onclick = e => { e.preventDefault(); restart(); };

/* ---------- language switcher: /, /en/, /ja/, /zh/, /es/ ---------- */
(() => {
  const sel = $('#lang-sel'); if (!sel) return;
  sel.innerHTML = LANGS.map(([c, n]) => `<option value="${c}"${c === LANG ? ' selected' : ''}>${n}</option>`).join('');
  $('#lang-cur').textContent = LANG.toUpperCase();
  sel.onchange = () => {
    const c = sel.value; try { localStorage.setItem('palm.lang', c); } catch (e) {}
    const root = location.pathname.replace(/index\.html$/, '').replace(/(en|ja|zh|es)\/$/, '');
    location.href = root + (c === 'ko' ? '' : c + '/');
  };
})();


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
/* ---------- Google AdSense: result screen only (script loads when the first report shows; never on capture or editing).
   Two slots: under the area scores (#ad-top) and at the end of the report (#ad-result). Both stay hidden until ADSENSE_SLOT is set. ---------- */
function adsInit() {
  if (!CFG.ADSENSE_CLIENT || window.self !== window.top || adsInit.done || document.querySelector('script[src*="adsbygoogle"]')) return; adsInit.done = true;
  const sc = document.createElement('script'); sc.async = true; sc.crossOrigin = 'anonymous';
  sc.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(CFG.ADSENSE_CLIENT)}`; document.head.appendChild(sc);
}
function adsFill(id) {
  const box = document.getElementById(id); if (!box || !CFG.ADSENSE_CLIENT || !CFG.ADSENSE_SLOT || box.dataset.filled) return;
  box.dataset.filled = '1';
  box.innerHTML = `<small class="ad-lbl">광고</small><ins class="adsbygoogle" style="display:block" data-ad-client="${CFG.ADSENSE_CLIENT}" data-ad-slot="${CFG.ADSENSE_SLOT}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
  try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
}
window.__palm = {S, detect, features, runEngine, makeSample, matchMovie, AREAS, MOVIES};
}
