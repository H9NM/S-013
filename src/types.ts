export type RoundType = 'stats' | 'religious' | 'opinion' | 'colloquial';
export type RoundLabel = 'بيانات موثّقة' | 'مرجع ثابت' | 'اختيارات اللعبة';

export interface AnswerImage { src: string; credit: string; license: string }

export interface Answer {
  rank: number;
  name: string;
  aliases: string[];
  /** إحصائية أو شرح مختصر يظهر بزر العين بعد الكشف */
  info?: string;
  /** صورة مرخّصة اختيارية */
  image?: AnswerImage;
  /** إذا كانت الخانة مشتركة بين متعادلين: أي اسم منهم يكشفها */
  tieGroup?: boolean;
}

export interface Source {
  name: string;
  url?: string;
  /** تاريخ/فترة البيانات */
  date: string;
  unit?: string;
  scope?: string;
  tieBreak?: string;
}

export interface Round {
  id: string;
  cat: string;
  title: string;
  question: string;
  criterion: string;
  type: RoundType;
  label: RoundLabel;
  status: 'ready' | 'review';
  /** medium = بيانات متغيرة أو جُمعت من مرجع يحتاج تحديثًا دوريًا */
  confidence?: 'high' | 'medium';
  reviewNote?: string;
  source?: Source;
  /** أسماء مشتركة: تُطلب فيها زيادة التحديد دون خصم */
  ambiguous?: string[];
  /** إجابات خاطئة شائعة قريبة إملائيًا من إجابة صحيحة: تُحسب خطأ مباشرة */
  distractors?: string[];
  answers: Answer[];
}

export type FilterKey = 'general' | 'slang' | 'religious' | 'football' | 'games' | 'movies' | 'series' | 'people';

export interface Category {
  id: string;
  name: string;
  icon: string;
  filters: FilterKey[];
  roundIds: string[];
}
