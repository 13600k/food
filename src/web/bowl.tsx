import type { BowlPlan } from '../shared/bowl.ts';
import type { Dish, Venue } from '../shared/types.ts';

/** Where each part of a build-it-yourself bowl is, station by station. */
export function BowlSteps({ dish, plan, halls }: { dish: Dish; plan: BowlPlan; halls: Venue[] }) {
  if (plan.ingredients) return <p class="build fine">Made from: {plan.ingredients}</p>;
  const only = (ids: string[]) => (ids.length < halls.length ? ` (${halls.filter((v) => ids.includes(v.id)).map((v) => v.short).join(', ')} only)` : '');
  return (
    <div class="build">
      <p class="build-title">Build it yourself</p>
      <dl>
        {plan.steps.map(({ station, parts }) => (
          <div key={station}><dt>{station}</dt><dd>{parts.map((p) => p.name + only(p.venues)).join(', ')}</dd></div>
        ))}
      </dl>
      {plan.missing.length > 0 && <p>In the recipe but not on this menu: {plan.missing.join(', ')}.</p>}
      <p class="fine">Most-used first at each station. Numbers are for Yale's {dish.serving ? `${dish.serving} ` : ''}bowl.</p>
    </div>
  );
}
