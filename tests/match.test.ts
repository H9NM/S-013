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

describe('الإجابة القريبة في المعنى', () => {
  const rank = (id: string, g: string) => findRank(ROUND_BY_ID.get(id)!, g).rank;
  const r1106 = ROUND_BY_ID.get('11-06')!;

  it('«أتسوق» و«أتقضى» وأخواتها = «السوق الحرة» في المطار', () => {
    for (const g of ['أتسوق', 'أتقضى', 'اتقضي', 'التسوق', 'تسوق', 'نتسوق', 'السوق الحر', 'أتسوق في السوق الحر', 'أشتري عطور', 'شوبنق', 'ديوتي'])
      expect(rank('11-06', g), g).toBe(5);
  });

  it('مرادفات عامية لخانات ثانية', () => {
    expect(rank('11-06', 'أتعشى')).toBe(8);
    expect(rank('11-06', 'أتقهوى')).toBe(2);
    expect(rank('11-06', 'ارقد')).toBe(9);
    expect(rank('09-08', 'أسولف مع خوياي')).toBe(7);
    expect(rank('27-02', 'أتقضى')).toBe(8);
  });

  it('القريبة تنحسب صح، ولو الخانة مكشوفة تنحسب مكررة بلا خصم', () => {
    expect(matchGuess(r1106, 'أتقضى', new Set(), [])).toMatchObject({ kind: 'correct', rank: 5 });
    expect(matchGuess(r1106, 'أتقضى', new Set([5]), [])).toEqual({ kind: 'duplicate', rank: 5 });
  });

  it('النفي ما ينقبل: «ما أتسوق» غلط', () => {
    expect(findRank(r1106, 'ما أتسوق').rank).toBeUndefined();
  });

  it('فعل عام لحاله ما يكفي: «أشرب شاي» ≠ «أشرب قهوة»', () => {
    expect(findRank(r1106, 'أشرب شاي').rank).toBeUndefined();
  });

  it('«أسوق» (السواقة) غير «أتسوق» (التسوق)', () => {
    expect(rank('11-06', 'أسوق')).toBeUndefined();
    expect(rank('09-08', 'أسوق')).toBe(10);
  });

  it('معنى يلمس أكثر من خانة يطلب توضيح بدون خصم', () => {
    // «أسولف مع أهلي»: السوالف خانة والأهل خانة ثانية في «وش تسوي بعد التراويح؟»
    expect(matchGuess(ROUND_BY_ID.get('19-02')!, 'أسولف مع أهلي', new Set(), [])).toEqual({ kind: 'ambiguous' });
  });

  it('فئات الأسماء (أفلام ومسلسلات وألعاب) بالتطابق فقط', () => {
    expect(rank('36-06', 'بيت')).toBeUndefined();
    expect(rank('05-06', 'ورد')).toBeUndefined();
  });

  it('ولا بديل من بدائل أي خانة يروح لخانة ثانية بالمعنى', () => {
    for (const r of ROUND_BY_ID.values()) {
      for (const a of r.answers) for (const f of [a.name, ...a.aliases]) {
        const x = findRank(r, f);
        if (x.rank !== undefined) expect(x.rank, `${r.id} ${f}`).toBe(a.rank);
      }
    }
  });
});
