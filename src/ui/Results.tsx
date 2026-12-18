import { useState } from 'react';
import { ar } from '../logic/normalize';
import { ranking, summary, type Session } from '../logic/game';
import { shareText } from './share';

const MEDALS = ['🥇', '🥈', '🥉', '4️⃣'];

export function Results({ session: s, onReplay, onChange, onHome }: { session: Session; onReplay: () => void; onChange: () => void; onHome: () => void }) {
  const sm = summary(s);
  const [note, setNote] = useState('');
  const [manual, setManual] = useState('');
  const share = async () => {
    const text = shareText(s);
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setNote('انتسخت النتيجة — الصقها وين ما تبي');
    } catch {
      setNote('انسخ النتيجة من هنا:');
      setManual(text);
    }
  };
  const rk = s.mode === 'teams' ? ranking(s) : null;
  return (
    <section className="screen results">
      {s.mode === 'solo' ? (
        <div className="final card">
          <span className="big-icon" aria-hidden>🏆</span>
          <p>جبت</p>
          <strong className="final-score">{ar(sm.found)}</strong>
          <small>إجابة صحيحة</small>
        </div>
      ) : (
        <div className="final card">
          <p className="winner">
            {rk!.winners.length > 1
              ? `فوز مشترك! ${rk!.winners.map((t) => `${t.symbol} ${t.name}`).join(' و ')}`
              : `الفايز: ${rk!.winners[0].symbol} ${rk!.winners[0].name}`}
          </p>
          <ol className="ranking">
            {rk!.list.map(({ team, place }) => (
              <li key={team.id} style={{ '--team': team.color } as React.CSSProperties}>
                <span>{MEDALS[place - 1] ?? ar(place)}</span>
                <span>{team.symbol} {team.name}</span>
                <b>{ar(team.score)}</b>
              </li>
            ))}
          </ol>
        </div>
      )}
      <ul className="stats card">
        <li><b>{ar(sm.completed)}</b> مكتملة</li>
        <li><b>{ar(sm.won)}</b> كاملة العشرة</li>
        <li><b>{ar(sm.skipped)}</b> متخطّاة</li>
        <li><b>{ar(sm.found)}</b> إجابة صحيحة</li>
      </ul>
      <div className="col">
        <button className="btn primary big" onClick={onReplay}>العب بنفس الفئات</button>
        <button className="btn ghost" onClick={onChange}>تغيير الفئات</button>
        <button className="btn ghost" onClick={share}>شارك نتيجتك</button>
        <button className="btn link" onClick={onHome}>الرئيسية</button>
      </div>
      {note && <p className="hint" role="status">{note}</p>}
      {manual && <textarea className="share-text" readOnly value={manual} rows={7} onFocus={(e) => e.currentTarget.select()} aria-label="نص النتيجة" />}
    </section>
  );
}
