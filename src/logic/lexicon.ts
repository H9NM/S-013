import { normalize } from './normalize';

/**
 * معجم معاني مختصر باللهجة السعودية: كل مجموعة كلمات قريبة في المعنى.
 * يُستخدم في جولات «رأي الناس» والعامية فقط، ليقبل إجابة قريبة من الخانة
 * مثل «أتسوق» أو «أتقضى» بدل «السوق الحرة».
 *
 * - الكلمة الواحدة ممكن تكون في أكثر من مجموعة (أتقضى = مقاضي + تسوق).
 * - تُكتب الأفعال بصيغة المتكلم (أسوي) والأسماء بالمفرد أو الجمع الشائع؛
 *   تصريفات نسوي/يسوي/تسوي وضمائر آخر الكلمة تُعالج آليًا.
 * - light: أفعال عامة (أشرب، أروح، أشوف) ما تكفي لحالها إذا ذكر اللاعب
 *   شي ثاني معروف ما يخص الخانة («أشرب شاي» ≠ «أشرب قهوة»).
 */
interface Group { id: string; words: string; light?: boolean }

const GROUPS: Group[] = [
  // تسوق وشراء
  { id: 'shop', words: 'تسوق أتسوق التسوق سوق أسواق مول مولات شوبنق شوبينق شوبنج شوبينج shopping تبضع أتبضع أشتري شراء مشتريات ديوتي محلات أتقضى تقضي مقاضي سوبرماركت هايبر تموينات' },
  { id: 'grocery', words: 'أتقضى تقضي مقاضي سوبرماركت هايبر تموينات بقالة بقالات' },
  // نوم وراحة
  { id: 'sleep', words: 'نوم أنام نايم نومة أرقد رقاد راقد أغفى غفوة أنخمد أخمد قيلولة أتسدح انسدح نعسان' },
  // أكل وشرب
  { id: 'eat', words: 'أكل آكل أتعشى عشا عشاء أتغدى غدا غداء وجبة وجبات طعام' },
  { id: 'breakfast', words: 'فطور أفطر فطار ريوق أتريق' },
  { id: 'suhoor', words: 'سحور أتسحر' },
  { id: 'drink', words: 'أشرب شرب مشروب مشروبات', light: true },
  { id: 'coffee', words: 'قهوة كوفي أتقهوى قهوتي لاتيه كابتشينو أمريكانو إسبريسو اسبريسو دلة بن' },
  { id: 'cafe', words: 'كافيه كافيهات كوفي مقهى ستاربكس' },
  { id: 'tea', words: 'شاي شاهي كرك' },
  { id: 'water', words: 'موية مويه ميه' },
  { id: 'juice', words: 'عصير عصيرات' },
  { id: 'soda', words: 'ببسي بيبسي كولا غازي غازية' },
  { id: 'sweets', words: 'حلا حلى حلويات حلاو حلاوة سكاكر' },
  { id: 'icecream', words: 'آيسكريم ايسكريم بوظة جيلاتو' },
  // جوال وتواصل
  { id: 'phone', words: 'جوال جوالات موبايل ايفون آيفون هاتف' },
  { id: 'browse', words: 'أتصفح تصفح اسكرول سكرول' },
  { id: 'photo', words: 'أتصور أصور صورة صور تصوير سيلفي كاميرا' },
  { id: 'charge', words: 'أشحن شحن شاحن شواحن باوربانك' },
  { id: 'call', words: 'أتصل اتصال مكالمة مكالمات أكلم' },
  { id: 'message', words: 'رسالة رسايل رسائل أرسل' },
  { id: 'internet', words: 'نت إنترنت انترنت وايفاي واي فاي تغطية' },
  // حركة وتنقل
  { id: 'wait', words: 'أنتظر انتظار أستنى استنى' },
  { id: 'walk', words: 'أمشي أتمشى مشي تمشية' },
  { id: 'drive', words: 'أسوق سواقة قيادة أفر فرة أتفرفر' },
  { id: 'car', words: 'سيارة سيارات موتر' },
  { id: 'travel', words: 'أسافر سفر رحلة رحلات' },
  { id: 'run', words: 'أركض ركض أسرع أستعجل' },
  { id: 'hide', words: 'أتخبى أختبي أدس أندس' },
  { id: 'look', words: 'أطالع أشوف أتفرج', light: true },
  // كلام وناس
  { id: 'chat', words: 'أسولف سوالف سالفة سواليف سولفة أدردش دردشة أهرج هرجة' },
  { id: 'friends', words: 'خويي خوياي خوي ربعي ربع الربع شباب شلة أصحابي صاحبي أصدقاء صديق' },
  { id: 'family', words: 'أهلي أهل عائلة عائلتي عايلة الوالدين أمي أبوي الوالدة الوالد' },
  { id: 'greet', words: 'سلام هلا مرحبا أهلا' },
  { id: 'welcome', words: 'حياك حياكم أرحب ترحيب مرحبا' },
  { id: 'thanks', words: 'شكرا مشكور مشكورين' },
  { id: 'sorry', words: 'آسف آسفين سامحني المعذرة معذرة أعتذر' },
  { id: 'congrats', words: 'مبروك مبارك أبارك المباركة تهانينا' },
  { id: 'tease', words: 'أطقطق طقطقة استهزاء' },
  { id: 'ignore', words: 'أتجاهل تجاهل أطنش تطنيش' },
  { id: 'quiet', words: 'أسكت ساكت سكوت' },
  // مشاعر
  { id: 'angry', words: 'أعصب معصب عصبية أتنرفز متنرفز زعلان أزعل زعل' },
  { id: 'scared', words: 'خوف أخاف خايف قلق توتر أتوتر متوتر' },
  { id: 'happy', words: 'أفرح فرحة فرح مبسوط أنبسط وناسة حماس أتحمس' },
  { id: 'cry', words: 'أبكي بكا' },
  { id: 'laugh', words: 'أضحك ضحك ضحكة' },
  { id: 'smile', words: 'أبتسم ابتسامة' },
  { id: 'tired', words: 'تعبان تعب مرهق إرهاق هلكان هلكت' },
  { id: 'sick', words: 'مريض مرض تعبان' },
  { id: 'complain', words: 'أتحلطم حلطمة أتشكى أتذمر' },
  { id: 'shy', words: 'أستحي محرج منحرج' },
  { id: 'scream', words: 'أصرخ صراخ أصارخ أزعق' },
  { id: 'jump', words: 'أنط أقفز أنقز نط' },
  { id: 'hug', words: 'أحضن حضن أضم ضمة' },
  { id: 'clap', words: 'أصفق تصفيق' },
  // عبادة
  { id: 'pray', words: 'أصلي صلاة صليت' },
  { id: 'wudu', words: 'أتوضأ وضوء' },
  { id: 'dua', words: 'أدعي دعاء دعوة' },
  { id: 'quran', words: 'قرآن مصحف أختم ختمة' },
  { id: 'charity', words: 'أتصدق صدقة أتبرع تبرع' },
  // بيت وأغراض
  { id: 'tidy', words: 'أرتب ترتيب أنظف تنظيف أكنس' },
  { id: 'shower', words: 'أتروش شاور أستحمى أتسبح' },
  { id: 'toilet', words: 'حمام تواليت' },
  { id: 'ac', words: 'مكيف مكيفات تكييف سبلت' },
  { id: 'light', words: 'نور لمبة إضاءة ليت أنوار' },
  { id: 'bag', words: 'شنطة شنط حقيبة' },
  { id: 'keys', words: 'مفتاح مفاتيح' },
  { id: 'glasses', words: 'نظارة نظارات' },
  { id: 'remote', words: 'ريموت' },
  { id: 'alarm', words: 'منبه منبهات' },
  { id: 'clothes', words: 'ملابس لبس ثياب هدوم ألبس' },
  { id: 'shoes', words: 'جزمة جزم حذاء نعال كوتش شوز سنيكرز' },
  { id: 'perfume', words: 'عطر عطور بارفان برفيوم' },
  { id: 'incense', words: 'بخور أبخر أتبخر مبخرة' },
  { id: 'gift', words: 'هدية هدايا' },
  { id: 'flowers', words: 'ورد ورود زهور بوكيه' },
  { id: 'house', words: 'بيت منزل فيلا شقة' },
  { id: 'money', words: 'فلوس ريالات قروش مصاري كاش نقود فكة' },
  // نشاطات
  { id: 'play', words: 'ألعب لعب ألعاب أقيم قيمنق بلايستيشن بلستيشن سوني' },
  { id: 'football', words: 'كورة كرة فوتبول' },
  { id: 'match', words: 'مباراة مباريات ماتش' },
  { id: 'screen', words: 'مسلسل مسلسلات فيلم فلم أفلام سينما نتفلكس حلقة' },
  { id: 'study', words: 'أذاكر مذاكرة أدرس دراسة أراجع مراجعة' },
  { id: 'read', words: 'أقرأ قراءة كتاب كتب رواية' },
  { id: 'gym', words: 'جيم أتمرن تمرين تمارين رياضة' },
  { id: 'stayup', words: 'أسهر سهر سهرة' },
  { id: 'wedding', words: 'زواج عرس زواجات أعراس أتزوج' },
  { id: 'haircut', words: 'حلاق أحلق حلاقة' },
  { id: 'iron', words: 'أكوي كوي مكواة' },
  { id: 'fuel', words: 'بنزين وقود أعبي' },
  { id: 'wash', words: 'أغسل غسيل مغسلة' },
  { id: 'dance', words: 'أرقص رقص' },
  // طريق وجو
  { id: 'traffic', words: 'زحمة زحام ازدحام' },
  { id: 'parking', words: 'موقف مواقف باركنق' },
  { id: 'accident', words: 'حادث حوادث' },
  { id: 'broken', words: 'خربت خربانة عطل تعطلت' },
  { id: 'weigh', words: 'أوزن وزن ميزان' },
  { id: 'gate', words: 'بوابة بوابات' },
  { id: 'rain', words: 'مطر أمطار مطرة' },
  { id: 'heat', words: 'حر حرارة' },
  { id: 'cold', words: 'برد بارد' },
  { id: 'headache', words: 'صداع' },
];

const LEX = new Map<string, Set<string>>();
const LIGHT = new Set(GROUPS.filter((g) => g.light).map((g) => g.id));

for (const g of GROUPS) {
  for (const raw of g.words.split(/\s+/)) {
    const w = normalize(raw);
    if (!w || w.includes(' ')) continue;
    let set = LEX.get(w);
    if (!set) LEX.set(w, (set = new Set()));
    set.add(g.id);
  }
}

export const isLight = (id: string) => LIGHT.has(id);

const POSSESSIVE = ['ها', 'هم', 'نا', 'كم', 'ي', 'ك', 'ه'];
const PLURAL = ['ين', 'ون', 'وا', 'و'];

/**
 * صيغ تجريبية للكلمة، من الأقرب للأبعد: بدون واو العطف،
 * والمضارع بصيغة المتكلم (نتسوق/يتسوق → أتسوق)، وبدون ضمير آخر الكلمة (جوالي → جوال).
 */
function variants(w: string): string[] {
  const out: string[] = [];
  const add = (x: string) => { if (x.length >= 2 && !out.includes(x)) out.push(x); };
  const verb = (x: string) => { add(x); if (x.length >= 4 && /^[نيت]/.test(x)) add('ا' + x.slice(1)); };
  const bases = [w];
  if (w.length >= 4 && w.startsWith('و')) bases.push(w.slice(1));
  for (const b of bases) verb(b);
  for (const b of bases) {
    for (const s of POSSESSIVE) {
      if (b.endsWith(s) && b.length - s.length >= 3) {
        const base = b.slice(0, -s.length);
        verb(base);
        if (base.endsWith('ت')) add(base.slice(0, -1) + 'ه');
      }
    }
    for (const s of PLURAL) {
      if (b.endsWith(s) && b.length - s.length >= 3) verb(b.slice(0, -s.length));
    }
  }
  return out;
}

/** مجموعات المعنى لكلمة واحدة (بعد التطبيع)، أقرب صيغة لها في المعجم */
export function conceptsOf(word: string): string[] {
  for (const v of variants(word)) {
    const hit = LEX.get(v);
    if (hit) return [...hit];
  }
  return [];
}

/** كل مجموعات المعنى في نص كامل */
export function conceptsOfText(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of normalize(text).split(' ')) for (const c of conceptsOf(w)) out.add(c);
  return out;
}
