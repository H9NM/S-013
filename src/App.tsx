import { useCallback, useEffect, useRef, useState } from 'react';
import { ROUND_BY_ID, readyInCategory } from './data';
import type { Plan, SelectionConfig } from './logic/draw';
import { buildPlan, randomCategories } from './logic/draw';
import { createSession, deserialize, loadPlayed, loadSession, markPlayed, saveSession, serialize, type Layout, type Mode, type Session } from './logic/game';
import { Categories, DEFAULT_TEAMS, Home, Method, PickQuestions, RandomBuilder, SurpriseCounts, Summary, TeamsSetup, type TeamDraft } from './ui/Setup';
import { Game } from './ui/Game';
import { Results } from './ui/Results';
import { loadPrefs, savePrefs } from './ui/prefs';
import { play, setSound } from './ui/sound';

type Screen = 'home' | 'teams' | 'method' | 'cats' | 'pick' | 'surprise' | 'random' | 'summary' | 'game' | 'results';
const SCREEN_KEY = 'top10.screen';

const SUGGESTED_CATS = 6;
const SUGGESTED_PER = 3;

function initialScreen(saved: Session | null): Screen {
  try {
    const last = sessionStorage.getItem(SCREEN_KEY);
    if (saved && (last === 'game' || last === 'results')) return saved.phase === 'finished' ? 'results' : 'game';
  } catch { /* */ }
  return 'home';
}

type HotData = { session?: string | null };
const hotApi = () => (window as unknown as { claude?: { hot?: { snapshot?: (fn: () => unknown) => void } } }).claude?.hot;

export default function App({ hotData = {} }: { hotData?: HotData }) {
  const [prefs, setPrefs] = useState(loadPrefs);
  // التخزين المحلي أولًا، وإن لم يتوفر (عارض محمي) نستعيد من لقطة الصفحة
  const [session, setSessionState] = useState<Session | null>(() => loadSession() ?? deserialize(hotData.session ?? null));
  const latest = useRef(session);
  latest.current = session;
  useEffect(() => {
    hotApi()?.snapshot?.(() => ({ session: latest.current ? serialize(latest.current) : null }));
  }, []);
  const [stack, setStack] = useState<Screen[]>(() => {
    const first = initialScreen(session);
    return first === 'home' ? ['home'] : ['home', first];
  });
  const screen = stack[stack.length - 1];
  const [played, setPlayed] = useState<Set<string>>(loadPlayed);

  // مسودة الإعداد
  const [mode, setMode] = useState<Mode>('solo');
  const [layout, setLayoutState] = useState<Layout>(prefs.layout ?? 'sequence');
  const setLayout = (l: Layout) => { setLayoutState(l); setPrefs((p) => ({ ...p, layout: l })); };
  const [teams, setTeams] = useState<TeamDraft[]>(() => prefs.teams?.length ? prefs.teams : DEFAULT_TEAMS.slice(0, 2));
  const [cats, setCats] = useState<string[]>([]);
  const [pickIds, setPickIds] = useState<string[]>([]);
  const [pickOrder, setPickOrder] = useState<'manual' | 'random'>('manual');
  const [perCat, setPerCat] = useState<Record<string, number>>({});
  const [randN, setRandN] = useState(SUGGESTED_CATS);
  const [randPer, setRandPer] = useState(SUGGESTED_PER);
  const [randCats, setRandCats] = useState<string[]>([]);
  const [pinned, setPinned] = useState<string[]>([]);
  const [config, setConfig] = useState<SelectionConfig | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.dark ? 'dark' : 'light';
    setSound(prefs.sound);
    savePrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    try { sessionStorage.setItem(SCREEN_KEY, screen); } catch { /* */ }
    window.scrollTo({ top: 0 });
  }, [screen]);

  /** كل حركة في اللعب تُحفظ محليًا فورًا */
  const setSession = useCallback((s: Session | null) => {
    setSessionState(s);
    saveSession(s);
    if (s) markPlayed(s.history.map((h) => h.id));
  }, []);

  const go = (s: Screen) => {
    if (s === 'cats' || s === 'summary' || s === 'random' || s === 'pick') setPlayed(loadPlayed());
    setStack((st) => [...st, s]);
  };
  const reset = (...s: Screen[]) => setStack(['home', ...s.filter((x) => x !== 'home')]);
  const back = () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st));

  const chooseMode = (m: Mode) => {
    play('tap');
    setMode(m);
    go(m === 'teams' ? 'teams' : 'method');
  };

  type Opts = { mode: Mode; teams: TeamDraft[]; layout: Layout };

  const start = (plan: Plan, c: SelectionConfig | null = config, o: Opts = { mode, teams, layout }) => {
    if (!c || !plan.ids.length) return;
    const s = createSession({
      mode: o.mode,
      layout: o.layout,
      teams: o.teams.map((t, i) => ({ ...t, name: t.name.trim(), id: `t${i}` })),
      config: c,
      queue: plan.ids,
    });
    if (o.mode === 'teams') setPrefs((p) => ({ ...p, teams: o.teams }));
    setSession(s);
    reset('game');
  };

  /** يبدأ اللعب على طول؛ شاشة الملخص تظهر فقط إذا فيه نقص يحتاج قرار */
  const launch = (c: SelectionConfig, o?: Opts) => {
    const p = buildPlan(c, { played: loadPlayed() });
    if (p.ids.length && !p.shortages.length) return start(p, c, o);
    setPlayed(loadPlayed());
    setConfig(c);
    go('summary');
  };

  const replay = () => {
    if (!session) return;
    const c = session.config;
    const o: Opts = {
      mode: session.mode,
      teams: session.mode === 'teams' ? session.teams.map(({ name, color, symbol }) => ({ name, color, symbol })) : teams,
      layout: session.layout ?? 'sequence',
    };
    setMode(o.mode);
    setTeams(o.teams);
    setLayoutState(o.layout);
    let nc: SelectionConfig = c;
    if (c.kind === 'pick') {
      // نفس الفئات وبنفس العدد، بأسئلة جديدة قدر الإمكان
      const per: Record<string, number> = {};
      for (const id of c.ids) { const k = ROUND_BY_ID.get(id)!.cat; per[k] = (per[k] ?? 0) + 1; }
      nc = { kind: 'surprise', categories: c.categories.filter((k) => per[k]), perCat: per };
    }
    setStack(['home']);
    launch(nc, o);
  };

  const changeCats = () => {
    if (session) {
      setMode(session.mode);
      if (session.mode === 'teams') setTeams(session.teams.map(({ name, color, symbol }) => ({ name, color, symbol })));
    }
    reset(...(session?.mode === 'teams' ? (['teams', 'method'] as Screen[]) : (['method'] as Screen[])));
  };

  const editSelection = () => {
    if (stack.length > 2) back();
    else reset(...((mode === 'teams' ? ['teams', 'method'] : ['method']) as Screen[]));
  };

  return (
    <div className="app">
      <header className="top">
        <div className="top-side">
          {stack.length > 1 && <button className="icon-btn" aria-label="رجوع" onClick={back}>→</button>}
        </div>
        <h1 className="logo" onClick={() => reset()}>
          <span className="logo-text">توب <span className="ten">10</span></span>
          <i className="underline" aria-hidden />
          <small>النسخة السعودية</small>
        </h1>
        <div className="top-side end">
          <button className="icon-btn" aria-label={prefs.sound ? 'كتم الصوت' : 'تشغيل الصوت'} aria-pressed={prefs.sound} onClick={() => setPrefs({ ...prefs, sound: !prefs.sound })}>{prefs.sound ? '🔊' : '🔇'}</button>
          <button className="icon-btn" aria-label="الوضع الليلي" aria-pressed={prefs.dark} onClick={() => setPrefs({ ...prefs, dark: !prefs.dark })}>{prefs.dark ? '☀️' : '🌙'}</button>
        </div>
      </header>

      <main>
        {screen === 'home' && (
          <Home
            saved={session}
            onMode={chooseMode}
            onResume={() => go(session?.phase === 'finished' ? 'results' : 'game')}
            onDiscard={() => setSession(null)}
          />
        )}
        {screen === 'teams' && <TeamsSetup teams={teams} setTeams={setTeams} onNext={() => go('method')} />}
        {screen === 'method' && (
          <Method
            layout={layout}
            setLayout={setLayout}
            onManual={() => { go('cats'); }}
            onRandom={() => {
              if (!randCats.length) setRandCats(randomCategories(randN, randPer));
              go('random');
            }}
            onQuick={() => launch({ kind: 'quick', categories: [] })}
          />
        )}
        {screen === 'cats' && (
          <Categories
            selected={cats}
            setSelected={setCats}
            played={played}
            modeLabel={`${mode === 'teams' ? 'فرق' : 'فردي'} · ${layout === 'board' ? 'لوحة' : 'سؤال ورا سؤال'}`}
            perCat={SUGGESTED_PER}
            onStart={() => launch({ kind: 'surprise', categories: cats, perCat: Object.fromEntries(cats.map((c) => [c, Math.min(SUGGESTED_PER, readyInCategory(c).length)])) })}
            onPick={() => { setPickIds(pickIds.filter((id) => cats.includes(id.slice(0, 2)))); go('pick'); }}
            onSurprise={() => {
              setPerCat(Object.fromEntries(cats.map((c) => [c, perCat[c] ?? Math.min(SUGGESTED_PER, readyInCategory(c).length)])));
              go('surprise');
            }}
          />
        )}
        {screen === 'pick' && (
          <PickQuestions
            cats={cats} ids={pickIds} setIds={setPickIds} order={pickOrder} setOrder={setPickOrder} played={played}
            onNext={() => launch({ kind: 'pick', categories: cats, ids: pickIds, order: pickOrder })}
          />
        )}
        {screen === 'surprise' && (
          <SurpriseCounts
            cats={cats} perCat={perCat} setPerCat={setPerCat}
            onNext={() => launch({ kind: 'surprise', categories: cats.filter((c) => perCat[c] > 0), perCat })}
          />
        )}
        {screen === 'random' && (
          <RandomBuilder
            n={randN} setN={setRandN} per={randPer} setPer={setRandPer}
            cats={randCats} setCats={setRandCats} pinned={pinned} setPinned={setPinned}
            onNext={() => launch({ kind: 'random', categories: randCats, perCat: Object.fromEntries(randCats.map((c) => [c, randPer])) })}
          />
        )}
        {screen === 'summary' && config && (
          <Summary
            mode={mode} teams={teams} config={config} setConfig={setConfig} played={played}
            onEdit={editSelection}
            onStart={(p) => start(p)}
          />
        )}
        {screen === 'game' && session && (
          <Game
            session={session}
            setSession={setSession}
            played={played}
            onFinish={(s) => { setSession(s); go('results'); }}
            onChangeCats={changeCats}
          />
        )}
        {screen === 'results' && session && (
          <Results session={session} onReplay={replay} onChange={changeCats} onHome={() => reset()} />
        )}
        {(screen === 'game' || screen === 'results') && !session && (
          <div className="screen"><p className="hint">ما فيه جلسة محفوظة.</p><button className="btn primary" onClick={() => reset()}>الرئيسية</button></div>
        )}
      </main>
      <footer className="foot">بيانات الإحصاءات موثّقة بمصادرها · قوائم «اختيارات اللعبة» ليست تصويتًا</footer>
    </div>
  );
}
