/**
 * Language support (v1.189.0). The game's texts are written in English; other languages are
 * dictionaries keyed by the English text (src/i18n/<lang>.ts).
 *
 * Two ways a text gets translated:
 *  - t(s) in code (canvas text, confirm() dialogs, anything not in the page);
 *  - everything in the page (lobby, HUD, inventory, results…) is translated AUTOMATICALLY by a
 *    MutationObserver (startDomI18n): each text node / title / placeholder is looked up when it
 *    appears or changes. The English original is remembered, so switching back works.
 *
 * Dictionary keys may hold {} placeholders ("{} min ago"): they match any text and the parts are
 * put into the translation in order ({} or {1} {2} … to reorder). A value may also be a function
 * of the parts (Latvian plurals). Parts are translated too (item names inside a message).
 * Leading symbols (emoji, ▶, ✕ …) and trailing ":"/"…" are kept and the rest looked up.
 * Mark an element data-noi18n to leave it (and its children) alone (player names).
 */
import { LV } from './i18n/lv';

export type LangId = 'en' | 'lv';
type Val = string | ((...g: string[]) => string);
export type Dict = Record<string, Val>;

const FLAG_EN = `<svg viewBox="0 0 60 30" aria-hidden="true"><clipPath id="fgE"><path d="M0 0v30h60V0z"/></clipPath><clipPath id="fgT"><path d="M30 15h30v15zv15H0zH0V0zV0h30z"/></clipPath><g clip-path="url(#fgE)"><path d="M0 0v30h60V0z" fill="#012169"/><path d="M0 0l60 30m0-30L0 30" stroke="#fff" stroke-width="6"/><path d="M0 0l60 30m0-30L0 30" clip-path="url(#fgT)" stroke="#C8102E" stroke-width="4"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></g></svg>`;
const FLAG_LV = `<svg viewBox="0 0 20 10" aria-hidden="true"><path fill="#9E3039" d="M0 0h20v10H0z"/><path fill="#fff" d="M0 4h20v2H0z"/></svg>`;

export const LANGS: { id: LangId; name: string; flag: string }[] = [
  { id: 'en', name: 'English', flag: FLAG_EN },
  { id: 'lv', name: 'Latviešu', flag: FLAG_LV },
];
const DICTS: Partial<Record<LangId, Dict>> = { lv: LV };

function first(): LangId {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'lv') return q;
    const s = localStorage.getItem('ext_lang');
    if (s === 'en' || s === 'lv') return s;
  } catch { /* */ }
  try { if (/^lv\b/i.test(navigator.language || '')) return 'lv'; } catch { /* */ }
  return 'en';
}

let cur: LangId = typeof window === 'undefined' ? 'en' : first();
const listeners: ((l: LangId) => void)[] = [];
export const lang = () => cur;
export function onLang(cb: (l: LangId) => void) { listeners.push(cb); }
export function setLang(l: LangId) {
  if (l === cur || !LANGS.some((x) => x.id === l)) return;
  cur = l;
  try { localStorage.setItem('ext_lang', l); } catch { /* */ }
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  cache.clear();
  retranslate();
  for (const f of listeners) f(l);
}

// ------------------------------------------------------------------ dictionary compile
interface Pat { re: RegExp; v: Val }
const compiled = new Map<LangId, { exact: Map<string, Val>; pats: Pat[] }>();
const esc = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
function comp(l: LangId) {
  let c = compiled.get(l);
  if (c) return c;
  const exact = new Map<string, Val>(), pats: Pat[] = [];
  for (const [k, v] of Object.entries(DICTS[l] ?? {})) {
    if (k.includes('{}')) pats.push({ re: new RegExp('^' + k.split('{}').map(esc).join('(.*?)') + '$', 's'), v });
    else exact.set(k, v);
  }
  // longer patterns first (more specific)
  pats.sort((a, b) => b.re.source.length - a.re.source.length);
  c = { exact, pats };
  compiled.set(l, c);
  return c;
}
function fill(v: Val, g: string[]) {
  if (typeof v === 'function') return v(...g);
  let i = 0;
  return v.replace(/\{(\d*)\}/g, (_m, n) => (n ? g[+n - 1] : g[i++]) ?? '');
}

const cache = new Map<string, string>();
const LETTER = /\p{L}/u;
/** Missing texts seen while a non-English language is on (for the dictionary work). */
export const missing = new Set<string>();

function look(s: string, depth: number): string | null {
  const c = comp(cur);
  const e = c.exact.get(s);
  if (e !== undefined) return typeof e === 'function' ? e() : e;
  for (const p of c.pats) {
    const m = p.re.exec(s);
    if (m) return fill(p.v, m.slice(1).map((g) => (depth < 3 ? core(g, depth + 1) : g)));
  }
  return null;
}
/** Translate keeping the leading symbols / spaces and trailing punctuation. */
function core(s: string, depth = 0): string {
  if (!LETTER.test(s)) return s;
  const r = look(s, depth);
  if (r !== null) return r;
  const m = /^([^\p{L}\d"'(]*)(.*?)([\s:…!?.]*)$/su.exec(s);
  if (m && (m[1] || m[3]) && m[2]) {
    const r2 = look(m[2], depth);
    if (r2 !== null) return m[1] + r2 + m[3];
  }
  if (depth === 0) missing.add(s);
  return s;
}

/** Translate one text (English in, current language out). */
export function t(s: string): string {
  if (cur === 'en' || !s) return s;
  let o = cache.get(s);
  if (o === undefined) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
    o = m[2] ? m[1] + core(m[2].replace(/\s+/g, ' ')) + m[3] : s;
    if (o === m[1] + m[2].replace(/\s+/g, ' ') + m[3]) o = s;
    if (cache.size > 6000) cache.clear();
    cache.set(s, o);
  }
  return o;
}
/** t() with {} filled from the arguments: tf('{} min ago', 5). */
export function tf(s: string, ...a: (string | number)[]) {
  let i = 0;
  return t(s.replace(/\{\}/g, () => String(a[i++] ?? '')));
}
/** Latvian plural helper: 1, 21, 31 … take the singular. */
export const lvPl = (n: number | string, one: string, many: string) => {
  const k = Math.abs(Math.floor(+n));
  return k % 10 === 1 && k % 100 !== 11 ? one : many;
};

// ------------------------------------------------------------------ the page
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
const textSrc = new WeakMap<Text, { s: string; o: string }>();
const attrSrc = new WeakMap<Element, Record<string, { s: string; o: string }>>();
let obs: MutationObserver | null = null;

function skip(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    const tn = e.tagName;
    if (tn === 'SCRIPT' || tn === 'STYLE' || tn === 'TEXTAREA' || tn === 'svg' || tn === 'SVG') return true;
    if (e.hasAttribute('data-noi18n')) return true;
  }
  return false;
}
function doText(n: Text) {
  const v = n.data;
  if (!v || !LETTER.test(v)) return;
  if (skip(n.parentElement)) return;
  const r = textSrc.get(n);
  const s = r && v === r.o ? r.s : v;
  const o = t(s);
  textSrc.set(n, { s, o });
  if (o !== v) n.data = o;
}
function doAttr(el: Element, a: string) {
  const v = el.getAttribute(a);
  if (!v || !LETTER.test(v)) return;
  if (skip(el)) return;
  let rec = attrSrc.get(el);
  if (!rec) attrSrc.set(el, (rec = {}));
  const r = rec[a];
  const s = r && v === r.o ? r.s : v;
  const o = t(s);
  rec[a] = { s, o };
  if (o !== v) el.setAttribute(a, o);
}
function walk(root: Node) {
  if (root.nodeType === 3) { doText(root as Text); return; }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  if (root.nodeType === 1) {
    const el = root as Element;
    if (skip(el)) return;
    for (const a of ATTRS) if (el.hasAttribute(a)) doAttr(el, a);
  }
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === 3) doText(n as Text);
    else for (const a of ATTRS) if ((n as Element).hasAttribute(a)) doAttr(n as Element, a);
  }
}
function retranslate() {
  if (typeof document === 'undefined' || !obs) return;
  walk(document.body);
  obs.takeRecords();
}
/** Start translating the page (call once, early). */
export function startDomI18n() {
  if (obs || typeof document === 'undefined') return;
  document.documentElement.lang = cur;
  obs = new MutationObserver((recs) => {
    if (cur === 'en' && !anyTranslated) return;
    for (const r of recs) {
      if (r.type === 'characterData') doText(r.target as Text);
      else if (r.type === 'attributes') doAttr(r.target as Element, r.attributeName!);
      else r.addedNodes.forEach(walk);
    }
    obs!.takeRecords();
  });
  obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  walk(document.body);
  if (typeof window !== 'undefined') (window as any).__i18n = { missing, t, setLang, lang };
}
// once a page has been in another language, keep watching in English too (restores originals)
let anyTranslated = false;
onLang(() => { anyTranslated = true; });
if (cur !== 'en') anyTranslated = true;
