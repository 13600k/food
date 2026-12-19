import { bowlSteps } from '../shared/bowl.ts';
import { venueStatus } from '../shared/time.ts';
import type { DayMenu, Dish, GroupId, MealId, PicksResponse, Plate, Venue } from '../shared/types.ts';
import { BowlSteps } from './bowl.tsx';
import { Crest } from './crest.tsx';
import { DishArt } from './food-art.tsx';
import { Icon } from './icons.tsx';
import { amount, useDishButton } from './nutrition.tsx';
import { fillLines, inColumnOrder, ownStudentLines } from './view.ts';

function PlateDish({ dish, menu, meal, halls }: { dish: Dish; menu: DayMenu; meal: MealId; halls: Venue[] }) {
  const bowl = bowlSteps(dish.id, menu, meal, halls.map((v) => v.id));
  return (
    <li>
      <button {...useDishButton(dish)} class="plate-dish">
        <span>{dish.name}</span>
        <span class="num">{amount(dish, 'calories')}</span>
      </button>
      {bowl && <BowlSteps dish={dish} plan={bowl} halls={halls} />}
    </li>
  );
}

const orList = new Intl.ListFormat('en', { type: 'disjunction' });

function PlateView({ plate, menu, meal, now, filledIn }: { plate: Plate; menu: DayMenu; meal: MealId; now: Date; filledIn: boolean }) {
  const halls = menu.venues.filter((v) => plate.venues.includes(v.id));
  const group = halls[0]?.group ?? 'more';
  const states = new Set(halls.map((v) => venueStatus(v, meal, menu.date, now).text));
  const about = plate.estimated ? '~' : '';
  const t = plate.totals;
  const dishes = plate.dishes.map((id) => menu.dishes[id]).filter((d) => d !== undefined);
  return (
    <li class="plate" data-line={group}>
      <div class="plate-picture" aria-hidden="true">
        <div class="plate-food">{dishes.map((d) => <DishArt key={d.id} dish={d} />)}</div>
        <div class="plate-crests">{halls.map((v) => <Crest key={v.id} venue={v.id} />)}</div>
      </div>
      <h3>{orList.format(halls.map((v) => v.short))}</h3>
      <p class="plate-hours">{states.size === 1 ? [...states][0] : 'Hours vary by hall'}</p>
      {ownStudentLines(halls, meal, menu.date, now).map((line) => (
        <p key={line.text} class="plate-hours">{line.text}{line.halls && `: ${line.halls.join(', ')}`}</p>
      ))}
      <p>{plate.reason}</p>
      <ul>{dishes.map((d) => <PlateDish key={d.id} {...{ menu, meal, halls }} dish={d} />)}</ul>
      <p class="plate-total">
        <strong>{about}{Math.round(t.calories)} cal</strong> <span>{about}{Math.round(t.protein)}g protein</span> <span>{about}{Math.round(t.fiber)}g fiber</span>
      </p>
      {filledIn && <p class="fine">Picked by the numbers, not the AI.</p>}
      {plate.estimated && <p class="fine">Includes a rough AI estimate.</p>}
    </li>
  );
}

interface Props {
  reply: PicksResponse | null;
  failed: boolean;
  menu: DayMenu;
  meal: MealId;
  mealName: string;
  label: string;
  now: Date;
  /** Groups in the order their columns are shown. */
  columns: GroupId[];
  onClose: () => void;
  onRetry: () => void;
}

export function Picks({ reply, failed, menu, meal, mealName, label, now, columns, onClose, onRetry }: Props) {
  const plates = (list: Plate[], chosen = list) => (
    <ul class="plates">{inColumnOrder(list, menu.venues, columns).map((p) => <PlateView key={p.dishes.join()} plate={p} menu={menu} meal={meal} now={now} filledIn={!chosen.includes(p)} />)}</ul>
  );
  const none = reply && reply.quick.length === 0 && reply.ai.length === 0;
  return (
    <section class="picks" aria-labelledby="picks-title">
      <header>
        <h2 id="picks-title">{label} for {mealName.toLowerCase()}</h2>
        <button type="button" class="round" aria-label="Close picks" onClick={onClose}><Icon name="close" /></button>
      </header>
      {reply && reply.applied.length > 0 && <p class="applied">Limits applied: {reply.applied.join(', ')}</p>}
      <p class="picks-status" role="status">
        {failed ? "Picks couldn't load."
          : !reply ? 'Looking through the menus…'
          : none ? 'Nothing on this menu fits. Try fewer limits or another meal.'
          : reply.status === 'pending' ? 'The AI is choosing, which usually takes under 30 seconds. Here are the best plates by the numbers.'
          : reply.status === 'unavailable' ? "The AI isn't answering right now, so these are the best plates by the numbers."
          : 'Chosen by AI from what these halls are serving. Totals are added up from the menu.'}
        {failed && <> <button type="button" class="link" onClick={onRetry}>Try again</button></>}
      </p>
      {reply?.status === 'pending' && <div class="progress" aria-hidden="true" />}
      {reply && reply.ai.length > 0 && plates(fillLines(reply.ai, reply.quick, menu.venues), reply.ai)}
      {reply && reply.quick.length > 0 && (reply.ai.length > 0 ? (
        <details class="by-numbers"><summary>Best by the numbers alone</summary>{plates(reply.quick)}</details>
      ) : plates(reply.quick))}
    </section>
  );
}
