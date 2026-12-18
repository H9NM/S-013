const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const FILLERS = new Set(['يا', 'انا', 'اني', 'يعني', 'اكيد', 'طبعا', 'بس', 'كذا', 'the', 'a', 'an']);

function stripPrefix(w: string): string {
  let m = /^(وال|بال|فال|كال)(.{3,})$/.exec(w);
  if (m) return m[2];
  m = /^لل(.{3,})$/.exec(w);
  if (m) return m[1];
  if (w.length >= 5 && w.startsWith('ال')) return w.slice(2);
  return w;
}

/** توحيد النص: التشكيل والتطويل وأشكال الألف والأرقام وحالة الأحرف والمسافات */
export function normalize(input: string): string {
  let t = (input ?? '').normalize('NFKC').toLowerCase();
  t = t.replace(DIACRITICS, '').replace(/\u0640/g, '');
  t = t
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    .replace(/[گ]/g, 'ك')
    .replace(/[ڤ]/g, 'ف')
    .replace(/[پ]/g, 'ب')
    .replace(/[چ]/g, 'ج')
    .replace(/[ژ]/g, 'ز');
  t = t
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
  t = t.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  t = t.replace(/(\p{L})\1{2,}/gu, '$1');
  const all = t.split(/\s+/).filter(Boolean).map(stripPrefix);
  let words = all.filter((w) => !FILLERS.has(w));
  if (!words.length) words = all;
  if (words.length > 1 && words[0] === 'سوره') words = words.slice(1);
  return words.join(' ');
}

export const toKey = (s: string) => normalize(s).replace(/\s+/g, '');

export function levenshtein(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    let rowMin = prev[0];
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
      if (prev[j] < rowMin) rowMin = prev[j];
    }
    if (rowMin > max) return max + 1;
  }
  return prev[b.length];
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const ar = (n: number | string) => String(n).replace(/\d/g, (d) => AR_DIGITS[+d]);
