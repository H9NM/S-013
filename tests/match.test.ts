import { ROUND_BY_ID } from '../src/data';
import { matchGuess, findRank } from '../src/logic/match';
import { normalize } from '../src/logic/normalize';

const r0808 = ROUND_BY_ID.get('08-08')!;

describe('التطبيع', () => {
  it('المسافات والتطويل والتشكيل والألف والأرقام وحالة الحروف', () => {
    expect(normalize('  أَنـــا   ')).toBe(normalize('انا'));
    expect(normalize('إسطنبول')).toBe(normalize('اسطنبول'));
    expect(normalize('مكّة')).toBe(normalize('مكه'));
    expect(normalize('٢٠٢٣')).toBe('2023');
    expect(normalize('MESSI')).toBe(normalize('messi'));
  });
});

describe('مثال ٠٨-٠٨', () => {
  it('«أرقد» ثم «أنام» يبقى ١/١٠ بلا خصم', () => {
    const found = new Set<number>();
    const a = matchGuess(r0808, 'أرقد', found, []);
    expect(a).toMatchObject({ kind: 'correct', rank: 10 });
    found.add(10);
    const b = matchGuess(r0808, 'أنام', found, []);
    expect(b).toEqual({ kind: 'duplicate', rank: 10 });
    expect(found.size).toBe(1);
  });
  it('البدائل اليدوية والجملة الطبيعية', () => {
    expect(findRank(r0808, 'هوت سبوت').rank).toBe(8);
    expect(findRank(r0808, 'HOTSPOT').rank).toBe(8);
    expect(findRank(r0808, 'اكيد انام').rank).toBe(10);
  });
  it('كلمة قصيرة داخل عبارة طويلة لا تكفي', () => {
    expect(findRank(r0808, 'أعيد').rank).toBeUndefined();
  });
  it('تخمين فارغ أو خطأ مكرر لا يُحسب', () => {
    expect(matchGuess(r0808, '   ', new Set(), [])).toEqual({ kind: 'empty' });
    const w = matchGuess(r0808, 'أطبخ كبسة', new Set(), []);
    expect(w.kind).toBe('wrong');
    const key = (w as { key: string }).key;
    expect(matchGuess(r0808, 'اطبخ  كبسه', new Set(), [key])).toEqual({ kind: 'repeat' });
  });
});

describe('الدينية', () => {
  it('اسم السورة مع «سورة» وبدونها', () => {
    const r = ROUND_BY_ID.get('31-01')!;
    const a = r.answers[0];
    expect(findRank(r, a.name).rank).toBe(1);
    expect(findRank(r, `سورة ${a.name}`).rank).toBe(1);
  });
  it('الاسم المشترك يطلب تحديدًا', () => {
    const r = ROUND_BY_ID.get('31-06')!;
    expect(matchGuess(r, 'ربيع', new Set(), [])).toEqual({ kind: 'ambiguous' });
  });
});
