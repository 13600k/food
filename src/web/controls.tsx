import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { AVOIDABLE, type Avoidable } from '../shared/filter.ts';
import { GOALS, PRESETS } from '../shared/goals.ts';
import { addDays } from '../shared/time.ts';
import { MEALS, type GroupId, type MealId, type Venue } from '../shared/types.ts';
import { Crest } from './crest.tsx';
import { Icon } from './icons.tsx';
import type { View } from './data.ts';
import { SORTS, type Sort, type ViewState } from './url.ts';

const label = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

export const longDate = (date: string) => label(date, { weekday: 'long', month: 'long', day: 'numeric' });

interface DateProps {
  date: string;
  today: string;
  range: { first: string; last: string };
  onPick: (date: string) => void;
}

export function DateNav({ date, today, range, onPick }: DateProps) {
  const input = useRef<HTMLInputElement>(null);
  const pick = (next: string) => next && next !== date && onPick(next);
  return (
    <div class="date-nav">
      <button type="button" aria-label="Previous day" disabled={date <= range.first} onClick={() => pick(addDays(date, -1))}><Icon name="left" /></button>
      <label class="date-label">
        <span class="full">{date === today ? 'Today, ' : ''}{label(date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
        <span class="brief">{date === today ? 'Today' : `${label(date, { weekday: 'short' })} ${label(date, { day: 'numeric' })}`}</span>
        <input ref={input} type="date" aria-label="Date" value={date} min={range.first} max={range.last}
          onClick={() => { try { input.current?.showPicker(); } catch { /* the native control still works */ } }}
          onChange={(e) => pick((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <button type="button" aria-label="Next day" disabled={date >= range.last} onClick={() => pick(addDays(date, 1))}><Icon name="right" /></button>
    </div>
  );
}

export function MealTabs({ meal, names, onPick }: { meal: MealId; names: Record<MealId, string>; onPick: (meal: MealId) => void }) {
  return (
    <div class="segments" role="group" aria-label="Meal">
      {MEALS.map((m) => (
        <button key={m} type="button" aria-pressed={m === meal} onClick={() => onPick(m)}>{names[m]}</button>
      ))}
    </div>
  );
}

export function Ask({ state, go }: Pick<View, 'state' | 'go'>) {
  const [draft, setDraft] = useState(state.text);
  useEffect(() => setDraft(state.text), [state.text]);
  return (
    <form class="ask" role="search" aria-label="Meal picks" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) go({ text: draft.trim(), goal: null }); }}>
      <label for="ask-input">What are you in the mood for?</label>
      <div class="ask-line">
        <input id="ask-input" type="text" maxLength={300} value={draft} placeholder="High fiber, no pork" enterkeyhint="go"
          onInput={(e) => setDraft((e.currentTarget as HTMLInputElement).value)} />
        <button type="submit" class="primary">Find plates</button>
      </div>
      <div class="presets" role="group" aria-label="Quick goals">
        {PRESETS.map((goal) => (
          <button key={goal} type="button" aria-pressed={state.goal === goal}
            onClick={() => go({ goal: state.goal === goal ? null : goal, text: '' })}>{GOALS[goal].label}</button>
        ))}
      </div>
    </form>
  );
}

const HALL_GROUPS: GroupId[] = ['a', 'b', 'c', 'more'];

interface ToolbarProps extends View {
  venues: Venue[];
  onClear: () => void;
}

export function Toolbar({ state, go, stars, toggleStar, venues, onClear }: ToolbarProps) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const chips: { label: string; remove: Partial<ViewState> }[] = [
    ...(state.diet ? [{ label: state.diet === 'vegan' ? 'Vegan' : 'Vegetarian', remove: { diet: null } }] : []),
    ...state.avoid.map((a) => ({ label: `No ${a.toLowerCase()}`, remove: { avoid: state.avoid.filter((x) => x !== a) } })),
    ...venues.filter((v) => state.venues.includes(v.id)).map((v) => ({ label: v.short, remove: { venues: state.venues.filter((x) => x !== v.id) } })),
  ];
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  return (
    <div class="toolbar">
      <div class="tools">
        <label class="search">
          <Icon name="search" />
          <input type="search" aria-label="Search dishes" placeholder="Search dishes" value={state.search}
            onInput={(e) => go({ search: (e.currentTarget as HTMLInputElement).value }, { replace: true })} />
        </label>
        <button type="button" class="tool" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
          <Icon name="filter" /> Filters{chips.length > 0 && ` (${chips.length})`}
        </button>
        <label class="tool sort">
          <span>Sort</span>
          <select value={state.sort} onChange={(e) => go({ sort: (e.currentTarget as HTMLSelectElement).value as Sort }, { replace: true })}>
            {Object.entries(SORTS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </label>
      </div>

      {chips.length > 0 && (
        <div class="chips" role="group" aria-label="Active filters">
          {chips.map((chip) => (
            <button key={chip.label} type="button" aria-label={`Remove filter: ${chip.label}`} onClick={() => go(chip.remove)}>{chip.label} <Icon name="close" /></button>
          ))}
          <button type="button" class="link" onClick={onClear}>Clear all</button>
        </div>
      )}

      <div id={panel} class="filters" hidden={!open}>
        <fieldset>
          <legend>Diet</legend>
          <div class="options">
            {([[null, 'Anything'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan']] as const).map(([value, text]) => (
              <label key={text} class="option"><input type="radio" name="diet" checked={state.diet === value} onChange={() => go({ diet: value })} />{text}</label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Avoid</legend>
          <div class="options">
            {AVOIDABLE.map((item: Avoidable) => (
              <label key={item} class="option"><input type="checkbox" checked={state.avoid.includes(item)} onChange={() => go({ avoid: toggle(state.avoid, item) })} />{item}</label>
            ))}
          </div>
          <p class="fine">Uses the labels Yale publishes. Dishes with no allergen information are hidden too. For a serious allergy, check with the dining staff.</p>
        </fieldset>
        <fieldset>
          <legend>Halls</legend>
          {HALL_GROUPS.map((group) => (
            <div key={group} class="options hall-line" data-line={group}>
              {venues.filter((v) => v.group === group).map((v) => (
                <span key={v.id} class="hall-option">
                  <label class="option"><input type="checkbox" checked={state.venues.includes(v.id)} onChange={() => go({ venues: toggle(state.venues, v.id) })} /><Crest venue={v.id} />{v.short}</label>
                  <button type="button" class="star" aria-pressed={stars.includes(v.id)} aria-label={`Favorite ${v.short}`} onClick={() => toggleStar(v.id)}>
                    <Icon name="star" filled={stars.includes(v.id)} />
                  </button>
                </span>
              ))}
            </div>
          ))}
          <p class="fine">Choose halls to see only those. Star your favorites to list their group first.</p>
        </fieldset>
      </div>
    </div>
  );
}
