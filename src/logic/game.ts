import { CATEGORIES, ROUND_BY_ID, READY_IDS, readyInCategory } from '../data';
import type { Round } from '../types';
import { matchGuess, type MatchResult } from './match';
import { shuffle, type Rng, type SelectionConfig } from './draw';

export const POINTS = 10;

/** نقاط الإجابة: في الفرق حسب رتبتها (الأولى ١٠ … العاشرة ١)، والفردي بلا نقاط (يطلع «صح» بس) */
export const pointsFor = (mode: Mode, rank: number) => (mode === 'teams' ? 11 - rank : 0);
export const MAX_MISTAKES = 5;

export type Mode = 'solo' | 'teams';
/** sequence: سؤال ورا سؤال · board: لوحة فئات يختار منها كل دور سؤاله */
export type Layout = 'sequence' | 'board';

export interface Team { id: string; name: string; color: string; symbol: string; score: number }

export interface FoundSlot { by: number | null; form: string }

export interface QuestionState {
  id: string;
  found: Record<number, FoundSlot>;
  wrongKeys: string[];
  mistakes: number;
  status: 'playing' | 'won' | 'lost' | 'skipped';
  /** رقم الفريق صاحب الدور (في الفردي دائمًا ٠) */
  turn: number;
}

export interface Outcome { id: string; status: 'won' | 'lost' | 'skipped'; found: number; points: number[] }

export interface Session {
  v: 1;
  mode: Mode;
  layout?: Layout;
  teams: Team[];
  soloScore: number;
  config: SelectionConfig;
  /** معرّفات الأسئلة مثبتة عند البدء: التحديث لا يغيّر السحب */
  queue: string[];
  index: number;
  q: QuestionState;
  history: Outcome[];
  /** الفريق البادئ يُسحب مرة واحدة ثم يتناوب كل سؤال */
  startTeam: number;
  phase: 'playing' | 'board' | 'exhausted' | 'finished';
  /** معرّفات تُخطّيت: لا ترجع في هذه الجلسة */
  skipped: string[];
  createdAt: number;
}

export const round = (s: Session): Round => ROUND_BY_ID.get(s.q.id)!;

const teamCount = (s: Pick<Session, 'mode' | 'teams'>) => (s.mode === 'teams' ? s.teams.length : 1);

function freshQuestion(s: Pick<Session, 'mode' | 'teams' | 'startTeam'>, id: string, index: number): QuestionState {
  const n = teamCount(s);
  return { id, found: {}, wrongKeys: [], mistakes: 0, status: 'playing', turn: (s.startTeam + index) % n };
}

export function createSession(opts: {
  mode: Mode;
  layout?: Layout;
  teams?: Omit<Team, 'score'>[];
  config: SelectionConfig;
  queue: string[];
  rng?: Rng;
  now?: number;
}): Session {
  if (!opts.queue.length) throw new Error('لا توجد أسئلة');
  const ids = opts.queue.filter((id, i, a) => READY_IDS.has(id) && a.indexOf(id) === i);
  const teams = opts.mode === 'teams' ? (opts.teams ?? []).map((t) => ({ ...t, score: 0 })) : [];
  if (opts.mode === 'teams' && (teams.length < 2 || teams.length > 4)) throw new Error('عدد الفرق من ٢ إلى ٤');
  const rng = opts.rng ?? Math.random;
  const startTeam = opts.mode === 'teams' ? Math.floor(rng() * teams.length) : 0;
  const base = { mode: opts.mode, teams, startTeam };
  return {
    v: 1,
    ...base,
    layout: opts.layout ?? 'sequence',
    soloScore: 0,
    config: opts.config,
    queue: ids,
    index: 0,
    q: freshQuestion(base, ids[0], 0),
    history: [],
    phase: opts.layout === 'board' ? 'board' : 'playing',
    skipped: [],
    createdAt: opts.now ?? Date.now(),
  };
}

export const foundCount = (q: QuestionState) => Object.keys(q.found).length;
export const isBoard = (s: Pick<Session, 'layout'>) => s.layout === 'board';

/** خانات اللوحة اللي ما انلعبت (بدون السؤال المفتوح الآن) */
export function openCells(s: Session): string[] {
  const done = new Set(s.history.map((h) => h.id));
  return s.queue.filter((id) => !done.has(id) && !(s.phase === 'playing' && id === s.q.id));
}

export const isLast = (s: Session) => (isBoard(s) ? openCells(s).length === 0 : s.index >= s.queue.length - 1);

/** رقم السؤال الحالي في الجلسة (١ = الأول) */
export const ordinal = (s: Session) => (isBoard(s) ? s.history.filter((h) => h.id !== s.q.id).length + 1 : s.index + 1);

/** الفريق اللي يختار من اللوحة الآن: يتناوب مع كل سؤال */
export const pickerTeam = (s: Session) => (s.startTeam + s.history.length) % teamCount(s);
export const totalScore = (s: Session) => (s.mode === 'solo' ? s.soloScore : s.teams.reduce((a, t) => a + t.score, 0));

function pointsOf(s: Session, q: QuestionState): number[] {
  const pts = new Array(teamCount(s)).fill(0);
  for (const [rank, f] of Object.entries(q.found)) pts[f.by ?? 0] += pointsFor(s.mode, Number(rank));
  return pts;
}

function record(s: Session, q: QuestionState): Outcome[] {
  if (q.status === 'playing') return s.history;
  return [...s.history.filter((h) => h.id !== q.id), { id: q.id, status: q.status, found: foundCount(q), points: pointsOf(s, q) }];
}

export interface GuessOutcome { session: Session; result: MatchResult }

/** تخمين: الدور يتحرك فقط بعد إجابة صحيحة أو خاطئة، لا بعد مكرر أو فارغ أو ملتبس */
export function guess(s: Session, text: string): GuessOutcome {
  if (s.phase !== 'playing' || s.q.status !== 'playing') return { session: s, result: { kind: 'empty' } };
  const r = round(s);
  const found = new Set(Object.keys(s.q.found).map(Number));
  const result = matchGuess(r, text, found, s.q.wrongKeys);
  const n = teamCount(s);
  if (result.kind === 'correct') {
    const by = s.mode === 'teams' ? s.q.turn : null;
    const foundMap = { ...s.q.found, [result.rank]: { by, form: result.form } };
    const won = Object.keys(foundMap).length === r.answers.length;
    const q: QuestionState = { ...s.q, found: foundMap, turn: (s.q.turn + 1) % n, status: won ? 'won' : 'playing' };
    const gain = pointsFor(s.mode, result.rank);
    const teams = s.mode === 'teams' ? s.teams.map((t, i) => (i === by ? { ...t, score: t.score + gain } : t)) : s.teams;
    const soloScore = s.mode === 'solo' ? s.soloScore + gain : s.soloScore;
    const next = { ...s, teams, soloScore, q };
    return { session: { ...next, history: record(next, q) }, result };
  }
  if (result.kind === 'wrong') {
    const mistakes = s.q.mistakes + 1;
    const q: QuestionState = {
      ...s.q,
      mistakes,
      wrongKeys: [...s.q.wrongKeys, result.key],
      turn: (s.q.turn + 1) % n,
      status: mistakes >= MAX_MISTAKES ? 'lost' : 'playing',
    };
    const next = { ...s, q };
    return { session: { ...next, history: record(next, q) }, result };
  }
  return { session: s, result };
}

function openAt(s: Session, index: number): Session {
  if (index >= s.queue.length) return { ...s, phase: 'exhausted' };
  const order = isBoard(s) ? s.history.length : index;
  return { ...s, index, q: freshQuestion(s, s.queue[index], order), phase: 'playing' };
}

/**
 * تخطّي السؤال الحالي: ينهيه للجميع بلا خصم ولا كشف ولا تمرير دور،
 * ويفتح التالي مباشرة. expectedIndex يمنع التخطي المزدوج بالنقر السريع.
 */
export function skip(s: Session, expectedIndex: number): Session {
  if (s.phase !== 'playing' || s.index !== expectedIndex || s.q.status !== 'playing') return s;
  const q: QuestionState = { ...s.q, status: 'skipped' };
  const after = { ...s, q, skipped: [...s.skipped, s.q.id] };
  const withHist = { ...after, history: record(after, q) };
  if (isBoard(s)) return { ...withHist, phase: openCells(withHist).length ? 'board' : 'exhausted' };
  return openAt(withHist, s.index + 1);
}

/** السؤال التالي بعد انتهاء الجولة (فوز أو خسارة) */
export function next(s: Session, expectedIndex: number): Session {
  if (s.phase !== 'playing' || s.index !== expectedIndex || s.q.status === 'playing') return s;
  if (isLast(s)) return { ...s, phase: 'finished' };
  if (isBoard(s)) return { ...s, phase: 'board' };
  return openAt(s, s.index + 1);
}

/** فتح خانة من اللوحة: مرة وحدة فقط، ولا تنفتح خانة انلعبت */
export function openCell(s: Session, id: string): Session {
  if (!isBoard(s) || s.phase !== 'board' || !openCells(s).includes(id)) return s;
  return openAt(s, s.queue.indexOf(id));
}

/** الأسئلة المتبقية في الفئات نفسها (لم تُستخدم في هذه الجلسة) */
export function remainingSameCategories(s: Session, played: ReadonlySet<string> = new Set()): { fresh: string[]; all: string[] } {
  const used = new Set(s.queue);
  // القيم السريع يسحب من كل الفئات
  const cats = s.config.kind === 'quick' && !s.config.categories.length ? CATEGORIES.map((c) => c.id) : s.config.categories;
  const all = cats.flatMap((c) => readyInCategory(c)).filter((id) => !used.has(id));
  return { fresh: all.filter((id) => !played.has(id)), all };
}

/** «سؤال جديد من نفس الفئات»: غير الملعوب أولًا، ولا يكرر سؤالًا من الجلسة */
export function addFromSameCategories(s: Session, played: ReadonlySet<string> = new Set(), rng: Rng = Math.random): Session | null {
  const { fresh, all } = remainingSameCategories(s, played);
  const pool = fresh.length ? fresh : all;
  if (!pool.length) return null;
  const id = shuffle(pool, rng)[0];
  const withQ = { ...s, queue: [...s.queue, id] };
  return openAt(withQ, s.queue.length);
}

export function finish(s: Session): Session {
  return { ...s, phase: 'finished' };
}

export interface Ranking { team: Team; place: number }

/** ترتيب الفرق مع إعلان الفوز المشترك عند التعادل */
export function ranking(s: Session): { list: Ranking[]; winners: Team[] } {
  const sorted = [...s.teams].sort((a, b) => b.score - a.score);
  const list = sorted.map((team) => ({ team, place: sorted.findIndex((t) => t.score === team.score) + 1 }));
  const top = sorted[0]?.score ?? 0;
  return { list, winners: sorted.filter((t) => t.score === top) };
}

export function summary(s: Session) {
  const completed = s.history.filter((h) => h.status !== 'skipped');
  return {
    played: s.history.length,
    won: s.history.filter((h) => h.status === 'won').length,
    lost: s.history.filter((h) => h.status === 'lost').length,
    completed: completed.length,
    skipped: s.history.filter((h) => h.status === 'skipped').length,
    found: s.history.reduce((a, h) => a + h.found, 0),
  };
}

/* ───────── الحفظ المحلي ───────── */

export const SESSION_KEY = 'top10.session';
export const PLAYED_KEY = 'top10.played';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const store = (): Store | null => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
};

export function serialize(s: Session): string { return JSON.stringify(s); }

export function deserialize(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Session;
    if (s?.v !== 1 || !Array.isArray(s.queue) || !s.q || !ROUND_BY_ID.has(s.q.id)) return null;
    // سؤال متخطّى لا يرجع بعد التحديث
    if (s.phase === 'playing' && s.skipped.includes(s.q.id)) {
      if (isBoard(s)) return { ...s, phase: openCells({ ...s, phase: 'board' }).length ? 'board' : 'exhausted' };
      const idx = s.queue.findIndex((id, i) => i > s.index && !s.skipped.includes(id));
      return idx < 0 ? { ...s, phase: 'exhausted' } : openAt(s, idx);
    }
    return s;
  } catch {
    return null;
  }
}

export function saveSession(s: Session | null, st: Store | null = store()) {
  if (!st) return;
  try {
    if (!s) st.removeItem(SESSION_KEY);
    else st.setItem(SESSION_KEY, serialize(s));
  } catch { /* مساحة ممتلئة: نتجاهل */ }
}

export function loadSession(st: Store | null = store()): Session | null {
  return st ? deserialize(st.getItem(SESSION_KEY)) : null;
}

export function loadPlayed(st: Store | null = store()): Set<string> {
  try { return new Set(JSON.parse(st?.getItem(PLAYED_KEY) ?? '[]')); } catch { return new Set(); }
}

export function markPlayed(ids: string[], st: Store | null = store()) {
  if (!st || !ids.length) return;
  const p = loadPlayed(st);
  ids.forEach((id) => p.add(id));
  try { st.setItem(PLAYED_KEY, JSON.stringify([...p])); } catch { /* */ }
}
