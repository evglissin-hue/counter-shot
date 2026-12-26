// Who wears what: every man's build, hair, coat and kit, from his id and his
// trade, the same each time he is drawn (standing, falling or fallen). His
// side's colour is what tells friend from foe, so it hardly varies; all else
// does. Trades are told apart from across the valley: pikemen in coats and
// steel, musketeers under broad hats, storming men with bare arms, sappers in
// iron, masons and gunners in shirt sleeves and leather, boys in smocks, and
// whoever carries a company's colours in plume, plate and sash.
//
// Pure (no three.js), so Node can test it.

import { FEATURE, SLOT, SLOTS } from "./figureShapes";
import { CREW, HOUSEHOLD, MASON, MUSKETEER, PIKEMAN, POWDER_BOY, SAPPER, hash01 } from "./minionRig";

export type Rgb = readonly [number, number, number];

/** What a man's row says of how he looks. */
export interface Dress {
  /** The pieces he wears (a bit for each FEATURE). */
  mask: number;
  /** How stout he is: 0 a lean man, 1 a fat one. */
  girth: number;
  /** The colours of the slots (SLOT), linear rgb each. */
  colours: Float32Array;
}

export function newDress(): Dress {
  return { mask: 0, girth: 0, colours: new Float32Array(SLOTS * 3).fill(1) };
}

function lin(hex: number): Rgb {
  const f = (s: number) => {
    const c = s / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}

const SKINS = [0xb0805f, 0xc0906f, 0xbd8c68, 0xc99c7e, 0x94694c, 0x7c573f].map(lin);
const HAIRS = [0x2e2019, 0x3f2a1b, 0x5a3b22, 0x7a5430, 0x9a7440, 0x8a4a26, 0x1f1a18].map(lin);
const GREYS = [0x8f897e, 0xb4aea2, 0x6e6860].map(lin);
const BREECHES = [0x4c3b2e, 0x5f4c39, 0x3d3a38, 0x54503f, 0x6b5638, 0x3a4048, 0x5a3a30].map(lin);
const HOSE = [0xb9ac8e, 0xcdc2a6, 0x8a806c, 0xa39678, 0x74705f].map(lin);
const FELTS = [0x43352a, 0x2f2a27, 0x5a4a38, 0x6a5b48].map(lin);
const LEATHERS = [0x6e4a2c, 0x5b3f29, 0x7d5836, 0x4a3524].map(lin);
const LINENS = [0xded3b8, 0xd2c5a6, 0xc6b996].map(lin);
const BUFF = [0x9a7a4c, 0x86683f, 0x6b5136].map(lin);
const SMOCKS = [0xcbbf9f, 0xb8ab88, 0xa89c7e].map(lin);

/** A dyed coat is darker than a banner with the light through it: in full sun the banner's own colour would bleach. */
const COAT = 0.7;

const bit = (...names: Array<keyof typeof FEATURE>): number => names.reduce((m, n) => m | (1 << FEATURE[n]), 0);

/** Whether a pikeman carries his company's colours on his pike (about one of a wave's eight: their ids follow one another). */
export function leads(id: number, unit: number): boolean {
  return unit === PIKEMAN && id % 9 === 4;
}

/** A gun's two men: the gunner with the match, and his mate. */
export const GUNNER = 100, MATE = 101;

/** How a man looks: `trade` is his unit, or GUNNER or MATE at a gun; `side` his side's colour. */
export function dressMan(id: number, trade: number, side: Rgb, out: Dress): Dress {
  const h = (k: number) => hash01(id, 100 + k);
  const of = <T>(list: readonly T[], k: number): T => list[Math.floor(h(k) * list.length) % list.length];
  const c = out.colours, set = (slot: number, v: Rgb, k = 1) => {
    c[slot * 3] = v[0] * k;
    c[slot * 3 + 1] = v[1] * k;
    c[slot * 3 + 2] = v[2] * k;
  };
  // One dyer's red is not another's: a little lighter or darker, a little warmer or cooler.
  const tone = 0.86 + 0.26 * h(0), warm = (h(1) - 0.5) * 0.12;
  const cloth: Rgb = [side[0] * COAT * tone * (1 + warm), side[1] * COAT * tone, side[2] * COAT * tone * (1 - warm)];
  const boy = trade === POWDER_BOY, old = !boy && h(2) < 0.14, young = boy || h(2) > 0.8;
  const linen = of(LINENS, 3), shirt = linen;
  set(SLOT.own, [1, 1, 1]);
  set(SLOT.coat, cloth);
  set(SLOT.sleeve, cloth, h(4) < 0.3 ? 1.18 : 1);
  // (A short doublet shows less of his side's cloth, so his breeches are more often of it.)
  const short = h(21) > (trade === MUSKETEER ? 0.66 : 0.74), livery = (trade === PIKEMAN || trade === MUSKETEER || trade === CREW) && h(5) < (short || trade === CREW ? 0.6 : 0.12);
  set(SLOT.breeches, livery ? cloth : of(BREECHES, 6), livery ? 0.62 : 0.9 + 0.25 * h(7));
  set(SLOT.hose, of(HOSE, 8));
  set(SLOT.skin, of(SKINS, 9), 0.94 + 0.12 * h(10));
  set(SLOT.hair, old ? of(GREYS, 11) : of(HAIRS, 11));
  set(SLOT.felt, of(FELTS, 12));
  set(SLOT.team, side);
  set(SLOT.linen, linen);
  set(SLOT.leather, of(LEATHERS, 13));
  // Faces: most men have some beard, boys none.
  const chin = h(14);
  let m = boy || (young && chin < 0.7) ? 0 : chin < 0.36 || (old && chin < 0.7) ? bit("beard", "moustache") : chin < 0.74 ? bit("moustache") : 0;
  if (h(15) < (trade === MUSKETEER ? 0.55 : 0.24)) m |= bit("hair");
  const girth = h(16);
  out.girth = boy ? 0 : trade === SAPPER ? 0.2 + 0.4 * girth : girth ** 1.7 * (old ? 1.1 : 0.95);
  const head = h(17), neck = h(18), rolled = h(19) < 0.14;
  if (leads(id, trade)) {
    m |= bit("hat", "plume", "breast", "sash", "coat", "sleeved", "boots", "sword") | (neck < 0.5 ? bit("ruff") : bit("collar"));
    if (!(m & bit("beard", "moustache"))) m |= bit("moustache");
  } else if (trade === PIKEMAN) {
    m |= head < 0.66 ? bit("morion") : head < 0.8 ? bit("pot") : head < 0.91 ? bit("hat") : bit("bandage");
    if (head < 0.66 ? h(20) < 0.34 : head > 0.8 && head < 0.91) m |= bit("plume");
    m |= short ? bit("doublet") : bit("coat");
    m |= rolled ? bit("rolled") : bit("sleeved");
    if (!rolled) m |= neck < 0.5 ? bit("collar") : neck < 0.66 ? bit("ruff") : 0;
    if (h(22) < 0.6) m |= bit("strap");
    if (h(23) < 0.55) m |= bit("sword");
    if (h(24) < 0.24) m |= bit("roll");
    if (h(25) < 0.2) m |= bit("boots");
  } else if (trade === MUSKETEER) {
    m |= bit("hat", "flasks", "sleeved") | (short ? bit("doublet") : bit("coat")) | (neck < 0.75 ? bit("collar") : 0);
    if (h(20) < 0.6) m |= bit("plume");
    if (h(25) < 0.4) m |= bit("boots");
    if (h(23) < 0.35) m |= bit("sword");
    if (h(24) < 0.3) m |= bit("roll");
  } else if (trade === CREW) {
    // Storming men: a jerkin of their side's cloth over a shirt with its sleeves rolled up.
    set(SLOT.sleeve, shirt);
    m |= bit("rolled", "doublet", "strap") | (head < 0.42 ? bit("cap") : head < 0.7 ? bit("bandage") : bit("pot"));
    if (h(25) < 0.35) m |= bit("boots");
  } else if (trade === SAPPER) {
    m |= bit("pot", "breast", "coat", "sleeved", "boots");
  } else if (boy) {
    set(SLOT.coat, of(SMOCKS, 21));
    set(SLOT.sleeve, of(SMOCKS, 21));
    m |= bit("coat", "cap") | (rolled || h(19) < 0.6 ? bit("rolled") : bit("sleeved"));
  } else if (trade === MASON) {
    set(SLOT.sleeve, shirt);
    m |= bit("apron", "rolled", "doublet") | (head < 0.8 ? bit("cap") : bit("bandage"));
  } else if (trade === GUNNER) {
    // The gunner: his side's coat, a hat, and his match.
    m |= bit("hat", "sleeved", "strap") | (h(21) < 0.5 ? bit("coat") : bit("doublet")) | (neck < 0.6 ? bit("collar") : 0);
    if (h(20) < 0.55) m |= bit("plume");
    if (h(25) < 0.5) m |= bit("boots");
    if (!(m & bit("beard", "moustache")) && h(26) < 0.7) m |= bit("moustache");
  } else {
    // A gunner's mate, or one of the household about the castle: a buff waistcoat, shirt sleeves, leather.
    set(SLOT.coat, of(BUFF, 21));
    set(SLOT.sleeve, shirt);
    m |= bit("doublet") | (h(19) < 0.72 ? bit("rolled") : bit("sleeved")) | (head < 0.72 ? bit("cap") : head < 0.86 ? bit("bandage") : 0);
    if (trade !== HOUSEHOLD || h(22) < 0.6) m |= bit("apron");
    else m |= bit("sash");
  }
  out.mask = m;
  return out;
}
