// تقرير الجاهزية: node --import tsx scripts/report.ts → REPORT.md
import { writeFileSync } from 'node:fs';
import { CATEGORIES, ROUNDS, isReady } from '../src/data';

const ready = ROUNDS.filter(isReady);
const review = ROUNDS.filter((r) => !isReady(r));
const medium = ready.filter((r) => r.confidence === 'medium');
const byType = (t: string) => ready.filter((r) => r.type === t).length;

const L: string[] = [];
L.push('# تقرير جاهزية الجولات — توب 10 | النسخة السعودية', '');
L.push(`- إجمالي الجولات في الفهرس: **${ROUNDS.length}** في **${CATEGORIES.length}** فئة`);
L.push(`- جاهزة للعب: **${ready.length}** (إحصائية موثقة ${byType('stats')} · دينية ${byType('religious')} · اختيارات اللعبة ${byType('opinion')} · عامية ${byType('colloquial')})`);
L.push(`- تحتاج توثيقًا (مستبعدة من السحب): **${review.length}**`);
L.push(`- جاهزة لكن بياناتها متغيرة وتحتاج تحديثًا دوريًا: **${medium.length}**`, '');
L.push('## الجاهزية حسب الفئة', '', '| الفئة | جاهزة | للمراجعة |', '|---|---|---|');
for (const c of CATEGORIES) {
  const rs = ROUNDS.filter((r) => r.cat === c.id);
  L.push(`| ${c.id} ${c.icon} ${c.name} | ${rs.filter(isReady).length} | ${rs.filter((r) => !isReady(r)).length} |`);
}
L.push('', '## المعرّفات التي تحتاج توثيقًا', '');
L.push('لم نخترع ترتيبًا لهذه الجولات. كل واحدة تحتاج مصدرًا رسميًا بالسبب المذكور، وبعدها تُكتب إجاباتها في ملف بياناتها وتتحول إلى `ready`.', '');
L.push('| المعرّف | العنوان | السبب |', '|---|---|---|');
for (const r of review) L.push(`| ${r.id} | ${r.title} | ${r.reviewNote ?? ''} |`);
L.push('', '## جاهزة وتحتاج إعادة تحقق دورية (بيانات متغيرة)', '');
L.push('| المعرّف | السؤال | المصدر | تاريخ البيانات |', '|---|---|---|---|');
for (const r of medium) L.push(`| ${r.id} | ${r.question} | ${r.source?.name ?? ''} | ${r.source?.date ?? ''} |`);
L.push('', '## الجولات الإحصائية والدينية الجاهزة ومصادرها', '');
L.push('| المعرّف | المصدر | التاريخ | الوحدة/النطاق | فض التعادل |', '|---|---|---|---|---|');
for (const r of ready.filter((x) => x.type === 'stats' || x.type === 'religious')) {
  const s = r.source;
  L.push(`| ${r.id} | ${s?.url ? `[${s.name}](${s.url})` : s?.name ?? ''} | ${s?.date ?? ''} | ${[s?.unit, s?.scope].filter(Boolean).join(' · ')} | ${s?.tieBreak ?? ''} |`);
}
L.push('', '## ملاحظات', '');
L.push('- جولات «اختيارات اللعبة» قوائم تحريرية ثابتة، وليست تصويتًا ولا نسبًا مئوية.');
L.push('- جولات الهيبة تطلب اسم الشخصية لا الممثل، ويظهر العمل بعد الكشف بزر العين.');
L.push('- الجولات الدينية مرجعها المصحف الشريف (مصحف المدينة النبوية، رواية حفص، العد الكوفي)، ولا صور فيها.');
L.push('- لا توجد صور مرخّصة مضمّنة حاليًا؛ زر الصورة يختفي تلقائيًا ويظهر لأي إجابة يُضاف لها `image` بمصدر وترخيص.');
writeFileSync('REPORT.md', L.join('\n') + '\n');
console.log(`REPORT.md: جاهزة ${ready.length}، للمراجعة ${review.length}، متغيرة ${medium.length}`);
