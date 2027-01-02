// Rope and spring (phase 5, 5.5), as data: the two engines of the nation that
// has no powder. A springald throws a bolt as long as a man, which stays in
// whatever it strikes and nails to it whoever it went through on the way. A
// harpoon takes a rope along: once it has hold of something the crew wind, the
// rope comes tight, and then something has to give, the thing at the far end
// or the rope. The sim's bolts.ts and lines.ts do it; the rope is a spring, so
// what it pulls loose comes with what the spring had in it.
// Metres, kilograms, seconds, newtons, ticks. Starting numbers for tuning:
// everything here is data.

/** The bolt of a springald. */
export const BOLT = {
  /** Its length, and how far of that is in the thing it struck. */
  length: 2.1,
  bite: 0.55,
  /** So many men go along on one, each at so much of their own weight (kg) to what it carries. */
  men: 3,
  man: 70,
  /** It lifts a man off his feet by so much (m/s), and never throws him faster than that. */
  lift: 1.6,
  most: 19,
  /** Slower than this (m/s) it glances off, or lies where it falls. */
  sticks: 14,
  /** A piece of masonry it strikes is split out of its wall, and starts on its way at so much of the bolt's speed. */
  splits: 0.07,
  /** Bolts left standing in the field, in walls and in men (the oldest goes first). */
  keep: 36,
  /** In a giant's foot that is on the ground, or the shin over it: he is nailed there for so long (ticks). From how near the ground a bolt still goes through into it (m). */
  nails: 5 * 60,
  low: 1.1,
  /** Once he has pulled it out he minds his feet: nobody nails him again for so long (ticks). */
  wary: 20 * 60,
} as const;

/** The harpoon and its rope. */
export const LINE = {
  /** The dart: how long it is and how much of it goes in. */
  length: 2.4,
  bite: 0.8,
  /** The rope on the drum (m): a dart that flies further is brought up short. */
  rope: 138,
  /** How stiff the rope is (N a metre it is stretched). What is in it when something gives goes into that. */
  stiff: 42000,
  /**
   * How fast the drum turns with nothing on it (m/s), and the most its crew can wind against (N): the nearer that, the slower. A
   * strain that fetches a brick out of its wall takes them two seconds, what the rope just bears four.
   */
  winch: 2.6,
  crew: 420000,
  /** Nobody winds: they wait so long (ticks) for their captain, and then go at it by themselves, at so much of that speed and no harder than so much of that pull. */
  waits: 100,
  own: { speed: 0.6, pull: 0.6 },
  /** Not wound, it runs back round the drum so fast (m/s): the strain goes out of it. */
  ease: 0.5,
  /**
   * The rope: over `safe` (N) its strands part, one after the other: it lasts so many ticks at `snap`, and fewer the more of that it
   * has had. At `snap` it goes at once.
   */
  safe: 265000,
  snap: 380000,
  lasts: 70,
  /** Ticks a dart sits in the turf before they wind it in. */
  turf: 30,
  /** The empty rope comes in so fast (m/s), then the next dart is laid (the weapon's own reload). A rope that broke or was cut: so many times that. */
  back: 34,
  spliced: 1.7,
  /**
   * What it takes to fetch a piece out of its place (N): brick, a great rough stone, a log, a gate's leaf, a floor board; and for
   * every time harder than brick a stone is, as many times more, to this power.
   */
  hold: { brick: 170000, boulder: 250000, log: 120000, gate: 110000, floor: 150000, other: 140000 },
  hard: 0.42,
  /**
   * A piece that is loose already and lies still, in its hole or jammed somewhere, is held by what lies on it: so much of its hold. And what
   * they fetch comes out past whatever wedges it: for so many ticks nothing has hold of it but the rope.
   */
  loose: 0.6,
  slips: 26,
  /**
   * The strain works it loose, the sooner the harder they pull: at a strain as great as its hold that takes so many fifths of a second.
   * (Whoever holds on and never lets go has a brick out after three seconds, a boulder after five with a sixth of the rope gone; at the
   * Graniteborn's keep the rope parts first, unless he lets it breathe.)
   */
  wear: 12,
  /** So many pieces beside it come along, of each kind, from so near (m). */
  takes: { brick: 15, boulder: 3, log: 7, other: 4 },
  tear: 2.5,
  /** What a rope has fetched is fetched: for so long (ticks) the masons have nothing to put back there, and have to cut it new. */
  taken: 180 * 60,
  /** Of what was in the rope, the share that goes into them, and the fastest they start (m/s); how much of it is up. */
  share: 0.5,
  most: 9,
  up: 0.16,
  /**
   * What it has fetched out they bring in: so fast at first (m/s), and no harder than this (N). It keeps hold of it for so many ticks,
   * or until that is so near (m), and lets go of what lies fast for so many.
   */
  brings: 7,
  light: 60000,
  drags: 150,
  near: 9,
  stuck: 40,
  /** What holds a gun on its bed (N), and how much longer than any other way its crew need to have it up again (ticks): it is down on the field. */
  gun: 130000,
  remount: 45 * 60,
  /** What the rope does to a keep or a tower that has been cut: as if they swayed it, so many times the plain pull. */
  leans: 2,
  /** A man is brought in at so much (m/s). */
  man: 11,
  /**
   * A giant: they run with the rope, for he has to be off his feet before he has found his balance (the drum's speed and the most they
   * pull). From the side that takes them five seconds, from ahead it wants a foot, and twice as long. It tears out of him at more than
   * this (N), of a leg or of anything else, or after so long (ticks), and takes as much of him along as a blow of so much (N s).
   * Nailed by a foot he has nothing to catch himself with: pulled at this hard (N) for so long (ticks), over he goes.
   */
  giant: { winch: 4, crew: 330000, leg: 300000, holds: 95000, lasts: 20 * 60, tears: 14000, trips: 90000, trip: 50 },
  /**
   * A rope as low as this over the ground (m) is cut by men of the other side who stand so near it (m): so many ticks for one of them,
   * half for two. A burst as near as so much of its radius cuts it, and a ball or a chain that goes through it.
   */
  cut: { low: 2.1, near: 1.5, ticks: 150, burst: 0.6, ball: 0.45 },
} as const;

/** The ground a harpoon takes up, in its own frame (m): men go round it; and how high over it the dart lies. */
export const LINE_GROUND = { half: 1.9, front: 2.6, back: 3.2, up: 1.75 } as const;
