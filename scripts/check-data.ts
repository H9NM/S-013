// فحص سريع للبيانات أثناء التحرير: التكرار والالتباس بين البدائل داخل الجولة
import { ROUNDS, isReady } from '../src/data/index';
import { toKey } from '../src/logic/normalize';
import { findRank, allForms } from '../src/logic/match';
let problems = 0;
for (const r of ROUNDS) {
  if (r.status !== 'ready') continue;
  if (!isReady(r)) { console.log(r.id, 'عدد الإجابات', r.answers.length); problems++; continue; }
  const owner = new Map<string, number>();
  for (const a of r.answers) for (const f of allForms(a)) {
    const k = toKey(f);
    if (owner.has(k) && owner.get(k) !== a.rank) { console.log(r.id, `"${f}" مكرر بين ${owner.get(k)} و${a.rank}`); problems++; }
    owner.set(k, a.rank);
    const hit = findRank(r, f);
    if (hit.rank !== a.rank && !hit.ambiguous) { console.log(r.id, `"${f}" يطابق ${hit.rank ?? 'لا شيء'} بدل ${a.rank}`); problems++; }
    if (hit.ambiguous) { console.log(r.id, `"${f}" ملتبس`); problems++; }
  }
}
console.log('مشاكل:', problems, '| جاهزة:', ROUNDS.filter(isReady).length, 'من', ROUNDS.length);
