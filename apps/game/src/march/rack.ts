// The numbers of the guns. A castle has nine places and most battles arm a few of them, so an empty place that nothing can
// be bought for hands its number on: 3 takes the gun in the third place, or the next one after it. The first four places
// are the same four guns in every battle and keep their own numbers; one farther along is shown under the lowest that
// reaches it (a duel's trebuchet, in the ninth place, is 4).

/** The first places, whose guns are known by their numbers. */
const KNOWN = 4;

/** The place a number (1 to 9) takes you to: `armed` says which hold a gun; with `buy`, an empty place is one to buy a gun for. -1: none. */
export function placeOf(n: number, armed: readonly boolean[], buy: boolean): number {
  const at = n - 1;
  if (at < 0) return -1;
  if (buy) return at < armed.length ? at : -1;
  for (let i = at; i < armed.length; i++) if (armed[i]) return i;
  return -1;
}

/** The number a place's gun is shown under. */
export function numberOf(place: number, armed: readonly boolean[], buy: boolean): number {
  let n = place;
  if (!buy) while (n >= KNOWN && !armed[n - 1]) n--;
  // (With nothing before it either, it is the only gun there is.)
  if (!buy && n === KNOWN - 1 && place >= KNOWN && !armed.slice(0, KNOWN).some(Boolean)) n = 0;
  return n + 1;
}
