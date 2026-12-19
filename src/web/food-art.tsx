import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { ART_IDS, type ArtId } from '../shared/food-art.ts';
import type { Dish } from '../shared/types.ts';
import { DRAWINGS } from './food-drawings.ts';

const symbols = ART_IDS.map((id) => `<symbol id="food-${id}" viewBox="0 0 48 48">${DRAWINGS[id]}</symbol>`).join('');

/** A pale edge around the whole shape, like paper cut with a margin. It keeps pink food visible on the pink header. */
const cutEdge = `<filter id="cut-edge" filterUnits="userSpaceOnUse" x="-8" y="-8" width="64" height="64">
  <feGaussianBlur in="SourceAlpha" stdDeviation=".8"/><feComponentTransfer><feFuncA type="linear" slope="9" intercept="-.5"/></feComponentTransfer>
  <feComposite in2="SourceAlpha" operator="over" result="shape"/><feFlood class="cut"/><feComposite in2="shape" operator="in"/>
  <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;

/** Every drawing once, hidden, so each use is a short reference. */
export const FoodSprite = () => <svg class="sprite" aria-hidden="true" dangerouslySetInnerHTML={{ __html: cutEdge + symbols }} />;

/** Drawings show the kind of dish and repeat what its name says, so screen readers skip them. */
export const FoodArt = ({ id, cutOut = false }: { id: ArtId; cutOut?: boolean }) => (
  <svg class="food" viewBox="0 0 48 48" aria-hidden="true" data-food={id}><use href={`#food-${id}`} filter={cutOut ? 'url(#cut-edge)' : undefined} /></svg>
);

export const DishArtMap = createContext<Record<string, ArtId>>({});

export function DishArt({ dish }: { dish: Dish }) {
  return <FoodArt id={useContext(DishArtMap)[dish.id] ?? 'plate'} />;
}
