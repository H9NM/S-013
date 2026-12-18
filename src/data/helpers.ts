import type { Answer, Round, RoundLabel, RoundType, Source } from '../types';

/** تعريف جولة قبل دمجها مع الفهرس (العنوان والفئة من catalog.json) */
export type RoundDef = Omit<Round, 'title' | 'cat'>;

/**
 * صيغة الجواب المختصرة القابلة للتحرير:
 *   "الاسم|بديل|بديل ~ معلومة"
 * الترتيب في المصفوفة = المركز. البادئة "=" تعني خانة تعادل يقبل فيها أي اسم من البدائل.
 */
export function parseAnswer(s: string, i: number): Answer {
  const [main, info] = s.split(' ~ ');
  let body = main.trim();
  const tieGroup = body.startsWith('=');
  if (tieGroup) body = body.slice(1);
  const [name, ...aliases] = body.split('|').map((x) => x.trim()).filter(Boolean);
  const a: Answer = { rank: i + 1, name, aliases };
  if (info?.trim()) a.info = info.trim();
  if (tieGroup) a.tieGroup = true;
  return a;
}

const answers = (list: string[]) => list.map(parseAnswer);

export const src = (name: string, url: string, date: string, more: Partial<Source> = {}): Source => ({ name, url, date, ...more });

interface Extra { ambiguous?: string[]; distractors?: string[]; confidence?: 'high' | 'medium'; label?: RoundLabel }

export function stat(id: string, question: string, criterion: string, source: Source, list: string[], extra: Extra = {}): RoundDef {
  return { id, question, criterion, type: 'stats', label: extra.label ?? 'بيانات موثّقة', status: 'ready', confidence: extra.confidence ?? 'high', source, ambiguous: extra.ambiguous, distractors: extra.distractors, answers: answers(list) };
}

export function rel(id: string, question: string, criterion: string, list: string[], extra: Extra = {}): RoundDef {
  return {
    id, question, criterion, type: 'religious', label: 'مرجع ثابت', status: 'ready', confidence: 'high',
    source: { name: 'المصحف الشريف — مصحف المدينة النبوية (رواية حفص عن عاصم، العد الكوفي)', url: 'https://qurancomplex.gov.sa/', date: 'ثابت' },
    ambiguous: extra.ambiguous, distractors: extra.distractors, answers: answers(list),
  };
}

const OPINION_CRITERION = 'قائمة من اختيارات اللعبة — خمّن العشرة اللي اخترناها، الترتيب مو حقيقة علمية';

export function op(id: string, question: string, list: string[], extra: Extra & { criterion?: string; type?: RoundType } = {}): RoundDef {
  return {
    id, question, criterion: extra.criterion ?? OPINION_CRITERION, type: extra.type ?? 'opinion', label: 'اختيارات اللعبة',
    status: 'ready', confidence: 'high', ambiguous: extra.ambiguous, distractors: extra.distractors, answers: answers(list),
  };
}

export const col = (id: string, question: string, list: string[], extra: Extra & { criterion?: string } = {}) =>
  op(id, question, list, { criterion: 'ردود شائعة من اختيارات اللعبة — نقبل المعنى القريب', ...extra, type: 'colloquial' });

/** جولة محفوظة للمراجعة: لا تدخل السحب ولا نختلق لها ترتيبًا */
export function review(id: string, question: string, criterion: string, reviewNote: string): RoundDef {
  return { id, question, criterion, type: 'stats', label: 'بيانات موثّقة', status: 'review', reviewNote, answers: [] };
}
