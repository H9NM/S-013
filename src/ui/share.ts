import { ar } from '../logic/normalize';
import { ranking, summary, type Session } from '../logic/game';

/** نص المشاركة: نتيجة وشبكة رموز بلا أي حلول */
export function shareText(s: Session): string {
  const sm = summary(s);
  const lines = ['توب 10 | النسخة السعودية 🇸🇦'];
  if (s.mode === 'solo') lines.push(`جبت ${ar(sm.found)} إجابة صحيحة`);
  else {
    const { list, winners } = ranking(s);
    lines.push(winners.length > 1 ? `فوز مشترك: ${winners.map((t) => t.name).join(' و')}` : `الفايز: ${winners[0].symbol} ${winners[0].name}`);
    for (const r of list) lines.push(`${ar(r.place)}. ${r.team.symbol} ${r.team.name} — ${ar(r.team.score)}`);
  }
  lines.push(`${ar(sm.completed)} أسئلة مكتملة · ${ar(sm.skipped)} متخطّاة · ${ar(sm.found)} إجابة`);
  lines.push(
    s.history
      .map((h) => (h.status === 'skipped' ? '⏭' : '🟨'.repeat(Math.round(h.found / 2)) + '⬜'.repeat(5 - Math.round(h.found / 2))))
      .join('\n'),
  );
  return lines.join('\n');
}
