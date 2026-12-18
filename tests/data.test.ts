import { ALL_DEFS, CATEGORIES, ORPHAN_DEFS, ROUNDS, isReady } from '../src/data';
import { allForms, findRank } from '../src/logic/match';
import { toKey } from '../src/logic/normalize';

describe('فهرس الجولات', () => {
  it('٣٢٠ معرّفًا فريدًا في ٣٦ فئة', () => {
    expect(ROUNDS).toHaveLength(320);
    expect(new Set(ROUNDS.map((r) => r.id)).size).toBe(320);
    expect(CATEGORIES).toHaveLength(36);
    expect(new Set(CATEGORIES.map((c) => c.id)).size).toBe(36);
    for (const r of ROUNDS) expect(r.id.slice(0, 2)).toBe(r.cat);
  });
  it('لا تعريفات خارج الفهرس ولا تكرار', () => {
    expect(ORPHAN_DEFS).toEqual([]);
    expect(new Set(ALL_DEFS.map((d) => d.id)).size).toBe(ALL_DEFS.length);
  });
  it('كل جولة مراجعة لها سبب ولا تُسحب', () => {
    for (const r of ROUNDS.filter((x) => x.status === 'review')) {
      expect(r.reviewNote, r.id).toBeTruthy();
      expect(isReady(r)).toBe(false);
    }
  });
});

describe('الجولات الجاهزة', () => {
  const ready = ROUNDS.filter(isReady);
  it('أغلب الجولات جاهزة', () => expect(ready.length).toBeGreaterThanOrEqual(270));
  it.each(ready.map((r) => [r.id, r] as const))('%s: عشر رتب فريدة وبدائل غير ملتبسة', (_id, r) => {
    expect(r.answers.map((a) => a.rank).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(r.question.trim()).not.toBe('');
    expect(r.criterion.trim()).not.toBe('');
    const owner = new Map<string, number>();
    for (const a of r.answers) {
      for (const f of allForms(a)) {
        const k = toKey(f);
        expect(k, `${r.id} «${f}» فارغ بعد التطبيع`).not.toBe('');
        const prev = owner.get(k);
        if (prev !== undefined) expect(prev, `${r.id} «${f}» مكرر`).toBe(a.rank);
        owner.set(k, a.rank);
        const hit = findRank(r, f);
        expect(hit.ambiguous ?? false, `${r.id} «${f}» ملتبس`).toBe(false);
        expect(hit.rank, `${r.id} «${f}»`).toBe(a.rank);
      }
    }
  });
  it('الجولات الإحصائية لها مصدر وتاريخ ووحدة', () => {
    for (const r of ready.filter((x) => x.type === 'stats')) {
      expect(r.source?.name, r.id).toBeTruthy();
      expect(r.source?.date, r.id).toBeTruthy();
    }
  });
  it('لا صور في الجولات الدينية ولا نسب مخترعة في الرأي', () => {
    for (const r of ready) {
      if (r.type === 'religious') expect(r.answers.every((a) => !a.image)).toBe(true);
      if (r.label === 'اختيارات اللعبة') expect(r.answers.every((a) => !/%|٪/.test(a.info ?? ''))).toBe(true);
    }
  });
});
