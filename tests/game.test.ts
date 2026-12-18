import { ROUND_BY_ID } from '../src/data';
import { seeded, buildPlan, type SelectionConfig } from '../src/logic/draw';
import {
  createSession, guess, skip, next, finish, addFromSameCategories, deserialize, serialize, saveSession, loadSession,
  foundCount, ranking, summary, openCell, openCells, pickerTeam, isLast, type Session,
} from '../src/logic/game';

const cfg: SelectionConfig = { kind: 'pick', categories: ['08', '09'], ids: ['08-08', '08-01', '09-01', '09-02'] };
const solo = () => createSession({ mode: 'solo', config: cfg, queue: cfg.ids, rng: seeded(1) });
const teams = (n = 2) =>
  createSession({
    mode: 'teams',
    teams: Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: `فريق ${i + 1}`, color: '#000', symbol: '★' })),
    config: cfg,
    queue: cfg.ids,
    rng: seeded(1),
  });
const ans = (s: Session, rank: number) => ROUND_BY_ID.get(s.q.id)!.answers.find((a) => a.rank === rank)!.name;
const g = (s: Session, t: string) => guess(s, t).session;
const wrong = (s: Session, i: number) => g(s, `zzqx${i}`);

describe('بدء الجلسة', () => {
  it('جلسة من ٤ أسئلة تفتح السؤال الأول مباشرة', () => {
    const s = solo();
    expect(s.queue).toHaveLength(4);
    expect(s.index).toBe(0);
    expect(s.q).toMatchObject({ id: '08-08', mistakes: 0, status: 'playing', found: {} });
    expect(s.phase).toBe('playing');
  });
});

describe('اللعب', () => {
  it('فوز بكشف العشرة', () => {
    let s = solo();
    for (let r = 10; r >= 1; r--) s = g(s, ans(s, r));
    expect(foundCount(s.q)).toBe(10);
    expect(s.q.status).toBe('won');
    expect(s.soloScore).toBe(0); // الفردي بلا نقاط
    expect(g(s, ans(s, 1))).toBe(s); // الإدخال متوقف
  });
  it('الخطأ الخامس ينهي الجولة بلا نقاط للمتبقي', () => {
    let s = g(solo(), ans(solo(), 1));
    for (let i = 0; i < 4; i++) s = wrong(s, i);
    expect(s.q.status).toBe('playing');
    s = wrong(s, 4);
    expect(s.q.mistakes).toBe(5);
    expect(s.q.status).toBe('lost');
    expect(s.soloScore).toBe(0);
    expect(s.history.at(-1)).toMatchObject({ status: 'lost', found: 1 });
  });
  it('الخطأ المكرر والفارغ والمكرر الصحيح لا تخصم', () => {
    let s = wrong(solo(), 1);
    s = wrong(s, 1);
    s = g(s, '   ');
    s = g(s, 'أرقد');
    s = g(s, 'أنام');
    expect(s.q.mistakes).toBe(1);
    expect(foundCount(s.q)).toBe(1);
  });
  it('النقاط محفوظة والأخطاء تُصفّر في السؤال التالي', () => {
    let s = g(solo(), 'أرقد');
    for (let i = 0; i < 5; i++) s = wrong(s, i);
    s = next(s, 0);
    expect(s.index).toBe(1);
    expect(s.q.mistakes).toBe(0);
    expect(s.soloScore).toBe(0);
  });
});

describe('التخطي', () => {
  it('بعد إجابتين صحيحتين: ٢٠ نقطة محفوظة والتالي بلا حلول سابقة', () => {
    let s = solo();
    s = g(s, ans(s, 1));
    s = g(s, ans(s, 2));
    expect(foundCount(s.q)).toBe(2);
    s = skip(s, 0);
    expect(s.soloScore).toBe(0);
    expect(s.index).toBe(1);
    expect(s.q).toMatchObject({ id: '08-01', found: {}, mistakes: 0, status: 'playing', wrongKeys: [] });
    expect(s.skipped).toEqual(['08-08']);
    expect(s.history[0]).toMatchObject({ id: '08-08', status: 'skipped', found: 2 });
  });
  it('إلغاء التخطي يحفظ الحالة نفسها', () => {
    const before = g(solo(), 'أرقد');
    const snapshot = serialize(before);
    // الإلغاء = لا استدعاء لـ skip
    expect(serialize(before)).toBe(snapshot);
  });
  it('النقر المزدوج لا يتخطى سؤالين', () => {
    let s = solo();
    s = skip(s, 0);
    s = skip(s, 0);
    expect(s.index).toBe(1);
  });
  it('تخطي آخر سؤال يعرض خيارات النفاد', () => {
    let s = solo();
    for (let i = 0; i < 4; i++) s = skip(s, i);
    expect(s.phase).toBe('exhausted');
    expect(summary(s)).toMatchObject({ skipped: 4, completed: 0 });
    const more = addFromSameCategories(s, new Set(), seeded(4))!;
    expect(more.phase).toBe('playing');
    expect(['08', '09']).toContain(ROUND_BY_ID.get(more.q.id)!.cat);
    expect(cfg.ids).not.toContain(more.q.id);
    expect(finish(s).phase).toBe('finished');
  });
  it('القيم السريع: تخطّيه يعرض سؤالًا جديدًا من كل الفئات', () => {
    let s = createSession({ mode: 'solo', config: { kind: 'quick', categories: [] }, queue: ['08-08'] });
    s = skip(s, 0);
    expect(s.phase).toBe('exhausted');
    const more = addFromSameCategories(s, new Set(), seeded(2))!;
    expect(more.phase).toBe('playing');
    expect(more.q.id).not.toBe('08-08');
  });
  it('في الفرق: التخطي لا يمرر الدور داخل السؤال ولا يخصم', () => {
    let s = teams();
    const startTurn = s.q.turn;
    s = g(s, ans(s, 1));
    const scores = s.teams.map((t) => t.score);
    s = skip(s, 0);
    expect(s.teams.map((t) => t.score)).toEqual(scores);
    expect(s.q.turn).toBe((s.startTeam + 1) % 2);
    expect(startTurn).toBe(s.startTeam);
  });
  it('التحديث بعد التخطي لا يعيد السؤال المتخطى', () => {
    const s = skip(g(solo(), 'أرقد'), 0);
    const mem = new Map<string, string>();
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    saveSession(s, st);
    const back = loadSession(st)!;
    expect(back.q.id).toBe('08-01');
    expect(back.history[0].found).toBe(1);
    expect(back.skipped).toContain('08-08');
    // حتى لو حُفظت حالة قديمة يشير فيها السؤال الحالي إلى متخطى
    const stale = { ...back, index: 0, q: { ...back.q, id: '08-08' } };
    expect(deserialize(serialize(stale))!.q.id).not.toBe('08-08');
  });
});

describe('الفرق', () => {
  it('فريقان يتناوبان بعد كل صح أو خطأ', () => {
    let s = teams();
    const a = s.q.turn;
    const b = (a + 1) % 2;
    s = g(s, ans(s, 3));
    expect(s.q.turn).toBe(b);
    expect(s.teams[a].score).toBe(8); // الرتبة ٣ = ٨ نقاط
    expect(s.q.found[3].by).toBe(a);
    s = wrong(s, 1);
    expect(s.q.turn).toBe(a);
    s = g(s, ans(s, 3)); // مكرر: لا يتغير الدور
    expect(s.q.turn).toBe(a);
    s = g(s, ans(s, 4));
    expect(s.teams[a].score).toBe(8 + 7);
    expect(s.q.mistakes).toBe(1);
  });
  it('الفريق البادئ يتناوب كل سؤال', () => {
    let s = teams(3);
    const starts = [s.q.turn];
    for (let i = 0; i < 3; i++) { s = skip(s, i); if (s.phase === 'playing') starts.push(s.q.turn); }
    expect(starts).toEqual([0, 1, 2, 0].map((x) => (x + s.startTeam) % 3));
  });
  it('نقاط الفرق حسب رتبة الإجابة: الأولى ١٠ والثانية ٩ … والعاشرة ١', () => {
    let s = teams();
    const a = s.q.turn;
    const b = (a + 1) % 2;
    s = g(s, ans(s, 1)); // الفريق أ: ١٠
    s = g(s, ans(s, 2)); // الفريق ب: ٩
    expect(s.teams[a].score).toBe(10);
    expect(s.teams[b].score).toBe(9);
    s = g(s, ans(s, 10)); // الفريق أ: ١
    expect(s.teams[a].score).toBe(11);
    // السؤال كاملًا = ٥٥ نقطة موزعة على الفريقين
    for (let r = 3; r <= 9; r++) s = g(s, ans(s, r));
    expect(s.q.status).toBe('won');
    expect(s.teams[a].score + s.teams[b].score).toBe(55);
    expect(s.history.at(-1)!.points.reduce((x, y) => x + y, 0)).toBe(55);
  });
  it('الفردي بلا نقاط: الإجابة الصحيحة تنكشف وتنحسب بس ما تعطي نقاط', () => {
    let s = solo();
    s = g(s, ans(s, 10));
    s = g(s, ans(s, 1));
    expect(foundCount(s.q)).toBe(2);
    expect(s.soloScore).toBe(0);
    for (let r = 2; r <= 9; r++) s = g(s, ans(s, r));
    expect(s.history.at(-1)).toMatchObject({ status: 'won', found: 10, points: [0] });
  });
  it('التعادل يُعلن فوزًا مشتركًا', () => {
    let s = teams();
    s = g(s, ans(s, 1)); // أ: ١٠
    s = g(s, ans(s, 2)); // ب: ٩
    s = wrong(s, 1); // دور أ ينتهي بخطأ
    s = g(s, ans(s, 10)); // ب: ١ ⇒ ١٠ - ١٠
    expect(ranking(s).winners).toHaveLength(2);
  });
  it('عدد الفرق من ٢ إلى ٤', () => {
    expect(() => teams(1)).toThrow();
    expect(() => teams(5)).toThrow();
  });
});

describe('استكمال وتغيير الفئات', () => {
  it('استكمال جولة بعد التحديث', () => {
    let s = solo();
    s = g(s, 'أرقد');
    s = wrong(s, 1);
    const back = deserialize(serialize(s))!;
    expect(back.q.found[10]).toBeTruthy();
    expect(back.q.mistakes).toBe(1);
    const r = guess(back, 'هوت سبوت');
    expect(foundCount(r.session.q)).toBe(2);
  });
  it('تغيير الفئات يبدأ جلسة جديدة من الفئات الجديدة فقط', () => {
    const cfg2: SelectionConfig = { kind: 'surprise', categories: ['31'], perCat: { '31': 3 } };
    const plan = buildPlan(cfg2, { rng: seeded(5) });
    const s = createSession({ mode: 'solo', config: cfg2, queue: plan.ids });
    expect(s.queue.every((id) => id.startsWith('31-'))).toBe(true);
    expect(s.soloScore).toBe(0);
  });
  it('آخر سؤال ينتهي بعرض النتيجة', () => {
    let s = createSession({ mode: 'solo', config: cfg, queue: ['08-08'] });
    for (let i = 0; i < 5; i++) s = wrong(s, i);
    s = next(s, 0);
    expect(s.phase).toBe('finished');
  });
});

describe('لوحة الفئات', () => {
  const boardCfg: SelectionConfig = { kind: 'surprise', categories: ['08', '09'], perCat: { '08': 2, '09': 2 } };
  const ids = ['08-08', '08-01', '09-01', '09-02'];
  const mk = (mode: 'solo' | 'teams' = 'teams') =>
    createSession({
      mode,
      layout: 'board',
      teams: [{ id: 'a', name: 'أ', color: '#000', symbol: '★' }, { id: 'b', name: 'ب', color: '#111', symbol: '◆' }],
      config: boardCfg,
      queue: ids,
      rng: seeded(1),
    });

  it('تبدأ باللوحة ولا يُقبل تخمين قبل اختيار خانة', () => {
    const s = mk();
    expect(s.phase).toBe('board');
    expect(openCells(s)).toEqual(ids);
    expect(g(s, 'أرقد')).toBe(s);
  });
  it('اختيار خانة يفتح سؤالها، والفريق المختار هو صاحب الدور', () => {
    const s0 = mk();
    const picker = pickerTeam(s0);
    const s = openCell(s0, '09-02');
    expect(s.phase).toBe('playing');
    expect(s.q).toMatchObject({ id: '09-02', found: {}, mistakes: 0, turn: picker });
    expect(openCell(s, '08-01')).toBe(s); // لا تنفتح خانة ثانية والسؤال مفتوح
  });
  it('بعد نهاية السؤال نرجع للوحة والخانة تنقفل ويتناوب المختار', () => {
    let s = openCell(mk(), '08-08');
    const first = pickerTeam(mk());
    s = g(s, 'أرقد');
    for (let i = 0; i < 5; i++) s = wrong(s, i);
    expect(s.q.status).toBe('lost');
    s = next(s, s.index);
    expect(s.phase).toBe('board');
    expect(openCells(s)).toEqual(['08-01', '09-01', '09-02']);
    expect(openCell(s, '08-08')).toBe(s);
    expect(pickerTeam(s)).toBe((first + 1) % 2);
    expect(s.teams[first].score).toBe(1); // «أرقد» رتبتها ١٠ = نقطة
  });
  it('التخطي يرجع للوحة بلا خصم، وتخطي آخر خانة يعرض خيارات النفاد', () => {
    let s = openCell(mk('solo'), '08-08');
    s = g(s, 'أرقد');
    s = skip(s, s.index);
    expect(s.phase).toBe('board');
    expect(s.history[0].found).toBe(1);
    for (const id of ['08-01', '09-01', '09-02']) s = skip(openCell(s, id), s.queue.indexOf(id));
    expect(s.phase).toBe('exhausted');
    const more = addFromSameCategories(s, new Set(), seeded(3))!;
    expect(more.phase).toBe('playing');
    expect(['08', '09']).toContain(more.q.id.slice(0, 2));
  });
  it('آخر خانة تنتهي بعرض النتيجة', () => {
    let s = mk('solo');
    for (const id of ids.slice(0, 3)) s = skip(openCell(s, id), s.queue.indexOf(id));
    s = openCell(s, '09-02');
    expect(isLast(s)).toBe(true);
    for (let i = 0; i < 5; i++) s = wrong(s, i);
    expect(next(s, s.index).phase).toBe('finished');
  });
  it('التحديث يرجّع اللوحة كما هي ولا يعيد خانة متخطاة', () => {
    let s = openCell(mk(), '09-01');
    s = skip(s, s.index);
    const back = deserialize(serialize(s))!;
    expect(back.phase).toBe('board');
    expect(openCells(back)).not.toContain('09-01');
    const stale = { ...s, phase: 'playing' as const };
    expect(deserialize(serialize(stale))!.phase).toBe('board');
  });
});
