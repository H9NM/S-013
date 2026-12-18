import { useMemo, useState } from 'react';
import { CATEGORIES, CATEGORY_BY_ID, FILTERS, ROUND_BY_ID, READY_IDS, readyInCategory } from '../data';
import type { FilterKey } from '../types';
import { ar, normalize } from '../logic/normalize';
import { buildPlan, eligibleCategories, randomCategories, reduceToAvailable, swapCategory, wantedCount, type Plan, type SelectionConfig } from '../logic/draw';
import type { Layout, Mode, Session } from '../logic/game';

/* ───────── أدوات صغيرة ───────── */

export function count(n: number, one: string, two: string, few: string, many = one): string {
  if (n === 1) return `${one} واحد${one.endsWith('ة') ? 'ة' : ''}`;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${ar(n)} ${few}`;
  return `${ar(n)} ${many}`;
}
export const qCount = (n: number) => count(n, 'سؤال', 'سؤالين', 'أسئلة');
export const cCount = (n: number) => count(n, 'فئة', 'فئتين', 'فئات');

function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`زيادة ${label}`} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>+</button>
      <output aria-live="polite">{ar(value)}</output>
      <button type="button" aria-label={`إنقاص ${label}`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>−</button>
    </div>
  );
}

function StickyBar({ children }: { children: React.ReactNode }) {
  return <div className="sticky-bar">{children}</div>;
}

/* ───────── الشاشة الأولى ───────── */

export function Home({ saved, onMode, onResume, onDiscard }: { saved: Session | null; onMode: (m: Mode) => void; onResume: () => void; onDiscard: () => void }) {
  const resumable = saved && saved.phase !== 'finished';
  return (
    <section className="screen home">
      {resumable && (
        <div className="resume card">
          <div>
            <strong>كمّل جلستك</strong>
            <small>
              {saved.mode === 'teams' ? 'فرق' : 'فردي'}{saved.layout === 'board' ? ' · لوحة' : ''} · السؤال {ar(Math.min(saved.history.length + 1, saved.queue.length))} من {ar(saved.queue.length)} ·{' '}
              {saved.mode === 'solo' ? `${ar(saved.history.reduce((a, h) => a + h.found, 0) + (saved.history.some((h) => h.id === saved.q.id) ? 0 : Object.keys(saved.q.found).length))} إجابة صحيحة` : saved.teams.map((t) => `${t.symbol} ${ar(t.score)}`).join(' · ')}
            </small>
          </div>
          <div className="row">
            <button className="btn primary" onClick={onResume}>كمّل</button>
            <button className="btn ghost small" onClick={onDiscard}>احذفها</button>
          </div>
        </div>
      )}
      <h2 className="prompt">كيف ودّك تلعب؟</h2>
      <div className="mode-cards">
        <button className="mode-card" onClick={() => onMode('solo')}>
          <span className="big-icon" aria-hidden>🙋</span>
          <strong>فردي</strong>
          <small>العب لحالك وشوف كم إجابة تجيب</small>
        </button>
        <button className="mode-card" onClick={() => onMode('teams')}>
          <span className="big-icon" aria-hidden>👥</span>
          <strong>فرق</strong>
          <small>من ٢ إلى ٤ فرق على نفس الجهاز</small>
        </button>
      </div>
    </section>
  );
}

/* ───────── إعداد الفرق ───────── */

export interface TeamDraft { name: string; color: string; symbol: string }
export const COLORS = ['#5B2A9E', '#E0862B', '#14917F', '#D64570', '#2F6FD6', '#7A8B1F'];
export const SYMBOLS = ['🦅', '🐪', '🐆', '🐎', '🦁', '🐺', '⭐', '🔥'];
export const DEFAULT_TEAMS: TeamDraft[] = [
  { name: 'الصقور', color: COLORS[0], symbol: '🦅' },
  { name: 'الهجن', color: COLORS[1], symbol: '🐪' },
  { name: 'النمور', color: COLORS[2], symbol: '🐆' },
  { name: 'الخيّالة', color: COLORS[3], symbol: '🐎' },
];

export function teamsError(teams: TeamDraft[]): string | null {
  if (teams.length < 2 || teams.length > 4) return 'عدد الفرق من ٢ إلى ٤';
  if (teams.some((t) => !t.name.trim())) return 'كل فريق يحتاج اسم';
  const names = teams.map((t) => normalize(t.name));
  if (new Set(names).size !== names.length) return 'فيه اسمين متشابهين — غيّر واحد منهم';
  if (new Set(teams.map((t) => t.symbol)).size !== teams.length) return 'كل فريق له رمز مختلف';
  return null;
}

export function TeamsSetup({ teams, setTeams, onNext }: { teams: TeamDraft[]; setTeams: (t: TeamDraft[]) => void; onNext: () => void }) {
  const err = teamsError(teams);
  const upd = (i: number, p: Partial<TeamDraft>) => setTeams(teams.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const nextSymbol = (i: number) => {
    const used = new Set(teams.map((t) => t.symbol));
    const start = SYMBOLS.indexOf(teams[i].symbol);
    for (let k = 1; k <= SYMBOLS.length; k++) {
      const s = SYMBOLS[(start + k) % SYMBOLS.length];
      if (!used.has(s)) return s;
    }
    return teams[i].symbol;
  };
  const add = () => {
    const free = DEFAULT_TEAMS.find((d) => !teams.some((t) => t.symbol === d.symbol || normalize(t.name) === normalize(d.name)));
    const sym = SYMBOLS.find((s) => !teams.some((t) => t.symbol === s))!;
    setTeams([...teams, free ?? { name: `فريق ${ar(teams.length + 1)}`, color: COLORS[teams.length % COLORS.length], symbol: sym }]);
  };
  return (
    <section className="screen">
      <h2 className="prompt">جهّزوا الفرق</h2>
      <p className="hint">من ٢ إلى ٤ فرق. الفريق البادئ يُسحب مرة وحدة، وبعدها يتناوب البدء كل سؤال.</p>
      <div className="teams-edit">
        {teams.map((t, i) => (
          <div className="team-edit card" key={i} style={{ '--team': t.color } as React.CSSProperties}>
            <button className="symbol" type="button" aria-label="غيّر الرمز" onClick={() => upd(i, { symbol: nextSymbol(i) })}>{t.symbol}</button>
            <input aria-label={`اسم الفريق ${ar(i + 1)}`} value={t.name} maxLength={18} onChange={(e) => upd(i, { name: e.target.value })} />
            <div className="swatches" role="radiogroup" aria-label="لون الفريق">
              {COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={t.color === c} aria-label={c} className={t.color === c ? 'on' : ''} style={{ background: c }} onClick={() => upd(i, { color: c })} />
              ))}
            </div>
            {teams.length > 2 && <button className="icon-btn" aria-label="احذف الفريق" onClick={() => setTeams(teams.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
      </div>
      {teams.length < 4 && <button className="btn ghost" onClick={add}>＋ أضف فريق</button>}
      <StickyBar>
        <span className={err ? 'reason' : ''}>{err ?? `${ar(teams.length)} فرق جاهزة`}</span>
        <button className="btn primary" disabled={!!err} onClick={onNext}>التالي</button>
      </StickyBar>
    </section>
  );
}

/* ───────── طريقة الاختيار ───────── */

export function Method({ layout, setLayout, onManual, onRandom, onQuick }: {
  layout: Layout;
  setLayout: (l: Layout) => void;
  onManual: () => void;
  onRandom: () => void;
  onQuick: () => void;
}) {
  return (
    <section className="screen">
      <h2 className="prompt">نظام اللعب</h2>
      <div className="layout-pick" role="radiogroup" aria-label="نظام اللعب">
        <button role="radio" aria-checked={layout === 'sequence'} className={layout === 'sequence' ? 'on' : ''} onClick={() => setLayout('sequence')}>
          <strong>سؤال ورا سؤال</strong>
          <small>تختار الفئات ويجيك السؤال على طول</small>
        </button>
        <button role="radio" aria-checked={layout === 'board'} className={layout === 'board' ? 'on' : ''} onClick={() => setLayout('board')}>
          <strong>لوحة الفئات</strong>
          <small>الفئات أعمدة، وكل دور يختار سؤاله من اللوحة</small>
        </button>
      </div>
      <h2 className="prompt">كيف نختار الأسئلة؟</h2>
      <p className="hint">اقتراحنا: ٦ فئات × ٣ أسئلة — وتقدر تغيّره من سؤال واحد إلى كل الأسئلة المتاحة.</p>
      <div className="mode-cards">
        <button className="mode-card" onClick={onManual}>
          <span className="big-icon" aria-hidden>✋</span>
          <strong>أختار بنفسي</strong>
          <small>اختر الفئات، وبعدها الأسئلة أو خلّها مفاجأة</small>
        </button>
        <button className="mode-card" onClick={onRandom}>
          <span className="big-icon" aria-hidden>🎲</span>
          <strong>عشوائي بالكامل</strong>
          <small>حدّد عدد الفئات والأسئلة واحنا نسحب</small>
        </button>
      </div>
      {layout === 'sequence' && <button className="btn ghost wide" onClick={onQuick}>⚡ قيم عشوائي سريع — سؤال واحد من كل الفئات</button>}
    </section>
  );
}

/* ───────── اختيار الفئات ───────── */

export function Categories({ selected, setSelected, played, modeLabel, perCat, onStart, onPick, onSurprise }: {
  selected: string[];
  setSelected: (c: string[]) => void;
  played: ReadonlySet<string>;
  modeLabel: string;
  perCat: number;
  onStart: () => void;
  onPick: () => void;
  onSurprise: () => void;
}) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<FilterKey | null>(null);
  const nq = normalize(q);
  const visible = CATEGORIES.filter((c) => (!filter || c.filters.includes(filter)) && (!nq || normalize(c.name).includes(nq)));
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const total = selected.reduce((s, c) => s + readyInCategory(c).length, 0);
  const startCount = selected.reduce((s, c) => s + Math.min(perCat, readyInCategory(c).length), 0);
  return (
    <section className="screen">
      <h2 className="prompt">اختر الفئات</h2>
      <input className="search" type="search" placeholder="ابحث عن فئة…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ابحث عن فئة" />
      <div className="chips" role="toolbar" aria-label="تصفية الفئات">
        <button className={`chip ${!filter ? 'on' : ''}`} onClick={() => setFilter(null)}>الكل</button>
        {FILTERS.map((f) => (
          <button key={f.key} className={`chip ${filter === f.key ? 'on' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(filter === f.key ? null : f.key)}>{f.label}</button>
        ))}
      </div>
      <div className="row between">
        <button className="btn ghost small" onClick={() => setSelected([...new Set([...selected, ...visible.filter((c) => readyInCategory(c.id).length).map((c) => c.id)])])}>تحديد الكل</button>
        <button className="btn ghost small" onClick={() => setSelected([])} disabled={!selected.length}>مسح الاختيار</button>
      </div>
      <div className="cat-grid">
        {visible.map((c) => {
          const ready = readyInCategory(c.id);
          const fresh = ready.filter((id) => !played.has(id)).length;
          const on = selected.includes(c.id);
          return (
            <button key={c.id} className={`cat-card ${on ? 'on' : ''}`} aria-pressed={on} disabled={!ready.length} onClick={() => toggle(c.id)}>
              <span className="cat-icon" aria-hidden>{c.icon}</span>
              <strong>{c.name}</strong>
              <small>{ar(ready.length)} مكتملة · {ar(fresh)} ما لعبتها</small>
              {on && <span className="tick" aria-hidden>✓</span>}
            </button>
          );
        })}
        {!visible.length && <p className="hint">ما فيه فئة بهالاسم.</p>}
      </div>
      <StickyBar>
        <span className={selected.length ? 'bar-sum' : 'reason'}>
          {selected.length ? `${modeLabel} · ${cCount(selected.length)} · ${qCount(startCount)}` : 'اختر فئة وحدة على الأقل'}
          {selected.length > 0 && <small> ({ar(total)} متاح)</small>}
        </span>
        <div className="row wrap bar-actions">
          <button className="btn ghost small" disabled={!selected.length} onClick={onPick}>أختار الأسئلة</button>
          <button className="btn ghost small" disabled={!selected.length} onClick={onSurprise}>فاجئني من اختياراتي</button>
          <button className="btn primary" disabled={!selected.length} onClick={onStart}>ابدأ اللعب</button>
        </div>
      </StickyBar>
    </section>
  );
}

/* ───────── اختيار الأسئلة يدويًا ───────── */

export function PickQuestions({ cats, ids, setIds, order, setOrder, played, onNext }: {
  cats: string[];
  ids: string[];
  setIds: (ids: string[]) => void;
  order: 'manual' | 'random';
  setOrder: (o: 'manual' | 'random') => void;
  played: ReadonlySet<string>;
  onNext: () => void;
}) {
  const toggle = (id: string) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <section className="screen">
      <h2 className="prompt">اختر الأسئلة</h2>
      <p className="hint">نعرض عناوين الأسئلة فقط — الحلول ما تنكشف إلا وقت اللعب.</p>
      {cats.map((cid) => {
        const c = CATEGORY_BY_ID.get(cid)!;
        const ready = readyInCategory(cid);
        const allOn = ready.every((id) => ids.includes(id));
        return (
          <div className="pick-group card" key={cid}>
            <div className="row between">
              <h3>{c.icon} {c.name}</h3>
              <button className="btn ghost small" onClick={() => setIds(allOn ? ids.filter((x) => !ready.includes(x)) : [...ids, ...ready.filter((x) => !ids.includes(x))])}>
                {allOn ? 'إلغاء الكل' : 'الكل'}
              </button>
            </div>
            <ol className="pick-list">
              {c.roundIds.map((id) => {
                const r = ROUND_BY_ID.get(id)!;
                const ok = READY_IDS.has(id);
                const pos = ids.indexOf(id);
                return (
                  <li key={id} className={ok ? '' : 'disabled'}>
                    <label>
                      <input type="checkbox" checked={pos >= 0} disabled={!ok} onChange={() => toggle(id)} />
                      <span className="num">{ar(Number(id.slice(3)))}</span>
                      <span className="title">{r.title}</span>
                      {!ok && <em>قيد المراجعة</em>}
                      {ok && played.has(id) && <em>لعبته قبل</em>}
                      {pos >= 0 && order === 'manual' && <b className="order">{ar(pos + 1)}</b>}
                    </label>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
      <StickyBar>
        <div className="seg" role="radiogroup" aria-label="ترتيب الأسئلة">
          <button role="radio" aria-checked={order === 'manual'} className={order === 'manual' ? 'on' : ''} onClick={() => setOrder('manual')}>بترتيبي</button>
          <button role="radio" aria-checked={order === 'random'} className={order === 'random' ? 'on' : ''} onClick={() => setOrder('random')}>رتّبها عشوائي</button>
        </div>
        <span className={ids.length ? '' : 'reason'}>{ids.length ? qCount(ids.length) : 'اختر سؤال واحد على الأقل'}</span>
        <button className="btn primary" disabled={!ids.length} onClick={onNext}>ابدأ اللعب</button>
      </StickyBar>
    </section>
  );
}

/* ───────── «فاجئني»: عدد لكل فئة ───────── */

export function SurpriseCounts({ cats, perCat, setPerCat, onNext }: { cats: string[]; perCat: Record<string, number>; setPerCat: (p: Record<string, number>) => void; onNext: () => void }) {
  const total = cats.reduce((s, c) => s + (perCat[c] ?? 0), 0);
  const setAll = (n: number) => setPerCat(Object.fromEntries(cats.map((c) => [c, Math.min(n, readyInCategory(c).length)])));
  return (
    <section className="screen">
      <h2 className="prompt">كم سؤال من كل فئة؟</h2>
      <p className="hint">نسحب من فئاتك فقط، وما نكشف عناوين الأسئلة قبل ما تنفتح.</p>
      <div className="row center">
        {[1, 3, 5].map((n) => <button key={n} className="btn ghost small" onClick={() => setAll(n)}>{ar(n)} من كل فئة</button>)}
        <button className="btn ghost small" onClick={() => setAll(99)}>كل المتاح</button>
      </div>
      <div className="count-list">
        {cats.map((cid) => {
          const c = CATEGORY_BY_ID.get(cid)!;
          const max = readyInCategory(cid).length;
          return (
            <div className="count-row card" key={cid}>
              <span>{c.icon} {c.name} <small>({ar(max)} متاح)</small></span>
              <Stepper label={`أسئلة ${c.name}`} value={perCat[cid] ?? 0} min={0} max={max} onChange={(n) => setPerCat({ ...perCat, [cid]: n })} />
            </div>
          );
        })}
      </div>
      <StickyBar>
        <span className={total ? '' : 'reason'}>{total ? `${cCount(cats.filter((c) => perCat[c]).length)} · ${qCount(total)}` : 'حدد سؤال واحد على الأقل'}</span>
        <button className="btn primary" disabled={!total} onClick={onNext}>ابدأ اللعب</button>
      </StickyBar>
    </section>
  );
}

/* ───────── العشوائي الكامل ───────── */

export function RandomBuilder({ n, setN, per, setPer, cats, setCats, pinned, setPinned, onNext }: {
  n: number; setN: (n: number) => void;
  per: number; setPer: (n: number) => void;
  cats: string[]; setCats: (c: string[]) => void;
  pinned: string[]; setPinned: (p: string[]) => void;
  onNext: () => void;
}) {
  const maxCats = eligibleCategories(1).length;
  const regen = (count: number, p = per) => setCats(randomCategories(count, p, pinned.filter((x) => cats.includes(x))));
  return (
    <section className="screen">
      <h2 className="prompt">تشكيلة عشوائية</h2>
      <div className="row center wrap">
        <label className="field">عدد الفئات <Stepper label="عدد الفئات" value={n} min={1} max={maxCats} onChange={(v) => { setN(v); regen(v); }} /></label>
        <label className="field">أسئلة لكل فئة <Stepper label="أسئلة لكل فئة" value={per} min={1} max={10} onChange={(v) => { setPer(v); }} /></label>
      </div>
      <div className="row center">
        <button className="btn ghost" onClick={() => regen(n)}>🔀 غيّر التشكيلة</button>
      </div>
      <div className="cat-grid">
        {cats.map((cid) => {
          const c = CATEGORY_BY_ID.get(cid)!;
          const avail = readyInCategory(cid).length;
          const pin = pinned.includes(cid);
          return (
            <div key={cid} className={`cat-card static ${pin ? 'on' : ''}`}>
              <span className="cat-icon" aria-hidden>{c.icon}</span>
              <strong>{c.name}</strong>
              <small>{ar(Math.min(per, avail))} من {ar(avail)} متاح</small>
              <div className="row center">
                <button className="btn ghost small" aria-pressed={pin} onClick={() => setPinned(pin ? pinned.filter((x) => x !== cid) : [...pinned, cid])}>{pin ? '📌 مثبّتة' : 'ثبّت'}</button>
                <button className="btn ghost small" disabled={pin} onClick={() => setCats(swapCategory(cats, cid, per))}>بدّل</button>
              </div>
            </div>
          );
        })}
      </div>
      <StickyBar>
        <span>{cCount(cats.length)} · {qCount(cats.reduce((s, c) => s + Math.min(per, readyInCategory(c).length), 0))}</span>
        <button className="btn primary" disabled={!cats.length} onClick={onNext}>ابدأ اللعب</button>
      </StickyBar>
    </section>
  );
}

/* ───────── الملخص قبل البدء ───────── */

export function Summary({ mode, teams, config, setConfig, played, onEdit, onStart }: {
  mode: Mode;
  teams: TeamDraft[];
  config: SelectionConfig;
  setConfig: (c: SelectionConfig) => void;
  played: ReadonlySet<string>;
  onEdit: () => void;
  onStart: (plan: Plan) => void;
}) {
  const [allowPlayed, setAllowPlayed] = useState(false);
  // السحب يُرسم مرة واحدة لكل إعداد؛ ويُثبّت عند الضغط على «ابدأ اللعب»
  const plan = useMemo(() => buildPlan(config, { played, allowPlayed }), [config, played, allowPlayed]);
  const cats = [...new Set(plan.ids.map((id) => ROUND_BY_ID.get(id)!.cat))];
  const wanted = wantedCount(config);
  const short = plan.shortages.length > 0;
  const reason = !plan.ids.length && !short ? 'ما فيه أسئلة في هالاختيار' : short ? 'فيه نقص — اختر وش نسوي تحت' : null;
  return (
    <section className="screen">
      <h2 className="prompt">جاهزين؟</h2>
      <div className="summary card">
        <p className="summary-line">
          {mode === 'teams' ? 'فرق' : 'فردي'} · {cCount(cats.length || config.categories.length)} · {qCount(plan.ids.length)}
        </p>
        {mode === 'teams' && (
          <p className="teams-line">{teams.map((t) => <span key={t.symbol} style={{ color: t.color }}>{t.symbol} {t.name}</span>)}</p>
        )}
        <ul className="summary-cats">
          {(config.kind === 'quick' ? [] : config.categories).map((cid) => {
            const c = CATEGORY_BY_ID.get(cid)!;
            const n = plan.ids.filter((id) => id.startsWith(cid + '-')).length;
            return <li key={cid}>{c.icon} {c.name} <b>{ar(n)}</b></li>;
          })}
          {config.kind === 'quick' && <li>⚡ سؤال واحد مفاجأة من كل الفئات</li>}
        </ul>
        <button className="btn ghost small" onClick={onEdit}>✏️ تعديل</button>
      </div>
      {short && (
        <div className="shortage card" role="alert">
          <strong>الأسئلة المتاحة أقل من المطلوب ({ar(plan.ids.length)} من {ar(wanted)})</strong>
          <ul>
            {plan.shortages.map((s) => (
              <li key={s.cat}>
                {s.cat === '*' ? 'كل الفئات' : CATEGORY_BY_ID.get(s.cat)!.name}: طلبت {ar(s.wanted)}، الجديد {ar(s.fresh)} من أصل {ar(s.total)}
              </li>
            ))}
          </ul>
          <div className="row wrap">
            {config.kind !== 'quick' && config.kind !== 'pick' && (
              <button className="btn ghost" onClick={() => setConfig(reduceToAvailable(config, plan.shortages, allowPlayed))}>قلّل العدد للمتاح</button>
            )}
            {!allowPlayed && plan.shortages.some((s) => s.total > s.fresh) && (
              <button className="btn ghost" onClick={() => setAllowPlayed(true)}>اسمح بأسئلة من جلسات سابقة</button>
            )}
          </div>
        </div>
      )}
      <StickyBar>
        <span className={reason ? 'reason' : ''}>{reason ?? 'الأسئلة تتثبت أول ما تبدأ'}</span>
        <button className="btn primary big" disabled={!!reason} onClick={() => onStart(plan)}>ابدأ اللعب</button>
      </StickyBar>
    </section>
  );
}
