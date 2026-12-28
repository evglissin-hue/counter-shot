// The numbers of the guns: 1 is the first on your rail, and so on along it. A castle has eleven places and a battle arms five
// of them at the most (GUNS_MOST), so a place where no gun is, nor can come, has no number: the guns you have are 1 to 5
// wherever they stand, side by side on the keyboard. `open` says which places count: those that hold a gun, those that can be
// given one, and the hill's wherever there is a hill to take, so that no number moves while you fight for it.

/** The place a number (1 to 10) takes you to. -1: none. */
export function placeOf(n: number, open: readonly boolean[]): number {
  let k = 0;
  for (let i = 0; i < open.length; i++) if (open[i] && ++k === n) return i;
  return -1;
}

/** The number a place's gun is shown under. */
export function numberOf(place: number, open: readonly boolean[]): number {
  let n = 1;
  for (let i = 0; i < place && i < open.length; i++) if (open[i]) n++;
  return n;
}
