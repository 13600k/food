import { createContext } from 'preact';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Dish, Nutrition, Venue } from '../shared/types.ts';
import type { BowlPlan } from '../shared/bowl.ts';
import { BowlSteps } from './bowl.tsx';
import { DishArt } from './food-art.tsx';
import { Icon } from './icons.tsx';

/** "280", "~280" for an estimate, "–" when nothing was published. */
export function amount(dish: Dish, key: 'calories' | 'protein' | 'fiber'): string {
  const value = dish.nutrition?.[key];
  if (value === null || value === undefined) return '–';
  return `${dish.source === 'estimate' ? '~' : ''}${Math.round(value)}${key === 'calories' ? '' : 'g'}`;
}

export function spoken(dish: Dish): string {
  const n = dish.nutrition;
  if (!n) return `${dish.name}, nutrition not published`;
  const about = dish.source === 'estimate' ? 'estimated ' : '';
  return `${dish.name}, ${about}${n.calories} calories, ${n.protein ?? 'unknown'} grams protein, ${n.fiber ?? 'unknown'} grams fiber${dish.warning ? ', numbers look wrong' : ''}`;
}

const MAIN_ROWS: [keyof Nutrition, string, string, boolean?][] = [
  ['fat', 'Total fat', 'g'], ['satFat', 'Saturated', 'g', true], ['transFat', 'Trans', 'g', true],
  ['cholesterol', 'Cholesterol', 'mg'], ['sodium', 'Sodium', 'mg'],
  ['carbs', 'Total carbs', 'g'], ['fiber', 'Fiber', 'g', true], ['sugar', 'Sugar', 'g', true],
  ['protein', 'Protein', 'g'],
];
const MINOR_ROWS: [keyof Nutrition, string, string][] = [
  ['potassium', 'Potassium', 'mg'], ['calcium', 'Calcium', 'mg'], ['iron', 'Iron', 'mg'], ['vitaminC', 'Vitamin C', 'mg'], ['vitaminD', 'Vitamin D', 'mcg'],
];

function NutritionCard({ dish, halls: serving, bowl, titleId }: { dish: Dish; halls: Venue[]; bowl: BowlPlan | null; titleId: string }) {
  const halls = serving.map((v) => v.short);
  const n = dish.nutrition;
  const about = dish.source === 'estimate' ? '~' : '';
  return (
    <div class="facts">
      <header class="facts-head"><DishArt dish={dish} /><h2 id={titleId}>{dish.name}</h2></header>
      <p class="facts-meta">{[dish.serving && `Serving: ${dish.serving}`, halls.length > 0 && `At ${halls.join(', ')}`].filter(Boolean).join('. ')}</p>
      {dish.description && <p>{dish.description}</p>}
      {dish.warning && <p class="doubt"><Icon name="alert" /> {dish.warning}</p>}
      {dish.source === 'estimate' && (
        <p class="estimate-note"><strong>Rough AI estimate.</strong> Yale hasn't published numbers for this dish. These come from its ingredients and can be off by a third or more.</p>
      )}
      {n ? (
        <>
          <dl class="facts-main">
            <div class="facts-calories"><dt>Calories</dt><dd>{about}{n.calories}</dd></div>
            {MAIN_ROWS.filter(([key]) => n[key] !== null).map(([key, label, unit, sub]) => (
              <div key={key} class={sub ? 'sub' : ''}><dt>{label}</dt><dd>{about}{n[key]} {unit}</dd></div>
            ))}
          </dl>
          {MINOR_ROWS.some(([key]) => n[key] !== null) && (
            <p class="facts-minor">{MINOR_ROWS.filter(([key]) => n[key] !== null).map(([key, label, unit]) => `${label} ${n[key]} ${unit}`).join(', ')}</p>
          )}
        </>
      ) : (
        <p>Nutrition isn't published for this dish.</p>
      )}
      {bowl && bowl.steps.length > 0 && <BowlSteps dish={dish} plan={bowl} halls={serving} />}
      <p>
        <strong>Allergens: </strong>
        {dish.allergens.length > 0 ? dish.allergens.join(', ') : dish.allergensKnown ? 'none listed by Yale' : 'not published, so ask the staff'}
      </p>
      {dish.tags.length > 0 && <p><strong>Labels: </strong>{dish.tags.join(', ')}</p>}
      {dish.ingredients && <p class="facts-ingredients"><strong>Ingredients: </strong>{dish.ingredients}</p>}
    </div>
  );
}

interface Opened {
  dish: string;
  from: HTMLElement;
  pinned: boolean;
}

interface NutritionContext {
  active: string | null;
  hover: (dish: string, from: HTMLElement) => void;
  leave: () => void;
  open: (dish: string, from: HTMLElement) => void;
}

const Context = createContext<NutritionContext>({ active: null, hover() {}, leave() {}, open() {} });

export function useNutrition(touch: boolean) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const current = useRef<Opened | null>(null);
  current.current = opened;

  const returnTo = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    clearTimeout(timer.current);
    if (current.current?.pinned) returnTo.current = current.current.from;
    setOpened(null);
  }, []);

  // Wait until the card is gone: an open dialog blocks focus on the page behind it.
  useEffect(() => {
    if (opened || !returnTo.current) return;
    returnTo.current.focus({ preventScroll: true });
    returnTo.current = null;
  }, [opened]);

  const context = useMemo<NutritionContext>(() => ({
    active: opened?.dish ?? null,
    hover(dish, from) {
      if (touch || current.current?.pinned) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setOpened({ dish, from, pinned: false }), current.current ? 60 : 140);
    },
    leave() {
      if (touch || current.current?.pinned) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setOpened(null), 160);
    },
    open(dish, from) {
      clearTimeout(timer.current);
      // On phones the sheet gets its own history entry, so Back closes it.
      if (touch) history.pushState({ sheet: true }, '', location.href);
      setOpened({ dish, from, pinned: true });
    },
  }), [opened?.dish, touch]);

  return { opened, context, close, keep: () => clearTimeout(timer.current) };
}

export const NutritionProvider = Context.Provider;

/** Props that make any button show a dish's nutrition. */
export function useDishButton(dish: Dish) {
  const { active, hover, leave, open } = useContext(Context);
  return {
    type: 'button' as const,
    'aria-label': spoken(dish),
    'aria-describedby': active === dish.id ? 'nutrition' : undefined,
    onPointerEnter: (e: PointerEvent) => e.pointerType === 'mouse' && hover(dish.id, e.currentTarget as HTMLElement),
    onPointerLeave: leave,
    onFocus: (e: FocusEvent) => {
      const button = e.currentTarget as HTMLElement;
      if (button.matches(':focus-visible')) hover(dish.id, button);
    },
    onBlur: leave,
    onClick: (e: MouseEvent) => open(dish.id, e.currentTarget as HTMLElement),
  };
}

interface CardProps {
  opened: Opened;
  dish: Dish;
  venues: Venue[];
  serving: string[];
  bowl: BowlPlan | null;
  onClose: () => void;
}

export function NutritionSheet({ dish, venues, serving, bowl, onClose }: CardProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    document.documentElement.classList.add('sheet-open');
    return () => document.documentElement.classList.remove('sheet-open');
  }, []);
  const back = () => history.back();
  return (
    <dialog ref={dialog} class="sheet" aria-labelledby="sheet-title"
      onCancel={(e) => { e.preventDefault(); back(); }} onClose={onClose}
      onClick={(e) => e.target === dialog.current && back()}>
      <div class="sheet-body">
        <button type="button" class="round sheet-close" aria-label="Close" onClick={back}><Icon name="close" /></button>
        <NutritionCard dish={dish} halls={venues.filter((v) => serving.includes(v.id))} bowl={bowl} titleId="sheet-title" />
      </div>
    </dialog>
  );
}

const GAP = 10;

export function NutritionPanel({ opened, dish, venues, serving, bowl, onClose, onEnter, onLeave }: CardProps & { onEnter: () => void; onLeave: () => void }) {
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const place = () => {
      const card = panel.current;
      if (!card) return;
      const row = opened.from.getBoundingClientRect();
      if (row.bottom < 0 || row.top > innerHeight) return onClose();
      const { offsetWidth: width, offsetHeight: height } = card;
      const right = row.right + GAP;
      const left = right + width <= innerWidth - 8 ? right : row.left - GAP - width;
      card.style.left = `${Math.max(8, left)}px`;
      card.style.top = `${Math.max(8, Math.min(row.top - 12, innerHeight - height - 8))}px`;
    };
    place();
    addEventListener('scroll', place, { passive: true });
    addEventListener('resize', place);
    return () => {
      removeEventListener('scroll', place);
      removeEventListener('resize', place);
    };
  }, [opened.from, opened.dish, opened.pinned]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (opened.pinned && !panel.current?.contains(target) && !opened.from.contains(target)) onClose();
    };
    addEventListener('keydown', key);
    addEventListener('pointerdown', outside);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('pointerdown', outside);
    };
  }, [opened, onClose]);

  return (
    <div ref={panel} id="nutrition" class="panel" role={opened.pinned ? 'dialog' : 'tooltip'} aria-labelledby="panel-title"
      onPointerEnter={onEnter} onPointerLeave={onLeave}>
      {opened.pinned && <button type="button" class="round sheet-close" aria-label="Close" onClick={onClose}><Icon name="close" /></button>}
      <NutritionCard dish={dish} halls={venues.filter((v) => serving.includes(v.id))} bowl={bowl} titleId="panel-title" />
    </div>
  );
}
