import { ROUND_BY_ID, READY_IDS, readyInCategory } from '../src/data';
import { buildPlan, drawFromCategory, randomCategories, seeded, swapCategory, reduceToAvailable } from '../src/logic/draw';

describe('السحب', () => {
  it('العشوائي المقيّد لا يخرج عن الفئات المختارة', () => {
    for (let seed = 1; seed < 40; seed++) {
      const cats = ['08', '31', '35'];
      const plan = buildPlan({ kind: 'surprise', categories: cats, perCat: { '08': 3, '31': 4, '35': 2 } }, { rng: seeded(seed) });
      expect(plan.ids).toHaveLength(9);
      expect(new Set(plan.ids).size).toBe(9);
      for (const id of plan.ids) {
        expect(cats).toContain(ROUND_BY_ID.get(id)!.cat);
        expect(READY_IDS.has(id)).toBe(true);
      }
    }
  });
  it('يفضّل غير الملعوب', () => {
    const all = readyInCategory('09');
    const played = new Set(all.slice(0, all.length - 2));
    const r = drawFromCategory('09', 2, { played, rng: seeded(3) });
    expect(r.ids.sort()).toEqual(all.slice(-2).sort());
  });
  it('عند النقص يبلغ ولا يكرر، ويمكن السماح بالقديم أو تقليل العدد', () => {
    const all = readyInCategory('09');
    const played = new Set(all);
    const cfg = { kind: 'surprise' as const, categories: ['09'], perCat: { '09': 3 } };
    const p = buildPlan(cfg, { played });
    expect(p.ids).toEqual([]);
    expect(p.shortages[0]).toMatchObject({ cat: '09', wanted: 3, fresh: 0 });
    expect(buildPlan(cfg, { played, allowPlayed: true }).ids).toHaveLength(3);
    const reduced = reduceToAvailable({ ...cfg, categories: ['09', '10'], perCat: { '09': 3, '10': 2 } }, p.shortages, false);
    expect(reduced.categories).toEqual(['10']);
  });
  it('الجولات غير الجاهزة لا تُسحب', () => {
    const p = buildPlan({ kind: 'surprise', categories: ['04'], perCat: { '04': 20 } }, {});
    for (const id of p.ids) expect(ROUND_BY_ID.get(id)!.status).toBe('ready');
    expect(p.shortages).toHaveLength(1);
  });
  it('الاختيار اليدوي يحفظ الترتيب ويتجاهل ما خارج الفئات', () => {
    const p = buildPlan({ kind: 'pick', categories: ['08'], ids: ['08-03', '08-01', '09-01', '08-03'] });
    expect(p.ids).toEqual(['08-03', '08-01']);
  });
  it('التثبيت والتبديل', () => {
    const cats = randomCategories(5, 3, ['31'], seeded(9));
    expect(cats).toHaveLength(5);
    expect(cats[0]).toBe('31');
    expect(new Set(cats).size).toBe(5);
    const swapped = swapCategory(cats, cats[2], 3, seeded(2));
    expect(swapped[2]).not.toBe(cats[2]);
    expect(swapped.filter((c, i) => c !== cats[i])).toHaveLength(1);
  });
  it('قيم عشوائي سريع: سؤال واحد', () => {
    expect(buildPlan({ kind: 'quick', categories: [] }, { rng: seeded(1) }).ids).toHaveLength(1);
  });
});
