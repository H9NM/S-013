import { useEffect, useRef, useState } from 'react';
import { CATEGORY_BY_ID } from '../data';
import type { Answer } from '../types';
import { ar } from '../logic/normalize';
import {
  MAX_MISTAKES, addFromSameCategories, pointsFor, finish, foundCount, guess, isBoard, isLast, next, openCell, openCells, ordinal, pickerTeam,
  remainingSameCategories, round, skip,
  type Session,
} from '../logic/game';
import { play } from './sound';

type Tone = 'bad' | 'good' | 'info';
interface Toast { id: number; text: string; tone: Tone }

const TOAST_MS = 1800;
const FLASH_MS = 1500;

export function Game({ session: s, setSession, played, onFinish, onChangeCats }: {
  session: Session;
  setSession: (s: Session) => void;
  played: ReadonlySet<string>;
  onFinish: (s: Session) => void;
  onChangeCats: () => void;
}) {
  const [text, setText] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [infoOpen, setInfoOpen] = useState<number | null>(null);
  const [imageOpen, setImageOpen] = useState<Answer | null>(null);
  const [flash, setFlash] = useState<Answer | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number>();
  const flashTimer = useRef<number>();
  const busy = useRef(false);

  const r = round(s);
  const q = s.q;
  const cat = CATEGORY_BY_ID.get(r.cat)!;
  const ended = q.status !== 'playing';
  const exhausted = s.phase === 'exhausted';
  const board = s.phase === 'board';
  const n = foundCount(q);

  // سؤال جديد: نلغي مؤقتات الصور والتنبيهات السابقة ونصفّر الواجهة
  useEffect(() => {
    window.clearTimeout(toastTimer.current);
    window.clearTimeout(flashTimer.current);
    setToast(null);
    setFlash(null);
    setInfoOpen(null);
    setImageOpen(null);
    setConfirmSkip(false);
    setText('');
    busy.current = false;
    if (!exhausted && !board) inputRef.current?.focus({ preventScroll: true });
  }, [q.id, s.index, exhausted, board]);

  useEffect(() => () => { window.clearTimeout(toastTimer.current); window.clearTimeout(flashTimer.current); }, []);

  const showToast = (text: string, tone: Tone, ms = TOAST_MS) => {
    window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  };

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (ended || exhausted || board) return;
    const { session: ns, result } = guess(s, text);
    setText('');
    inputRef.current?.focus();
    const team = s.mode === 'teams' ? s.teams[s.q.turn] : null;
    switch (result.kind) {
      case 'empty':
        return;
      case 'correct': {
        setSession(ns);
        const ans = r.answers.find((a) => a.rank === result.rank)!;
        if (ns.q.status === 'won') { play('win'); showToast('كفو! جبتها كاملة 🎉', 'good', 2600); }
        else {
          const pts = ar(pointsFor(s.mode, result.rank));
          play('correct');
          showToast(team ? `${team.symbol} ${team.name} +${pts}` : 'صح! ✓', 'good');
        }
        if (ans.image) {
          window.clearTimeout(flashTimer.current);
          setFlash(ans);
          flashTimer.current = window.setTimeout(() => setFlash(null), FLASH_MS);
        }
        return;
      }
      case 'wrong':
        setSession(ns);
        if (ns.q.status === 'lost') { play('lose'); showToast('انتهت الجولة', 'bad', 2600); }
        else { play('wrong'); showToast('مو ضمن العشرة ✕', 'bad'); }
        return;
      case 'duplicate':
        return showToast('مكشوفة من قبل — ما انخصم شي', 'info');
      case 'repeat':
        return showToast('جربتها قبل — ما انخصم شي', 'info');
      case 'ambiguous':
        return showToast('وضّح أكثر — الاسم يحتمل أكثر من إجابة', 'info');
    }
  };

  const doSkip = () => {
    if (busy.current) return;
    busy.current = true;
    setConfirmSkip(false);
    setSession(skip(s, s.index));
  };
  const doNext = () => {
    if (busy.current) return;
    busy.current = true;
    const ns = next(s, s.index);
    if (ns.phase === 'finished') onFinish(ns);
    else setSession(ns);
  };
  const doMore = () => {
    if (busy.current) return;
    const ns = addFromSameCategories(s, played);
    if (ns) { busy.current = true; setSession(ns); }
  };

  const doOpen = (id: string) => {
    if (busy.current) return;
    busy.current = true;
    play('tap');
    setSession(openCell(s, id));
  };

  const more = exhausted ? remainingSameCategories(s, played) : null;
  const picker = s.mode === 'teams' ? s.teams[pickerTeam(s)] : null;

  return (
    <section className="screen game">
      {s.mode === 'teams' && (
        <div className="teams-bar" role="list" aria-label="الفرق">
          {s.teams.map((t, i) => {
            const active = board ? pickerTeam(s) === i : !ended && !exhausted && q.turn === i;
            return (
              <div key={t.id} role="listitem" className={`team-chip ${active ? 'active' : ''}`} style={{ '--team': t.color } as React.CSSProperties} aria-current={active ? 'true' : undefined}>
                <span aria-hidden>{t.symbol}</span>
                <span className="t-name">{t.name}</span>
                <b>{ar(t.score)}</b>
                {active && <em>دوركم</em>}
              </div>
            );
          })}
        </div>
      )}

      <div className="meta-row">
        {board ? (
          <span className="q-count">باقي {ar(openCells(s).length)} من {ar(s.queue.length)}</span>
        ) : (
          <span className="q-count">السؤال {ar(Math.min(ordinal(s), s.queue.length))} من {ar(s.queue.length)}</span>
        )}
        {!board && !exhausted && <span className="cat-chip">{cat.icon} {cat.name}</span>}
        {s.mode === 'solo' && <span className="score" aria-label="إجاباتك الصحيحة">✓ {ar(s.history.filter((h) => h.id !== q.id).reduce((a, h) => a + h.found, 0) + n)} صح</span>}
      </div>

      {board ? (
        <BoardView s={s} onOpen={doOpen} picker={picker} />
      ) : exhausted ? (
        <div className="exhausted card" role="status">
          <strong>خلصت أسئلة الجلسة</strong>
          <p>{s.mode === 'teams' ? 'نقاطكم محفوظة. تبون نكمل؟' : 'إجاباتك محفوظة. تبي تكمل؟'}</p>
          <div className="col">
            {more && more.all.length > 0 ? (
              <button className="btn primary" onClick={doMore}>سؤال جديد من نفس الفئات</button>
            ) : (
              <button className="btn primary" onClick={onChangeCats}>تغيير الفئات</button>
            )}
            <button className="btn ghost" onClick={() => onFinish(finish(s))}>إنهاء الجلسة</button>
          </div>
        </div>
      ) : (
        <>
          <div className="question card">
            <h2>{r.question}</h2>
            <p className="criterion">
              <span className={`label label-${r.type}`}>{r.label}</span> {r.criterion}
            </p>
            {s.mode === 'teams' && <p className="points-note">النقاط حسب الترتيب: رقم ١ = ١٠ نقاط … رقم ١٠ = نقطة</p>}
          </div>

          <form className="guess-row" onSubmit={submit}>
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="اكتب إجابتك…"
              aria-label="اكتب إجابتك"
              disabled={ended}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="send"
            />
            <button className="btn primary" type="submit" disabled={ended}>خمّن</button>
          </form>

          <div className="toast-slot" aria-live="polite">
            {toast && <span key={toast.id} className={`toast ${toast.tone}`}>{toast.text}</span>}
          </div>

          <div className="status-row">
            <div className="progress" aria-label={`وجدت ${n} من 10`}>
              <span>وجدت {ar(n)} من {ar(10)}</span>
              <div className="bar"><i style={{ width: `${n * 10}%` }} /></div>
            </div>
            <div className="mistakes" aria-label={`الأخطاء ${q.mistakes} من ${MAX_MISTAKES}`}>
              <span>الأخطاء</span>
              {Array.from({ length: MAX_MISTAKES }, (_, i) => (
                <i key={i} className={i < q.mistakes ? 'x' : ''} aria-hidden>{i < q.mistakes ? '✕' : ''}</i>
              ))}
            </div>
          </div>

          <ol className="board" aria-label="لوحة الإجابات">
            {r.answers.map((a) => {
              const f = q.found[a.rank];
              const missed = !f && q.status === 'lost';
              const team = f && f.by !== null ? s.teams[f.by] : null;
              const shown = f ? (a.tieGroup ? f.form : a.name) : missed ? a.name : null;
              const col = a.rank <= 5 ? 2 : 1; // RTL: العمود ١ يمين (٦–١٠) والعمود ٢ يسار (١–٥)
              const row = ((a.rank - 1) % 5) + 1;
              return (
                <li
                  key={a.rank}
                  className={`slot ${f ? 'found' : missed ? 'missed' : 'hidden'}`}
                  style={{ gridColumn: col, gridRow: row }}
                  data-rank={a.rank}
                >
                  <span className="rank">{ar(a.rank)}</span>
                  <span className="name">{shown ?? '؟؟؟؟؟؟'}</span>
                  {missed && <span className="tag">لم تكشف</span>}
                  {f && (
                    <span className="tools">
                      {team && <span className="by" title={team.name} style={{ color: team.color }}>{team.symbol}<b>+{ar(pointsFor(s.mode, a.rank))}</b></span>}
                      {a.image && <button type="button" aria-label="الصورة" onClick={() => setImageOpen(a)}>🖼</button>}
                      {a.info && <button type="button" aria-label="المعلومة" aria-expanded={infoOpen === a.rank} onClick={() => setInfoOpen(infoOpen === a.rank ? null : a.rank)}>👁</button>}
                      <span className="check" aria-label="صح">✓</span>
                    </span>
                  )}
                  {(f || missed) && infoOpen === a.rank && a.info && <span className="info">{a.info}</span>}
                </li>
              );
            })}
          </ol>

          {ended ? (
            <div className={`round-end card ${q.status}`}>
              <strong>{q.status === 'won' ? 'كفو! جبتها كاملة' : 'انتهت الجولة'}</strong>
              {r.source && (
                <small className="source">
                  المصدر: {r.source.url ? <a href={r.source.url} target="_blank" rel="noreferrer">{r.source.name}</a> : r.source.name} — {r.source.date}
                  {r.source.unit ? ` · ${r.source.unit}` : ''}
                </small>
              )}
              <button className="btn primary big" onClick={doNext} autoFocus>{isLast(s) ? 'عرض النتيجة' : isBoard(s) ? 'رجوع للوحة' : 'السؤال التالي'}</button>
            </div>
          ) : (
            <button className="btn secondary skip" onClick={() => setConfirmSkip(true)}>تخطّي السؤال ⏭</button>
          )}
        </>
      )}

      {confirmSkip && (
        <Modal onClose={() => setConfirmSkip(false)} label="تأكيد التخطي">
          <p className="modal-title">{s.mode === 'teams' ? 'نتخطّى السؤال لكل الفرق؟ نقاطكم محفوظة' : 'نتخطّى السؤال؟ إجاباتك محفوظة'}</p>
          <div className="row center">
            <button className="btn primary" onClick={doSkip}>تخطّي</button>
            <button className="btn ghost" onClick={() => setConfirmSkip(false)} autoFocus>نكمل</button>
          </div>
        </Modal>
      )}
      {imageOpen?.image && (
        <Modal onClose={() => setImageOpen(null)} label={imageOpen.name}>
          <img className="answer-img" src={imageOpen.image.src} alt={imageOpen.name} />
          <small>{imageOpen.image.credit} — {imageOpen.image.license}</small>
          <button className="btn ghost" onClick={() => setImageOpen(null)} autoFocus>إغلاق</button>
        </Modal>
      )}
      {flash?.image && (
        // صورة عابرة لا تمنع الكتابة
        <div className="flash" aria-hidden><img src={flash.image.src} alt="" /></div>
      )}
    </section>
  );
}

/** لوحة الفئات: كل فئة عمود، وكل خانة سؤال مخفي العنوان حتى ينفتح */
function BoardView({ s, onOpen, picker }: { s: Session; onOpen: (id: string) => void; picker: Session['teams'][number] | null }) {
  const done = new Map(s.history.map((h) => [h.id, h]));
  const cats = [...new Set([...s.config.categories, ...s.queue.map((id) => id.slice(0, 2))])].filter((c) => s.queue.some((id) => id.startsWith(c + '-')));
  return (
    <div className="cells-board">
      <p className="board-hint">
        {picker ? (
          <>دور <b style={{ color: picker.color }}>{picker.symbol} {picker.name}</b> يختار سؤال</>
        ) : (
          'اختر سؤال من اللوحة'
        )}
      </p>
      <div className="bcols">
        {cats.map((cid) => {
          const c = CATEGORY_BY_ID.get(cid)!;
          const ids = s.queue.filter((id) => id.startsWith(cid + '-'));
          return (
            <div className="bcol" key={cid} role="group" aria-label={c.name}>
              <div className="bhead"><span aria-hidden>{c.icon}</span><strong>{c.name}</strong></div>
              {ids.map((id, i) => {
                const h = done.get(id);
                if (!h) {
                  return (
                    <button key={id} className="cell" data-id={id} onClick={() => onOpen(id)} aria-label={`${c.name}: السؤال ${ar(i + 1)}`}>
                      {ar(i + 1)}
                    </button>
                  );
                }
                const scorers = s.mode === 'teams' ? s.teams.filter((_, t) => h.points[t] > 0) : [];
                return (
                  <div key={id} className={`cell done ${h.status}`} data-id={id} aria-label={h.status === 'skipped' ? 'متخطّى' : `${h.found} من 10`}>
                    <span>{h.status === 'skipped' ? 'تخطّي' : `${ar(h.found)} من ${ar(10)}`}</span>
                    {scorers.length > 0 && <small>{scorers.map((t) => t.symbol).join('')}</small>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Modal({ children, onClose, label }: { children: React.ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal card" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
