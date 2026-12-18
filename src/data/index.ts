import catalog from './catalog.json';
import type { Category, FilterKey, Round } from '../types';
import type { RoundDef } from './helpers';
import { FACT_ROUNDS } from './rounds/facts';
import { RELIGIOUS_ROUNDS } from './rounds/religious';
import { PEOPLE_A } from './rounds/people-a';
import { PEOPLE_B } from './rounds/people-b';
import { PEOPLE_C } from './rounds/people-c';
import { PEOPLE_D } from './rounds/people-d';
import { MEDIA_ROUNDS } from './rounds/media';

interface CatalogCat { id: string; name: string; rounds: { id: string; title: string }[] }

/** رمز أصلي (إيموجي) وفلاتر لكل فئة */
const META: Record<string, [string, FilterKey[]]> = {
  '01': ['🌍', ['general']], '02': ['⚽', ['football']], '03': ['🏆', ['football', 'general']],
  '04': ['🎮', ['games', 'general']], '05': ['🎬', ['movies', 'series', 'general']], '06': ['🔬', ['general']],
  '07': ['📊', ['general']], '08': ['🗣️', ['people']], '09': ['🏠', ['people']], '10': ['🍲', ['people']],
  '11': ['🚗', ['people']], '12': ['📱', ['people']], '13': ['🎉', ['people']], '14': ['😅', ['people', 'slang']],
  '15': ['👥', ['people']], '16': ['🎲', ['people']], '17': ['☕', ['people', 'slang']], '18': ['🔥', ['people']],
  '19': ['🌙', ['people']], '20': ['🥘', ['people']], '21': ['📻', ['people', 'slang']], '22': ['💬', ['slang', 'people']],
  '23': ['💍', ['people']], '24': ['🎒', ['people']], '25': ['🛣️', ['people']], '26': ['📣', ['football', 'people']],
  '27': ['💸', ['people']], '28': ['🧴', ['people']], '29': ['⛅', ['people']], '30': ['📞', ['people', 'slang']],
  '31': ['📖', ['religious']], '32': ['🧠', ['general']], '33': ['🇸🇦', ['slang']], '34': ['🕹️', ['games']],
  '35': ['🍿', ['movies']], '36': ['📺', ['series']],
};

export const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'general', label: 'عامّة' }, { key: 'slang', label: 'عاميّة' }, { key: 'religious', label: 'دينيّة' },
  { key: 'football', label: 'كرويّة' }, { key: 'games', label: 'ألعاب' }, { key: 'movies', label: 'أفلام' },
  { key: 'series', label: 'مسلسلات' }, { key: 'people', label: 'رأي الناس' },
];

export const ALL_DEFS: RoundDef[] = [...FACT_ROUNDS, ...RELIGIOUS_ROUNDS, ...PEOPLE_A, ...PEOPLE_B, ...PEOPLE_C, ...PEOPLE_D, ...MEDIA_ROUNDS];

const defById = new Map<string, RoundDef>();
for (const d of ALL_DEFS) {
  if (defById.has(d.id)) throw new Error(`تعريف مكرر للجولة ${d.id}`);
  defById.set(d.id, d);
}

export const CATEGORIES: Category[] = (catalog as CatalogCat[]).map((c) => ({
  id: c.id, name: c.name, icon: META[c.id]?.[0] ?? '❓', filters: META[c.id]?.[1] ?? [], roundIds: c.rounds.map((r) => r.id),
}));

export const ROUNDS: Round[] = (catalog as CatalogCat[]).flatMap((c) =>
  c.rounds.map((r): Round => {
    const d = defById.get(r.id);
    if (!d) return { id: r.id, cat: c.id, title: r.title, question: r.title, criterion: '', type: 'stats', label: 'بيانات موثّقة', status: 'review', reviewNote: 'لم تُبنَ إجاباتها بعد', answers: [] };
    return { ...d, cat: c.id, title: r.title };
  }),
);

/** تعريفات لا تقابل أي معرّف في الفهرس (يكشفها الاختبار) */
export const ORPHAN_DEFS = ALL_DEFS.filter((d) => !ROUNDS.some((r) => r.id === d.id)).map((d) => d.id);

export const ROUND_BY_ID = new Map(ROUNDS.map((r) => [r.id, r]));
export const CATEGORY_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));
export const isReady = (r: Round) => r.status === 'ready' && r.answers.length === 10;
export const READY_IDS = new Set(ROUNDS.filter(isReady).map((r) => r.id));
export const readyInCategory = (catId: string) => (CATEGORY_BY_ID.get(catId)?.roundIds ?? []).filter((id) => READY_IDS.has(id));
