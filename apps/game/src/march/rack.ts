// The numbers of the guns. A castle has ten places and most battles arm a few of them, so a place that has no gun here and
// can never be given one hands its number on: 3 takes the gun in the third place, or the next one after it. The first four
// places are the same four guns in every battle and keep their own numbers; one farther along is shown under the lowest
// that reaches it (a duel's trebuchet, in the ninth place, is 4; the gun on the hill, in the tenth, is 9 where every other
// place but the engine's may have a gun, and 10, on the key 0, where that one may too).

/** The first places, whose guns are known by their numbers. */
const KNOWN = 4;

/** The place a number (1 to 10) takes you to: `open` says which hold a gun, or can be given one. -1: none. */
export function placeOf(n: number, open: readonly boolean[]): number {
  const at = n - 1;
  if (at < 0) return -1;
  for (let i = at; i < open.length; i++) if (open[i]) return i;
  return -1;
}

/** The number a place's gun is shown under. */
export function numberOf(place: number, open: readonly boolean[]): number {
  let n = place;
  while (n >= KNOWN && !open[n - 1]) n--;
  // (With nothing before it either, it is the only gun there is.)
  if (n === KNOWN - 1 && place >= KNOWN && !open.slice(0, KNOWN).some(Boolean)) n = 0;
  return n + 1;
}
