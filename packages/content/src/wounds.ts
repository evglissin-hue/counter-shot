// What a blow does to the body of a man it kills (phase 5, the owner: "the
// game has to include gore"). A round shot takes off what it goes through and
// leaves the rest of him where he stood; a chain cuts every man at the height
// it passes; a shell close by takes him apart. It is physics like the rest of
// the fall: the joints of the falling body are broken, and what came off rolls
// where it rolls. How much of it the page shows is the player's setting.

export const WOUND = {
  ball: {
    /** A ball this fast (m/s) and this heavy (kg) or more takes off what it strikes. */
    speed: 20,
    mass: 30,
    /** What it takes with it goes at this share of its speed, and no faster than `most` (m/s). */
    carry: 0.27,
    most: 18,
    /** The rest of him gets this share, no more than `push`, and a lift (m/s). */
    shove: 0.045,
    push: 4,
    lift: 1.6,
    /** Struck in the middle, his upper half gets this share, no more than `half` (m/s). */
    middle: 0.12,
    half: 12,
    /** Is the other leg within this much (m) of the one it struck, it goes too. */
    both: 0.3,
    /** A ball of this radius (m) or more leaves nothing joined to anything. */
    great: 0.4,
  },
  /** A chain cuts what joins the body within this much (m) above and below the height it passes at. */
  chain: { near: 0.14, over: 1, under: 0.3 },
  /** A burst takes joints from those nearer than this share of its reach: one at the edge of that, up to `most` beside it. What it takes flies apart at up to `spread` m/s. */
  burst: { within: 0.5, most: 5, spread: 4 },
} as const;
