import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { bowlSteps } from '../shared/bowl.ts';
import { artForMenu, headerArt, type ArtId } from '../shared/food-art.ts';
import { GOALS } from '../shared/goals.ts';
import { addDays, defaultMeal, formatTime, todayInNewHaven } from '../shared/time.ts';
import { type DayMenu, type GroupId, type MealId, type Venue } from '../shared/types.ts';
import { Column, listHalls } from './column.tsx';
import { Crest } from './crest.tsx';
import { Ask, DateNav, longDate, MealTabs, Toolbar } from './controls.tsx';
import { DishArtMap, FoodArt, FoodSprite } from './food-art.tsx';
import { useDay, useMedia, useNow, usePicks, useView } from './data.ts';
import { Icon } from './icons.tsx';
import { NutritionPanel, NutritionProvider, NutritionSheet, useNutrition } from './nutrition.tsx';
import { Picks } from './picks.tsx';
import { arrange, visibleVenues, whyNot } from './view.ts';
import { YaleLogo } from './yale-logo.tsx';

const GROUPS: GroupId[] = ['a', 'b', 'c', 'more'];
const MEAL_NAMES: Record<MealId, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };

export function App() {
  const narrow = useMedia('(max-width: 959px)');
  const touch = useMedia('(max-width: 959px), (hover: none)');
  const nutrition = useNutrition(touch);
  const onBack = useCallback(() => nutrition.close(), [nutrition.close]);
  const view = useView(onBack);
  const { state, go, stars } = view;
  const now = useNow();
  const today = todayInNewHaven(now);
  const date = state.date ?? today;
  const { menu, failed, retry } = useDay(date);

  const meal: MealId = state.meal ?? (menu && date === today ? defaultMeal(menu.venues, now) : 'dinner');
  const brunch = menu ? GROUPS.slice(0, 3).some((g) => menu.meals.lunch[g].some((b) => b.label === 'Brunch')) : false;
  const mealNames = { ...MEAL_NAMES, lunch: brunch ? 'Brunch' : 'Lunch' };
  const hasMenus = menu !== null && menu.venues.some((v) => v.serves.length > 0);
  const picks = usePicks(state, date, meal, hasMenus);

  useEffect(() => {
    document.title = `${mealNames[meal]}, ${longDate(date)} | Yale Menus`;
  }, [date, meal, brunch]);

  const groups = useMemo(() => {
    if (!menu) return [];
    const shown = visibleVenues(menu.venues, state.venues);
    const all = GROUPS.map((id) => ({ id, venues: shown.filter((v) => v.group === id) })).filter((g) => g.venues.length > 0);
    const starred = (venues: Venue[]) => Number(venues.some((v) => stars.includes(v.id)));
    const colleges = all.filter((g) => g.id !== 'more').sort((x, y) => starred(y.venues) - starred(x.venues));
    return [...colleges, ...all.filter((g) => g.id === 'more')];
  }, [menu, state.venues, stars]);
  const group = groups.find((g) => g.id === state.group) ?? groups[0];

  const art = useMemo(() => (menu ? artForMenu(menu) : {}), [menu]);
  const spread = useMemo(() => (menu ? headerArt(menu, meal) : []), [menu, meal]);
  // The header drawings stay still on arrival, and pop in once someone changes the meal or day.
  const arrived = useRef(state);
  const moved = useRef(false);
  moved.current ||= state.meal !== arrived.current.meal || state.date !== arrived.current.date;

  const clearFilters = () => go({ diet: null, avoid: [], venues: [] });
  const range = menu?.range ?? { first: addDays(today, -7), last: addDays(today, 20) };
  const open = nutrition.opened;
  const openDish = open && menu?.dishes[open.dish];
  const serving = open && menu
    ? [...new Set(Object.values(menu.meals[meal]).flat().flatMap((b) => b.items.filter((i) => i.dish === open.dish).flatMap((i) => i.venues)))]
    : [];
  const bowl = open && menu ? bowlSteps(open.dish, menu, meal, serving) : null;

  return (
    <DishArtMap.Provider value={art}><NutritionProvider value={nutrition.context}>
      <FoodSprite />
      <a class="skip" href="#menus">Skip to menus</a>
      <header class="masthead">
        <a class="brand" href="/" aria-label="Yale Menus"><YaleLogo /> Menus</a>
        {menu?.updatedAt && <Updated menu={menu} />}
      </header>
      <nav class="when" aria-label="Date and meal">
        <div class="when-line">
          <DateNav date={date} today={today} range={range} onPick={(d) => go({ date: d === today ? null : d, meal })} />
          <MealTabs meal={meal} names={mealNames} onPick={(m) => go({ meal: m })} />
        </div>
      </nav>

      <div class="hero">
        <h1><span class="meal">{mealNames[meal]}</span><span class="vh">, </span><span class="day">{longDate(date)}</span></h1>
        <Spread key={`${date} ${meal}`} art={spread} moved={moved.current} />
        <Ask state={state} go={go} />
      </div>

      <main id="menus" tabIndex={-1}>
        {menu?.stale && (
          <p class="notice"><Icon name="alert" /> Nutrislice isn't responding, so these menus may be out of date.</p>
        )}
        {picks.asking && hasMenus && menu && (
          <Picks reply={picks.reply} failed={picks.failed} menu={menu} meal={meal} mealName={mealNames[meal]} now={now} columns={groups.map((g) => g.id)}
            label={state.goal ? GOALS[state.goal].label : `“${state.text}”`} onRetry={picks.retry} onClose={() => go({ goal: null, text: '' })} />
        )}
        {failed ? (
          <div class="empty"><FoodArt id="plate" /><p>Menus couldn't load. Check your connection to the tailnet.</p><button type="button" class="primary" onClick={retry}>Try again</button></div>
        ) : !menu ? (
          <Skeleton />
        ) : !hasMenus ? (
          <NoMenus menu={menu} date={date} onPick={(d) => go({ date: d === today ? null : d })} />
        ) : (
          <>
            <Toolbar {...view} venues={menu.venues} onClear={clearFilters} />
            {narrow && group && groups.length > 1 && (
              <div class="group-tabs" role="group" aria-label="Halls">
                {groups.map((g) => (
                  <button key={g.id} type="button" data-line={g.id} aria-pressed={g.id === group.id} onClick={() => go({ group: g.id }, { replace: true })}
                    aria-label={g.id === 'more' ? 'More places' : listHalls(g.venues.map((v) => v.short))}>
                    {g.id === 'more' ? 'More places' : <span class="tab-crests">{g.venues.map((v) => <Crest key={v.id} venue={v.id} />)}</span>}
                  </button>
                ))}
              </div>
            )}
            <Menus {...{ menu, meal, mealName: mealNames[meal], date, now, state, clearFilters, go }}
              groups={narrow ? (group ? [group] : []) : groups}
              onSwipe={narrow && group ? (step) => {
                const next = groups[groups.indexOf(group) + step];
                if (next) go({ group: next.id }, { replace: true });
              } : undefined} />
          </>
        )}
      </main>

      <footer>
        <p>Unofficial, and not run by Yale. Menus and allergens come from <a href="https://yalehospitality.nutrislice.com/">Yale Hospitality on Nutrislice</a>, and hours from <a href="https://hospitality.yale.edu/hours-locations">Yale Hospitality's own site</a>.</p>
        <p>Numbers marked ~ are rough AI estimates. Drawings show the kind of dish, not how it looks today.</p>
      </footer>

      {open && openDish && menu && (touch ? (
        open.pinned && <NutritionSheet opened={open} dish={openDish} venues={menu.venues} serving={serving} bowl={bowl} onClose={nutrition.close} />
      ) : (
        <NutritionPanel opened={open} dish={openDish} venues={menu.venues} serving={serving} bowl={bowl} onClose={nutrition.close}
          onEnter={nutrition.keep} onLeave={nutrition.context.leave} />
      ))}
    </NutritionProvider></DishArtMap.Provider>
  );
}

/** Today's menu as a picture: what the colleges are serving, standing along the bottom of the header. */
function Spread({ art, moved }: { art: ArtId[]; moved: boolean }) {
  return (
    <div class="spread" data-moved={moved || undefined} style={{ '--count': art.length }} aria-hidden="true">
      {art.map((id, i) => <div key={id} style={{ '--i': i }}><FoodArt id={id} cutOut /></div>)}
    </div>
  );
}

function Updated({ menu }: { menu: DayMenu }) {
  const at = new Date(menu.updatedAt!);
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' }).format(at);
  return <p class="updated">Checked {todayInNewHaven(at) === todayInNewHaven(new Date()) ? formatTime(time) : longDate(todayInNewHaven(at))}</p>;
}

interface MenusProps {
  menu: DayMenu;
  meal: MealId;
  mealName: string;
  date: string;
  now: Date;
  state: ReturnType<typeof useView>['state'];
  groups: { id: GroupId; venues: Venue[] }[];
  clearFilters: () => void;
  go: ReturnType<typeof useView>['go'];
  onSwipe?: (step: 1 | -1) => void;
}

function Menus({ menu, meal, mealName, date, now, state, groups, clearFilters, go, onSwipe }: MenusProps) {
  const swipe = useSwipe(onSwipe);
  const onSort = (sort: typeof state.sort) => go({ sort }, { replace: true });
  const common = { meal, mealName, date, now, sort: state.sort, onSort, searching: state.search.trim() !== '', onClearFilters: clearFilters };
  const colleges = groups.filter((g) => g.id !== 'more');
  const more = groups.find((g) => g.id === 'more');
  const places = more?.venues.filter((v) => v.serves.includes(meal)) ?? [];
  const closed = more?.venues.filter((v) => !v.serves.includes(meal)) ?? [];
  return (
    <div {...swipe}>
      {colleges.length > 0 && (
        <div class="columns" data-count={colleges.length}>
          {colleges.map((g) => (
            <Column key={g.id} group={g.id} title={g.venues.map((v) => v.short).join(', ')} venues={g.venues}
              menu={arrange(menu.meals[meal][g.id], menu.dishes, state)} {...common} />
          ))}
        </div>
      )}
      {more && (
        <section class="more" aria-labelledby="more-title">
          <h2 id="more-title">More places</h2>
          {[...Map.groupBy(closed, (v) => whyNot(v, meal).replace(/^Not serving$/, `Not serving ${mealName.toLowerCase()}`))].map(([why, venues]) => (
            <p key={why} class="where">{why}: {listHalls(venues.map((v) => v.short))}.</p>
          ))}
          <div class="columns">
            {places.map((v) => (
              <Column key={v.id} group="more" title={v.name} subtitle={v.address} venues={[v]}
                menu={arrange(menu.meals[meal].more.filter((b) => b.venues.includes(v.id)), menu.dishes, state)} {...common} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** Sideways swipes change group. The tabs do the same job, and screen edges are left to the browser's Back gesture. */
function useSwipe(onSwipe?: (step: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  if (!onSwipe) return {};
  return {
    onTouchStart(e: TouchEvent) {
      const t = e.touches[0]!;
      const edge = t.clientX < 28 || t.clientX > innerWidth - 28;
      start.current = e.touches.length === 1 && !edge ? { x: t.clientX, y: t.clientY } : null;
    },
    onTouchEnd(e: TouchEvent) {
      const from = start.current;
      const t = e.changedTouches[0]!;
      start.current = null;
      if (!from) return;
      const [dx, dy] = [t.clientX - from.x, t.clientY - from.y];
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2.5 * Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1);
    },
  };
}

/** "All 14 dining halls are closed for winter recess through January 14." */
function allClosed(venues: Venue[]): string | null {
  const halls = venues.filter((v) => v.group !== 'more');
  const why = halls[0]?.closed;
  return why && halls.every((v) => v.closed === why) ? `All ${halls.length} dining halls are ${why.charAt(0).toLowerCase()}${why.slice(1)}.` : null;
}

function NoMenus({ menu, date, onPick }: { menu: DayMenu; date: string; onPick: (date: string) => void }) {
  const { before, after } = menu.nearest;
  return (
    <div class="empty">
      <FoodArt id="plate" />
      <p>{allClosed(menu.venues) ?? `No menus are published for ${longDate(date)}. The halls may be closed, or the menu isn't posted yet.`}</p>
      <p class="empty-links">
        {before && <button type="button" class="primary" onClick={() => onPick(before)}>Go to {longDate(before)}</button>}
        {after && <button type="button" class="primary" onClick={() => onPick(after)}>Go to {longDate(after)}</button>}
      </p>
    </div>
  );
}

function Skeleton() {
  return (
    <div class="columns" role="status" aria-label="Loading menus">
      {[0, 1, 2].map((c) => (
        <div key={c} class="column skeleton" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <span key={i} style={{ width: `${88 - ((i * 17 + c * 11) % 45)}%` }} />)}</div>
      ))}
    </div>
  );
}

