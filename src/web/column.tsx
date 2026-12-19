import { useState } from 'preact/hooks';
import { venueStatus } from '../shared/time.ts';
import type { Dish, GroupId, MealId, Venue } from '../shared/types.ts';
import { venueTag } from '../shared/venue-tag.ts';
import { Crest, hasCrest } from './crest.tsx';
import { DishArt } from './food-art.tsx';
import { Icon } from './icons.tsx';
import { amount, useDishButton } from './nutrition.tsx';
import type { Sort } from './url.ts';
import { hallNotes, hallSummary, ownStudentLines, type Arranged, type ArrangedBlock } from './view.ts';

export function DishRow({ dish, tag, sort, portion }: { dish: Dish; tag: string | null; sort: Sort; portion: string | null }) {
  const button = useDishButton(dish);
  const diet = dish.tags.includes('Vegan') ? 'Vegan' : dish.tags.includes('Vegetarian') ? 'Vegetarian' : null;
  const missing = dish.source === 'none';
  return (
    <li>
      <button {...button} class="dish">
        <DishArt dish={dish} />
        <span class="dish-name">{dish.name}</span>
        {(['calories', 'protein', 'fiber'] as const).map((key) => (
          <span key={key} class={`num ${sort === key ? 'sorted' : ''}`}>{amount(dish, key)}</span>
        ))}
        {(diet || tag || portion || missing || dish.warning) && (
          <span class="dish-notes">
            {dish.warning && <span class="doubt"><Icon name="alert" /> Check numbers</span>}
            {diet && <span class="diet">{diet}</span>}
            {tag && <span>{tag}</span>}
            {portion && <span>{portion} portion</span>}
            {missing && <span>Nutrition not published</span>}
          </span>
        )}
      </button>
    </li>
  );
}

interface BlockProps {
  block: ArrangedBlock;
  venues: Venue[];
  sort: Sort;
  showTags: boolean;
}

function BlockList({ block, venues, sort, showTags }: BlockProps) {
  const short = (ids: string[]) => venues.filter((v) => ids.includes(v.id)).map((v) => v.short);
  const open = venues.map((v) => v.short);
  return (
    <section class="block">
      <h3>{block.label}</h3>
      {block.kind === 'boxed' && <p class="block-hint">Boxed meals you order ahead in Yale's app and pick up instead of eating in.</p>}
      <ul>
        {block.items.map(({ dish, venues: serving, portionVaries }) => (
          <DishRow key={dish.id} dish={dish} sort={sort} portion={portionVaries ? dish.serving : null} tag={showTags ? venueTag(short(serving), open) : null} />
        ))}
      </ul>
    </section>
  );
}

const HEADS: [Exclude<Sort, 'menu'>, string, string][] = [
  ['calories', 'Cal', 'fewest calories'],
  ['protein', 'Protein', 'most protein'],
  ['fiber', 'Fiber', 'most fiber'],
];

function ColumnHeads({ sort, onSort }: { sort: Sort; onSort: (sort: Sort) => void }) {
  return (
    <div class="heads" role="group" aria-label="Sort dishes">
      {HEADS.map(([key, text, order]) => (
        <button key={key} type="button" aria-pressed={sort === key} aria-label={`Sort by ${order}`} title={`Sort by ${order}`}
          onClick={() => onSort(sort === key ? 'menu' : key)}>{text}</button>
      ))}
    </div>
  );
}

function Always({ blocks, searching, ...rest }: Omit<BlockProps, 'block'> & { blocks: ArrangedBlock[]; searching: boolean }) {
  const [open, setOpen] = useState(false);
  const show = open || searching;
  if (blocks.length === 0) return null;
  return (
    <details class="always" open={show} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span>Always available</span>
        <small>{summarize(blocks.map((b) => b.label.toLowerCase()))}</small>
      </summary>
      {show && blocks.map((block) => <BlockList key={block.label} block={block} {...rest} />)}
    </details>
  );
}

const summarize = (labels: string[]) => (labels.length > 4 ? `${labels.slice(0, 4).join(', ')} and more` : labels.join(', '));

export const listHalls = (names: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);

interface ColumnProps {
  group: GroupId;
  title: string;
  subtitle?: string;
  venues: Venue[];
  menu: Arranged;
  meal: MealId;
  mealName: string;
  date: string;
  now: Date;
  sort: Sort;
  searching: boolean;
  onSort: (sort: Sort) => void;
  onClearFilters: () => void;
}

export function Column({ group, title, subtitle, venues, menu, meal, mealName, date, now, sort, searching, onSort, onClearFilters }: ColumnProps) {
  const serving = venues.filter((v) => v.serves.includes(meal));
  const daily = menu.blocks.filter((b) => b.section === 'menu');
  const always = menu.blocks.filter((b) => b.section === 'always');
  const shared = { venues: serving, sort, showTags: serving.length > 1 };
  const hidden = menu.excluded + menu.unknown;
  const crests = venues.every((v) => hasCrest(v.id));
  const isOff = (v: Venue) => !v.serves.includes(meal) || venueStatus(v, meal, date, now).state === 'closed';
  return (
    <section class="column" data-line={group} aria-label={title}>
      <header>
        <h2 class={crests ? 'vh' : undefined}>{title}</h2>
        {crests && (
          <ul class="halls" aria-hidden="true">
            {venues.map((v) => <li key={v.id} data-off={isOff(v) || undefined}><Crest venue={v.id} />{v.short}</li>)}
          </ul>
        )}
        {subtitle && <p class="where">{subtitle}</p>}
        <ul class="hours">
          {hallSummary(venues, meal, date, now).map((line) => (
            <li key={line.text} data-state={line.state}>{line.text}{line.halls && `: ${line.halls.join(', ')}`}</li>
          ))}
          {ownStudentLines(venues, meal, date, now).map((line) => (
            <li key={line.text}>{line.text}{line.halls && `: ${line.halls.join(', ')}`}</li>
          ))}
          {hallNotes(venues).map((line) => (
            <li key={line.text}>{line.halls && `${line.halls.join(', ')}: `}{line.text} <a href={line.url}>Yale's notice</a></li>
          ))}
        </ul>
      </header>
      {serving.length === 0 ? (
        <p class="nothing">No {mealName.toLowerCase()} here on this day.</p>
      ) : (
        <>
          {menu.blocks.length > 0 && <ColumnHeads sort={sort} onSort={onSort} />}
          {daily.map((block) => <BlockList key={block.label} block={block} {...shared} />)}
          <Always blocks={always} searching={searching} {...shared} />
          {menu.blocks.length === 0 && <p class="nothing">{searching ? 'No dishes match your search here.' : 'No dishes fit your filters here.'}</p>}
          {hidden > 0 && (
            <p class="hidden-count">
              {hidden} {hidden === 1 ? 'dish' : 'dishes'} hidden by your filters
              {menu.unknown > 0 && `, ${menu.unknown} of them because allergens aren't published`}.{' '}
              <button type="button" class="link" onClick={onClearFilters}>Clear filters</button>
            </p>
          )}
        </>
      )}
    </section>
  );
}
