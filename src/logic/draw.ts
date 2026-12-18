import { CATEGORIES, READY_IDS, ROUND_BY_ID, readyInCategory } from '../data';

export type Rng = () => number;

/** مولّد عشوائي قابل للتكرار (للاختبارات) */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(arr: readonly T[], rng: Rng = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** طريقة اختيار الأسئلة، تُحفظ مع الجلسة لإعادة اللعب بنفس الفئات */
export type SelectionConfig =
  | { kind: 'pick'; categories: string[]; ids: string[]; order?: 'manual' | 'random' }
  | { kind: 'surprise'; categories: string[]; perCat: Record<string, number> }
  | { kind: 'random'; categories: string[]; perCat: Record<string, number> }
  | { kind: 'quick'; categories: string[] };

export interface Shortage { cat: string; wanted: number; fresh: number; total: number }

export interface Plan { ids: string[]; shortages: Shortage[] }

export interface DrawOpts {
  played?: ReadonlySet<string>;
  /** السماح بأسئلة لُعبت في جلسات سابقة */
  allowPlayed?: boolean;
  /** أسئلة مستبعدة نهائيًا (مثل الموجودة في الجلسة الحالية) */
  exclude?: ReadonlySet<string>;
  rng?: Rng;
}

/** يسحب n سؤالًا جاهزًا من فئة: غير الملعوب أولًا، ولا يكرر معرّفًا */
export function drawFromCategory(cat: string, n: number, o: DrawOpts = {}): { ids: string[]; shortage?: Shortage } {
  const rng = o.rng ?? Math.random;
  const played = o.played ?? new Set<string>();
  const pool = readyInCategory(cat).filter((id) => !o.exclude?.has(id));
  const fresh = shuffle(pool.filter((id) => !played.has(id)), rng);
  const old = shuffle(pool.filter((id) => played.has(id)), rng);
  const avail = o.allowPlayed ? [...fresh, ...old] : fresh;
  const ids = avail.slice(0, n);
  const shortage = ids.length < n ? { cat, wanted: n, fresh: fresh.length, total: pool.length } : undefined;
  return { ids, shortage };
}

/** يبني قائمة الأسئلة الثابتة للجلسة. لا يضيف أي فئة خارج config.categories */
export function buildPlan(config: SelectionConfig, o: DrawOpts = {}): Plan {
  const rng = o.rng ?? Math.random;
  const played = o.played ?? new Set<string>();
  const allowed = new Set(config.categories);
  if (config.kind === 'pick') {
    // ترتيب الاختيار اليدوي محفوظ، أو ترتيب عشوائي يُرسم مرة واحدة
    const seen = new Set<string>();
    const ids = config.ids.filter((id) => {
      const r = ROUND_BY_ID.get(id);
      if (!r || !READY_IDS.has(id) || !allowed.has(r.cat) || seen.has(id) || o.exclude?.has(id)) return false;
      seen.add(id);
      return true;
    });
    return { ids: config.order === 'random' ? shuffle(ids, rng) : ids, shortages: [] };
  }
  if (config.kind === 'quick') {
    const cats = config.categories.length ? config.categories : CATEGORIES.map((c) => c.id);
    const pool = cats.flatMap((c) => readyInCategory(c)).filter((id) => !o.exclude?.has(id));
    const fresh = pool.filter((id) => !played.has(id));
    const src = fresh.length ? fresh : o.allowPlayed ? pool : [];
    const shortages: Shortage[] = src.length ? [] : [{ cat: '*', wanted: 1, fresh: 0, total: pool.length }];
    return { ids: src.length ? [src[Math.floor(rng() * src.length)]] : [], shortages };
  }
  const ids: string[] = [];
  const shortages: Shortage[] = [];
  for (const cat of config.categories) {
    const n = config.perCat[cat] ?? 0;
    if (n <= 0) continue;
    const r = drawFromCategory(cat, n, { ...o, rng });
    ids.push(...r.ids);
    if (r.shortage) shortages.push(r.shortage);
  }
  // ترتيب عشوائي يُرسم مرة واحدة فقط ويُثبت في الجلسة
  return { ids: shuffle(ids, rng), shortages };
}

/** عدد الأسئلة المطلوبة في الإعداد */
export function wantedCount(config: SelectionConfig): number {
  if (config.kind === 'pick') return config.ids.length;
  if (config.kind === 'quick') return 1;
  return config.categories.reduce((s, c) => s + (config.perCat[c] ?? 0), 0);
}

/** تقليل العدد لما هو متاح فعلًا */
export function reduceToAvailable(config: SelectionConfig, shortages: Shortage[], allowPlayed: boolean): SelectionConfig {
  if (config.kind !== 'surprise' && config.kind !== 'random') return config;
  const perCat = { ...config.perCat };
  for (const s of shortages) perCat[s.cat] = allowPlayed ? s.total : s.fresh;
  const categories = config.categories.filter((c) => (perCat[c] ?? 0) > 0);
  return { ...config, categories, perCat };
}

/** فئات تحوي على الأقل min أسئلة جاهزة */
export const eligibleCategories = (min = 1) => CATEGORIES.filter((c) => readyInCategory(c.id).length >= min).map((c) => c.id);

/** تشكيلة عشوائية: يحتفظ بالمثبّت ويكمل الباقي من فئات أخرى */
export function randomCategories(count: number, perCat: number, pinned: string[] = [], rng: Rng = Math.random, avoid: string[] = []): string[] {
  const keep = pinned.slice(0, count);
  const pool = shuffle(eligibleCategories(1).filter((c) => !keep.includes(c) && !avoid.includes(c)), rng);
  // نفضّل الفئات التي تكفي للعدد المطلوب
  pool.sort((a, b) => Number(readyInCategory(b).length >= perCat) - Number(readyInCategory(a).length >= perCat));
  return [...keep, ...pool.slice(0, Math.max(0, count - keep.length))];
}

/** تبديل فئة واحدة بفئة أخرى غير موجودة في التشكيلة */
export function swapCategory(current: string[], target: string, perCat: number, rng: Rng = Math.random): string[] {
  const options = eligibleCategories(1).filter((c) => !current.includes(c));
  const good = options.filter((c) => readyInCategory(c).length >= perCat);
  const src = good.length ? good : options;
  if (!src.length) return current;
  const pick = src[Math.floor(rng() * src.length)];
  return current.map((c) => (c === target ? pick : c));
}
