import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { Avoidable, Diet } from '../shared/filter.ts';
import type { DayMenu, MealId, PicksResponse } from '../shared/types.ts';
import { readUrl, writeUrl, type ViewState } from './url.ts';

const PREFS_KEY = 'yale-menus';

interface Prefs {
  diet: Diet | null;
  avoid: Avoidable[];
  stars: string[];
}

function loadPrefs(): Prefs {
  try {
    return { diet: null, avoid: [], stars: [], ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
  } catch {
    return { diet: null, avoid: [], stars: [] };
  }
}

function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private browsing can refuse storage; the page works without it.
  }
}

export interface View {
  state: ViewState;
  stars: string[];
  /** Changes the view. Typing replaces the history entry; choices add one, so Back undoes them. */
  go: (patch: Partial<ViewState>, options?: { replace?: boolean }) => void;
  toggleStar: (venue: string) => void;
}

export function useView(onBack: () => void): View {
  const [prefs, setPrefs] = useState(loadPrefs);
  const [state, setState] = useState(() => {
    const fromUrl = readUrl(location.search);
    const filtered = fromUrl.diet !== null || fromUrl.avoid.length > 0;
    return filtered ? fromUrl : { ...fromUrl, diet: prefs.diet, avoid: prefs.avoid };
  });
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    history.replaceState(null, '', writeUrl(latest.current));
    const back = () => {
      onBack();
      setState(readUrl(location.search));
    };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, [onBack]);

  const go = useCallback<View['go']>((patch, { replace = false } = {}) => {
    const next = { ...latest.current, ...patch };
    const url = writeUrl(next);
    if (url !== writeUrl(latest.current)) history[replace ? 'replaceState' : 'pushState'](null, '', url);
    latest.current = next;
    setState(next);
    if ('diet' in patch || 'avoid' in patch) {
      setPrefs((p) => {
        const saved = { ...p, diet: next.diet, avoid: next.avoid };
        savePrefs(saved);
        return saved;
      });
    }
  }, []);

  const toggleStar = useCallback((venue: string) => {
    setPrefs((p) => {
      const stars = p.stars.includes(venue) ? p.stars.filter((s) => s !== venue) : [...p.stars, venue];
      const saved = { ...p, stars };
      savePrefs(saved);
      return saved;
    });
  }, []);

  return { state, stars: prefs.stars, go, toggleStar };
}

const loaded = new Map<string, { menu: DayMenu; at: number }>();
const FRESH_MS = 10 * 60_000;

async function loadDay(date: string): Promise<DayMenu> {
  const response = await fetch(`/api/day?date=${date}`);
  if (!response.ok) throw new Error(`menus answered ${response.status}`);
  const menu = (await response.json()) as DayMenu;
  loaded.set(date, { menu, at: Date.now() });
  return menu;
}

const addDay = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export function useDay(date: string) {
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const load = useCallback(
    (quiet = false) =>
      loadDay(date).then(
        () => {
          setFailed(null);
          redraw((n) => n + 1);
        },
        () => void (quiet || setFailed(date)),
      ),
    [date],
  );

  useEffect(() => {
    const refreshIfOld = () => {
      const known = loaded.get(date);
      if (!known || Date.now() - known.at > FRESH_MS) void load(known !== undefined);
    };
    refreshIfOld();
    // The neighbours are the likeliest next stop, so stepping a day feels instant.
    const soon = setTimeout(() => {
      for (const near of [addDay(date, 1), addDay(date, -1)]) if (!loaded.has(near)) loadDay(near).catch(() => {});
    }, 800);
    const onVisible = () => document.visibilityState === 'visible' && refreshIfOld();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(soon);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [date, load]);

  const menu = loaded.get(date)?.menu ?? null;
  return { menu, failed: failed === date && !menu, retry: () => { setFailed(null); void load(); } };
}

const POLL_MS = 2_500;
const GIVE_UP_MS = 150_000;

export function usePicks(state: ViewState, date: string, meal: MealId, ready: boolean) {
  const [reply, setReply] = useState<PicksResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const asking = state.goal !== null || state.text.trim() !== '';
  const body = JSON.stringify({
    date, meal, goal: state.goal, text: state.goal ? '' : state.text, diet: state.diet, avoid: state.avoid, venues: state.venues,
  });

  useEffect(() => {
    setReply(null);
    setFailed(false);
    if (!asking || !ready) return;
    const abort = new AbortController();
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const response = await fetch('/api/picks', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: abort.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const next = (await response.json()) as PicksResponse;
        const late = next.status === 'pending' && Date.now() - started > GIVE_UP_MS;
        setReply(late ? { ...next, status: 'unavailable' } : next);
        if (next.status === 'pending' && !late) timer = setTimeout(ask, POLL_MS);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    };
    void ask();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [body, asking, ready, tries]);

  return { asking, reply, failed, retry: () => setTries((n) => n + 1) };
}

/** The current time, updated each minute so "open until" stays right. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}
