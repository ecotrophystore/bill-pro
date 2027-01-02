// Counts DESIGN.md violations per file. Used by designLint.test.ts (fails when
// a file gets worse) and scripts/designBaseline.ts (locks in improvements).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const HUES = 'gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
export const RULES: Record<string, { re: RegExp; why: string }> = {
  rawColor: { re: new RegExp(`\\b(?:bg|text|border|ring|from|via|to|fill|stroke|divide|outline|placeholder|accent|caret|decoration)-(?:${HUES})-\\d{2,3}\\b`, 'g'), why: 'raw Tailwind colour: use surface/paper/well/ink/secondary/primary/error tokens' },
  hexClass: { re: /-\[#[0-9A-Fa-f]{3,8}\]/g, why: 'hex colour in a class: add or use a token' },
  neoShadow: { re: /\bshadow-neo-[a-z]+|\bneo-(?:card|btn|btn-primary|input|nav-stacked)\b/g, why: 'retired neo shadow: use shadow-card / shadow-panel' },
  genericShadow: { re: /\bshadow-(?:sm|md|lg|xl|2xl)\b/g, why: 'generic shadow: use shadow-card / shadow-card-hover / shadow-panel' },
  rawRadius: { re: /\brounded(?:-[tblrse]{1,2})?-(?:md|lg|xl|2xl|3xl)\b/g, why: 'one-off radius: use rounded-input / rounded-card / rounded-btn' },
  oddTextSize: { re: /\btext-\[(?!11px\])[0-9.]+(?:px|rem)\]/g, why: 'hand-picked text size: use the type scale' },
  heavyWeight: { re: /\bfont-(?:black|extrabold)\b/g, why: 'too heavy: max font-bold' },
  seeThrough: { re: /\bbg-transparent\b[^"`\n]*\bshadow-(?:lg|xl|2xl|card-hover)\b|\bshadow-(?:lg|xl|2xl|card-hover)\b[^"`\n]*\bbg-transparent\b/g, why: 'see-through popup or menu: give it bg-paper' },
  unknownColor: { re: /(?<![\w-])(?:bg|text|border|ring|fill|stroke)-(?:(?:surface|paper|well|ink|primary|secondary|tertiary|success|warning|error)(?!(?:-(?:hover|dark|light))?(?:\/|\b(?!-)))[\w-]*|neo-bg\b)/g, why: 'colour name not in the theme: it renders nothing (e.g. bg-surface0)' },
  glass: { re: /\bbg-transparent\b[^"`\n]*\bbackdrop-blur\b|\bbackdrop-blur(?:-\w+)?\b[^"`\n]*\bbg-transparent\b/g, why: 'glass panel: blur over a see-through background, give it bg-paper' },
  popup: { re: /(?<![\w.])(?:window\.)?(?:alert|confirm|prompt)\(/g, why: 'browser popup: use notify.* or askConfirm()' },
  transitionAll: { re: /\btransition-all\b/g, why: 'transition-all: name the property' },
  gradient: { re: /\bbg-gradient-to-[a-z]+\b/g, why: 'decorative gradient' },
  clickableDiv: { re: /<(?:div|span|li|tr|td)\b[^>]*\sonClick=/g, why: 'clickable div: use <button> or <Link>' },
};

const SKIP = new Set(['src/lib/askConfirm.ts', 'src/utils/designLint.ts']);
export type Counts = Record<string, Record<string, number>>;

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(name) && !/\.test\.ts$/.test(name) && !/\.d\.ts$/.test(name)) out.push(p);
  }
}

export function countFile(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, { re }] of Object.entries(RULES)) {
    const n = (text.match(re) || []).length;
    if (n) out[k] = n;
  }
  return out;
}

export function countAll(root: string): Counts {
  const files: string[] = [];
  walk(join(root, 'src'), files);
  const all: Counts = {};
  for (const f of files.sort()) {
    const rel = relative(root, f).split('\\').join('/');
    if (SKIP.has(rel) || rel.startsWith('src/pages/dev/')) continue;
    const c = countFile(readFileSync(f, 'utf8'));
    if (Object.keys(c).length) all[rel] = c;
  }
  return all;
}

export function worse(now: Counts, base: Counts): string[] {
  const out: string[] = [];
  for (const [file, rules] of Object.entries(now)) {
    for (const [rule, n] of Object.entries(rules)) {
      const was = base[file]?.[rule] ?? 0;
      if (n > was) out.push(`${file}: ${rule} ${was} → ${n} (${RULES[rule].why})`);
    }
  }
  return out;
}

export const total = (c: Counts) => Object.values(c).reduce((s, r) => s + Object.values(r).reduce((a, b) => a + b, 0), 0);
