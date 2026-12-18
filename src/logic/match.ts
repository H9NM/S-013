import type { Round } from '../types';
import { normalize, toKey, levenshtein } from './normalize';
import { conceptsOf, conceptsOfText, isLight } from './lexicon';

export type MatchResult =
  | { kind: 'empty' }
  | { kind: 'correct'; rank: number; form: string }
  | { kind: 'duplicate'; rank: number }
  | { kind: 'ambiguous' }
  | { kind: 'wrong'; key: string }
  | { kind: 'repeat' };

interface IndexedAlias { rank: number; key: string; core: string; words: string[]; form: string }
interface SenseIndex {
  /** كل معاني الخانة (من اسمها وبدائلها) */
  all: Map<number, Set<string>>;
  /** المعاني اللي تخص خانة وحدة بس، وما هي من كلام السؤال نفسه */
  key: Map<number, Set<string>>;
  /** خانات فيها نفي («ما لقيت موقف») */
  negated: Set<number>;
}
interface RoundIndex { aliases: IndexedAlias[]; ambiguous: Set<string>; distractors: Set<string>; phrases: boolean; senses?: SenseIndex }

/** فئات الحياة اليومية والعامية؛ فئات الأسماء (أفلام، مسلسلات، ألعاب) تبقى بالتطابق فقط */
const SENSE_CATS = /^(0[89]|[12]\d|30|33)$/;

const NEGATION = new Set(['ما', 'لا', 'مو', 'مب', 'ماني', 'مافي', 'محد']);

/** كلمات عامة تُهمل عند المقارنة في جولات الحقائق: «بحيرة فيكتوريا» = «فيكتوريا» */
const GENERIC = new Set(
  ['بحيرة', 'جزيرة', 'جزر', 'نهر', 'جبل', 'قمة', 'صحراء', 'مدينة', 'دولة', 'جمهورية', 'مملكة', 'سورة', 'برج', 'نادي', 'منتخب', 'فريق', 'لاعب', 'ملعب', 'عملة', 'لغة', 'منطقة', 'عنصر', 'كوكب', 'شهر', 'مسلسل', 'فيلم', 'لعبة', 'شركة', 'مطعم']
    .map(normalize),
);
const coreKey = (words: string[]) => words.filter((w) => !GENERIC.has(w)).join('');

const cache = new WeakMap<Round, RoundIndex>();

export function allForms(a: { name: string; aliases: string[] }): string[] {
  return [a.name, ...a.aliases];
}

export function indexRound(round: Round): RoundIndex {
  let idx = cache.get(round);
  if (idx) return idx;
  const aliases: IndexedAlias[] = [];
  for (const ans of round.answers) {
    const seen = new Set<string>();
    for (const form of allForms(ans)) {
      const n = normalize(form);
      const key = n.replace(/\s+/g, '');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const words = n.split(' ');
      aliases.push({ rank: ans.rank, key, core: coreKey(words) || key, words, form });
    }
  }
  idx = {
    aliases,
    ambiguous: new Set((round.ambiguous ?? []).map(toKey)),
    distractors: new Set((round.distractors ?? []).map(toKey)),
    phrases: round.type === 'opinion' || round.type === 'colloquial',
  };
  if (idx.phrases && SENSE_CATS.test(round.cat) && !normalize(round.question).startsWith('مين')) idx.senses = indexSenses(round);
  cache.set(round, idx);
  return idx;
}

function indexSenses(round: Round): SenseIndex {
  const all = new Map<number, Set<string>>();
  const negated = new Set<number>();
  const owners = new Map<string, Set<number>>();
  for (const ans of round.answers) {
    const set = all.get(ans.rank) ?? new Set<string>();
    all.set(ans.rank, set);
    for (const form of allForms(ans)) {
      for (const w of normalize(form).split(' ')) {
        if (NEGATION.has(w)) negated.add(ans.rank);
        for (const c of conceptsOf(w)) set.add(c);
      }
    }
    for (const c of set) {
      const o = owners.get(c) ?? new Set<number>();
      o.add(ans.rank);
      owners.set(c, o);
    }
  }
  const asked = conceptsOfText(round.question);
  const key = new Map<number, Set<string>>();
  for (const [rank, set] of all) {
    key.set(rank, new Set([...set].filter((c) => owners.get(c)!.size === 1 && !asked.has(c))));
  }
  return { all, key, negated };
}

/**
 * ٦) إجابة قريبة في المعنى (رأي الناس والعامية فقط): «أتسوق» أو «أتقضى» = «السوق الحرة».
 * تنقبل إذا كانت كلمات اللاعب تحمل معنى يخص خانة وحدة بس في هذا السؤال.
 * لو لمست معاني أكثر من خانة تنطلب زيادة توضيح بدون خصم.
 */
/** للفحص والاختبارات: الخطوة السادسة لحالها */
export function senseOnly(round: Round, guess: string) {
  return senseRank(round, indexRound(round), normalize(guess).split(' '));
}

function senseRank(round: Round, idx: RoundIndex, words: string[]): { rank?: number; ambiguous?: boolean } {
  const senses = idx.senses;
  if (!senses) return {};
  const perWord = words.map((w) => conceptsOf(w));
  const guess = new Set(perWord.flat());
  if (!guess.size) return {};
  const negated = words.some((w) => NEGATION.has(w));
  const hits: { rank: number; via: string[] }[] = [];
  for (const [rank, key] of senses.key) {
    const via = [...guess].filter((c) => key.has(c));
    if (via.length) hits.push({ rank, via });
  }
  if (hits.length > 1) return { ambiguous: true };
  if (!hits.length) return {};
  const { rank, via } = hits[0];
  if (negated !== senses.negated.has(rank)) return {};
  // فعل عام لحاله («أشرب») ما يكفي إذا معه شي ثاني معروف ما يخص الخانة («أشرب شاي»)
  if (via.every(isLight)) {
    const all = senses.all.get(rank)!;
    if (perWord.some((cs) => cs.length && !cs.some((c) => all.has(c)))) return {};
  }
  return { rank };
}

function containsSeq(hay: string[], needle: string[]): boolean {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

export interface FindResult { rank?: number; form?: string; ambiguous?: boolean; key: string }

/** يحدد الخانة التي يطابقها التخمين: خانة واحدة فقط، أو التباس، أو لا شيء */
export function findRank(round: Round, guess: string): FindResult {
  const n = normalize(guess);
  const key = n.replace(/\s+/g, '');
  if (!key) return { key };
  const idx = indexRound(round);
  const pick = (hits: IndexedAlias[]): FindResult | null => {
    const ranks = new Set(hits.map((h) => h.rank));
    if (ranks.size === 1) return { rank: hits[0].rank, form: hits[0].form, key };
    if (ranks.size > 1) return { ambiguous: true, key };
    return null;
  };

  // ١) تطابق تام مع الاسم أو أحد البدائل
  const exact = pick(idx.aliases.filter((a) => a.key === key));
  if (exact) return exact;
  // ٢) أسماء مشتركة تحتاج تحديد، وإجابات خاطئة معروفة قريبة من الصحيحة
  if (idx.ambiguous.has(key)) return { ambiguous: true, key };
  if (idx.distractors.has(key)) return { key };
  const words = n.split(' ');
  // ٣) بعد إهمال الكلمات العامة مثل «بحيرة» و«سورة»
  const gCore = coreKey(words);
  if (gCore && gCore !== key) {
    const core = pick(idx.aliases.filter((a) => a.core === gCore));
    if (core) return core;
  }
  // ٤) جملة طبيعية تحتوي بديلًا كاملًا (في رأي الناس والعامية فقط).
  //    لا نقبل العكس: كلمة قصيرة من داخل عبارة أطول لا تكفي.
  if (idx.phrases) {
    const c = pick(
      idx.aliases.filter(
        (a) =>
          a.key.length >= 4 &&
          words.length > a.words.length &&
          words.length - a.words.length <= (a.words.length === 1 ? 1 : 2) &&
          containsSeq(words, a.words) &&
          !words.some((w) => NEGATION.has(w) && !a.words.includes(w)),
      ),
    );
    if (c) return c;
  }
  // ٥) خطأ إملائي بسيط في الأسماء الطويلة
  if (key.length >= 5) {
    let best = 99;
    let hits: IndexedAlias[] = [];
    for (const a of idx.aliases) {
      if (a.key.length < 5) continue;
      const max = a.key.length >= 9 ? 2 : 1;
      const d = levenshtein(key, a.key, max);
      if (d > max) continue;
      if (d < best) { best = d; hits = [a]; }
      else if (d === best) hits.push(a);
    }
    const f = pick(hits);
    if (f) return f;
  }
  // ٦) قريبة في المعنى
  if (idx.phrases) {
    const sense = senseRank(round, idx, words);
    if (sense.ambiguous) return { ambiguous: true, key };
    if (sense.rank !== undefined) {
      const ans = round.answers.find((a) => a.rank === sense.rank)!;
      return { rank: sense.rank, form: ans.name, key };
    }
  }
  return { key };
}

export function matchGuess(round: Round, guess: string, found: Set<number>, wrongKeys: string[]): MatchResult {
  const r = findRank(round, guess);
  if (!r.key) return { kind: 'empty' };
  if (r.ambiguous) return { kind: 'ambiguous' };
  if (r.rank !== undefined) return found.has(r.rank) ? { kind: 'duplicate', rank: r.rank } : { kind: 'correct', rank: r.rank, form: r.form! };
  if (wrongKeys.includes(r.key)) return { kind: 'repeat' };
  return { kind: 'wrong', key: r.key };
}
