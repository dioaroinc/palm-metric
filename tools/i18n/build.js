#!/usr/bin/env node
/*
 * Builds the translated sites from the Korean source.
 *   node tools/i18n/build.js            -> writes en/ ja/ zh/ es/ (index.html, app.js, privacy.html)
 *   node tools/i18n/build.js --keys     -> writes tools/i18n/keys.json (every Korean string that needs a translation)
 * Dictionaries: tools/i18n/<lang>.json  { "Korean source text": "translation" }
 * Template literals use {0} {1} ... for each ${...} in order; a translation may reorder them.
 */
const fs = require('fs'), path = require('path');
let ts; try { ts = require('typescript'); } catch (e) { ts = require('/opt/node22/lib/node_modules/typescript'); }
const ROOT = path.resolve(__dirname, '../..');
const LANGS = {en:'en', ja:'ja', zh:'zh-Hans', es:'es'};
const H = /[\uac00-\ud7a3]/;
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* ---------- JavaScript ---------- */
function jsUnits(src) {
  const sf = ts.createSourceFile('app.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  return sf;
}
const isLit = n => (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && H.test(n.text);
const tplKey = n => n.head.rawText + n.templateSpans.map((sp, i) => '{' + i + '}' + sp.literal.rawText).join('');
const isTpl = n => ts.isTemplateExpression(n) && H.test(tplKey(n).replace(/\{\d+\}/g, ''));
function jsKeys(src) {
  const sf = jsUnits(src), keys = [];
  (function v(n) { if (isLit(n)) keys.push(n.text); else if (isTpl(n)) keys.push(tplKey(n)); ts.forEachChild(n, v); })(sf);
  return keys;
}
function translateJS(src, dict, miss) {
  const sf = jsUnits(src);
  const look = k => { if (Object.prototype.hasOwnProperty.call(dict, k)) return dict[k]; miss.add(k); return null; };
  const tplEsc = s => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  function emit(node) { // translated source text of node
    if (isLit(node)) {
      const tr = look(node.text); if (tr == null) return node.getText(sf);
      return ts.isStringLiteral(node) ? JSON.stringify(tr) : '`' + tplEsc(tr) + '`';
    }
    if (isTpl(node)) {
      const key = tplKey(node), tr = look(key), ex = node.templateSpans.map(sp => emit(sp.expression));
      if (tr == null) return node.getText(sf);
      const used = new Set();
      const out = tr.replace(/\$\{/g, '\\${').replace(/`/g, '\\`').replace(/\{(\d+)\}/g, (m, i) => { used.add(+i); return '${' + ex[+i] + '}'; });
      if (used.size !== ex.length) throw new Error('placeholder mismatch in translation of: ' + key.slice(0, 80));
      return '`' + out + '`';
    }
    const start = node.getStart(sf), end = node.getEnd(); let text = src.slice(start, end);
    const reps = [];
    (function v(n) { if (isLit(n) || isTpl(n)) { reps.push([n.getStart(sf), n.getEnd(), emit(n)]); return; } ts.forEachChild(n, v); })(node === sf ? sf : node);
    reps.sort((a, b) => b[0] - a[0]);
    for (const [a, b, r] of reps) text = text.slice(0, a - start) + r + text.slice(b - start);
    return text;
  }
  // whole file: keep the leading trivia (comments) of the file
  const reps = [];
  (function v(n) { if (isLit(n) || isTpl(n)) { reps.push([n.getStart(sf), n.getEnd(), emit(n)]); return; } ts.forEachChild(n, v); })(sf);
  reps.sort((a, b) => b[0] - a[0]);
  let out = src; for (const [a, b, r] of reps) out = out.slice(0, a) + r + out.slice(b);
  return out;
}

/* ---------- HTML ---------- */
const INLINE = /^<\/?(br|b|strong|em|small|a|code|i)(\s[^>]*)?\/?>$/i;
const ATTRS = ['content', 'aria-label', 'title', 'alt', 'placeholder'];
function htmlTokens(html) {
  const toks = []; const re = /<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>|[^<]+/gi; let m;
  while ((m = re.exec(html))) toks.push(m[0]);
  return toks;
}
const tagName = t => (t.match(/^<\/?([a-z0-9]+)/i) || [])[1];
function runs(toks) { // [startIdx, endIdx] (inclusive) of text runs with Hangul, edges trimmed of unbalanced inline tags
  const out = []; let i = 0;
  while (i < toks.length) {
    const isInl = t => t[0] !== '<' || INLINE.test(t);
    if (!isInl(toks[i])) { i++; continue; }
    let j = i; while (j + 1 < toks.length && isInl(toks[j + 1])) j++;
    let a = i, b = j;
    const balanced = (k, lo, hi) => { const t = toks[k], n = tagName(t).toLowerCase(); if (n === 'br') return false;
      if (t[1] === '/') { for (let q = k - 1; q >= lo; q--) if (toks[q][0] === '<' && toks[q][1] !== '/' && tagName(toks[q]).toLowerCase() === n) return true; return false; }
      for (let q = k + 1; q <= hi; q++) if (toks[q].startsWith('</') && tagName(toks[q]).toLowerCase() === n) return true; return false; };
    let ch = true;
    while (ch && a <= b) { ch = false;
      if (toks[a][0] === '<' && !balanced(a, a, b)) { a++; ch = true; } else if (toks[a][0] !== '<' && !toks[a].trim()) { a++; ch = true; }
      if (a <= b && toks[b][0] === '<' && !balanced(b, a, b)) { b--; ch = true; } else if (a <= b && toks[b][0] !== '<' && !toks[b].trim()) { b--; ch = true; } }
    if (a <= b && H.test(toks.slice(a, b + 1).filter(t => t[0] !== '<').join(''))) out.push([a, b]);
    i = j + 1;
  }
  return out;
}
function htmlKeys(html) {
  const toks = htmlTokens(html), keys = [];
  for (const [a, b] of runs(toks)) { const s = toks.slice(a, b + 1).join(''); keys.push(s.trim()); }
  for (const t of toks) if (t[0] === '<' && !/^<(script|style|!--)/i.test(t)) for (const at of ATTRS) { const m = t.match(new RegExp('\\s' + at + '="([^"]*)"')); if (m && H.test(m[1])) keys.push(m[1]); }
  return keys;
}
function translateHTML(html, dict, miss) {
  const toks = htmlTokens(html);
  const look = k => { if (Object.prototype.hasOwnProperty.call(dict, k)) return dict[k]; miss.add(k); return null; };
  for (const [a, b] of runs(toks).reverse()) {
    const s = toks.slice(a, b + 1).join(''), k = s.trim(), tr = look(k);
    if (tr != null) toks.splice(a, b - a + 1, s.replace(k, () => tr));
  }
  const attrEsc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  for (let i = 0; i < toks.length; i++) { const t = toks[i]; if (t[0] !== '<' || /^<(script|style|!--)/i.test(t)) continue;
    toks[i] = t.replace(new RegExp('(\\s(?:' + ATTRS.join('|') + ')=")([^"]*)(")', 'g'), (m, p, v, q) => { if (!H.test(v)) return m; const tr = look(v); return tr == null ? m : p + attrEsc(tr) + q; }); }
  return toks.join('');
}
const PLEX = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500;700&display=swap" rel="stylesheet">`; // Pretendard is for the Korean pages only
function relocate(html, lang, page) { // page sits one folder down
  return html
    .replace(/<link rel="stylesheet" href="fonts\/pretendard\/pretendard\.css">/, PLEX)
    .replace(/<html lang="ko">/, `<html lang="${LANGS[lang]}">`)
    .replace(/(href|src)="(style\.css|config\.js|og\.png|hero-palm\.webp|guide\/)/g, '$1="../$2')
    .replace(/<meta property="og:url" content="https:\/\/palm\.databasedtalk\.com\/">/, `<meta property="og:url" content="https://palm.databasedtalk.com/${lang}/${page === 'index.html' ? '' : page}">`)
    .replace(/<a class="brand" href="">/g, '<a class="brand" href="./">').replace(/<a class="btn primary" href="">/g, '<a class="btn primary" href="./">');
}


/* ---------- world film leads for the non-Korean sites ---------- */
function globalFilms(lang) {
  const dir = path.join(__dirname, 'films'), bf = path.join(dir, 'base.txt'), lf = path.join(dir, lang + '.txt');
  if (!fs.existsSync(bf) || !fs.existsSync(lf)) return null;
  const rows = f => fs.readFileSync(f, 'utf8').split('\n').filter(l => l.trim()).map(l => l.split('|').map(x => x.trim()));
  const base = rows(bf), txt = Object.fromEntries(rows(lf).map(r => [r[0], r]));
  const bias = fs.existsSync(path.join(dir, 'bias.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'bias.json'), 'utf8')) : {};
  const out = [];
  for (const [id, y, w, f] of base) {
    const t = txt[id]; if (!t || t.length !== 8) { console.log(lang, 'film text missing:', id); return null; }
    const feat = {}; for (const kv of (f || '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); feat[k] = v === 'true' ? true : v; }
    out.push({id, actor:t[1], name:t[2], film:t[3], y:+y, w:w.split(',').map(Number), f:feat, log:t[4], acts:t.slice(5, 8)});
  }
  return {js:'const MOVIES = ' + JSON.stringify(out) + ';\nconst MOVIE_BIAS = ' + JSON.stringify(bias) + ';\n', n:out.length};
}

/* ---------- main ---------- */
const appSrc = rd('app.js'), pages = ['index.html', 'privacy.html'];
if (process.argv.includes('--keys')) {
  const seen = new Set(), keys = [];
  for (const k of [...jsKeys(appSrc), ...pages.flatMap(p => htmlKeys(rd(p)))]) if (!seen.has(k)) { seen.add(k); keys.push(k); }
  fs.writeFileSync(path.join(__dirname, 'keys.json'), JSON.stringify(keys, null, 1));
  console.log(keys.length, 'keys');
  process.exit(0);
}
const only = process.argv.slice(2).filter(a => LANGS[a]);
for (const lang of (only.length ? only : Object.keys(LANGS))) {
  const f = path.join(__dirname, lang + '.json');
  const dict = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  const miss = new Set();
  // other languages use a separate set of world-famous film leads (tools/i18n/films/), not the Korean films
  const films = globalFilms(lang);
  const mStart = appSrc.indexOf('const MOVIES = ['), bStart = appSrc.indexOf('const MOVIE_BIAS'), bEnd = appSrc.indexOf('\n', bStart) + 1;
  const src = films ? appSrc.slice(0, mStart) + films.js + appSrc.slice(bEnd) : appSrc.slice(0, mStart) + 'const MOVIES = [];\nconst MOVIE_BIAS = {};\n' + appSrc.slice(bEnd);
  let js = translateJS(src, dict, miss);
  if (!films) js = js.replace('const MOVIE_ON = true;', 'const MOVIE_ON = false;');
  const mvMiss = films ? [] : ['all'];
  fs.mkdirSync(path.join(ROOT, lang), {recursive:true});
  fs.writeFileSync(path.join(ROOT, lang, 'app.js'), '/* generated by tools/i18n/build.js from ../app.js: edit the Korean source and the dictionary, not this file */\n' + js);
  for (const p of pages) fs.writeFileSync(path.join(ROOT, lang, p), relocate(translateHTML(rd(p), dict, miss), lang, p));
  console.log(lang, 'missing', miss.size, mvMiss.length ? '(film section off: no film list for this language)' : '(film section on)');
  if (miss.size && process.argv.includes('-v')) for (const k of miss) console.log('  ', JSON.stringify(k).slice(0, 120));
}
