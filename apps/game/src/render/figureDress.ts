// Who wears what: every man's build, hair, coat and kit, from his id and his
// trade, the same each time he is drawn (standing, falling or fallen). His
// side's colour is what tells friend from foe, so it hardly varies; all else
// does. Trades are told apart from across the valley: pikemen in coats and
// steel, musketeers under broad hats, storming men with bare arms, sappers in
// iron, masons and gunners in shirt sleeves and leather, boys in smocks, and
// whoever carries a company's colours in plume, plate and sash.
//
// That is everybody where a match names no nations. Where it does, the
// Ashwright are gunners and gentlemen, tall and neat, in coats to the knee and
// hats with feathers, their crews black with powder; the Graniteborn are hill
// people, short and broad, with fur on their shoulders and bare arms under it,
// legs bound in wool, plaits, round iron caps and a shield on their backs. The
// nation of rope are riggers and poachers: lean and brown, hooded, capped or
// with a cloth tied over the hair, in a short jerkin and trousers cut close,
// bare to the elbow at least, with a hank of rope across the chest as thick as
// an arm. The three are told apart by their outlines alone; the cloth is their
// lord's on all. More than a quarter of each are women, of the last a third.
//
// Pure (no three.js), so Node can test it.

import type { NationName } from "@keepfall/content";
import { FEATURE, SLOT, SLOTS } from "./figureShapes";
import { CREW, HOUSEHOLD, MASON, MUSKETEER, PIKEMAN, POWDER_BOY, SAPPER, breadthOf, hash01, isWoman, leads } from "./minionRig";

export { leads };
export type Rgb = readonly [number, number, number];

/** What a man's row says of how he looks. */
export interface Dress {
  /** The pieces he wears: a bit for each FEATURE, the first 24 and the rest. */
  mask: number;
  more: number;
  /** How stout he is: 0 a lean man, 1 a fat one. */
  girth: number;
  /** How broad he is for his height (1: as a man is built), and whether it is a woman. */
  breadth: number;
  woman: boolean;
  /** The colours of the slots (SLOT), linear rgb each. */
  colours: Float32Array;
}

export function newDress(): Dress {
  return { mask: 0, more: 0, girth: 0, breadth: 1, woman: false, colours: new Float32Array(SLOTS * 3).fill(1) };
}

/** Put these on. */
function wear(d: Dress, ...names: Array<keyof typeof FEATURE>) {
  for (const n of names) {
    if (FEATURE[n] < 24) d.mask |= 1 << FEATURE[n];
    else d.more |= 1 << (FEATURE[n] - 24);
  }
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
/** The Ashwright's: pale breeches, white stockings, black hats, brushed boots. */
const PALE = [0xb5a27c, 0xc4b591, 0xa08c66].map(lin);
const WHITES = [0xd6ccb2, 0xcabf9f].map(lin);
const HATS = [0x26211e, 0x302822, 0x3b3029].map(lin);
const BOOTS = [0x4a2f1e, 0x3a261a, 0x5a3b26].map(lin);
/** The hill people's: furs (wolf, bear, badger, fox), wool as the sheep wore it, hides, weathered skin, more red hair. */
const FURS = [0x7d746a, 0x4b3727, 0x5c5650, 0x8a5a34, 0x8f8068, 0x3a2d24].map(lin);
const WOOLS = [0x6d5a44, 0x857257, 0x594a3a, 0x9a8a6c].map(lin);
const HIDES = [0x4d3c2a, 0x5c4a34, 0x42382e].map(lin);
const WEATHERED = [0xb27a58, 0xbf8762, 0xa86f50, 0xc6916d, 0x8f6246].map(lin);
const HILL_HAIRS = [0x8a4a26, 0xa35a2a, 0x5a3b22, 0x9a7440, 0x2e2019, 0x7a4326].map(lin);
/** The riggers': trousers of tarred canvas and old sails, wraps of sailcloth, wool dyed with whatever grew there; brown by the weather, their hair bleached by it. */
const TARRED = [0x463c30, 0x3a3e42, 0x5a5040, 0x6b6049, 0x32363a, 0x51443a].map(lin);
const SAILCLOTH = [0xb9ab8a, 0xa69878, 0xc6ba9a, 0x8f8468].map(lin);
const KNITTED = [0x44565c, 0x6e4d30, 0x77683c, 0x35404c, 0x8c5c38, 0x5c554a, 0x7f7a6a].map(lin);
const TANNED = [0xa66f4c, 0xb27b56, 0x955f43, 0x895a3e, 0xba8660, 0x6e4932].map(lin);
const SALT_HAIRS = [0x8c6a42, 0x6a4a2e, 0x3a2a1e, 0xa98451, 0x2a211b, 0x7c4c2b].map(lin);
/** What a gun leaves on whoever serves it. */
const POWDER = lin(0x2a2622);

/** A dyed coat is darker than a banner with the light through it: in full sun the banner's own colour would bleach. */
const COAT = 0.7;

const bit = (...names: Array<keyof typeof FEATURE>): number => names.reduce((m, n) => m | (1 << FEATURE[n]), 0);

/** A gun's two men: the gunner with the match, and his mate. */
export const GUNNER = 100, MATE = 101;

/** How a man looks: `trade` is his unit, or GUNNER or MATE at a gun; `side` his side's colour; `people` his nation, if the match names any. */
export function dressMan(id: number, trade: number, side: Rgb, out: Dress, people: NationName | null = null): Dress {
  out.mask = out.more = 0;
  out.breadth = breadthOf(id, trade, people);
  out.woman = isWoman(id, trade, people);
  if (people) return DRESSERS[people](id, trade, side, out);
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
  if (!(m & bit("boots"))) wear(out, "garter");
  return out;
}

/** The means of dressing somebody of a nation: his own dice, a choice from a list, and a slot's colour. */
function wardrobe(id: number, out: Dress) {
  const h = (k: number) => hash01(id, 100 + k);
  return {
    h,
    of: <T>(list: readonly T[], k: number): T => list[Math.floor(h(k) * list.length) % list.length],
    set: (slot: number, v: Rgb, k = 1) => {
      for (let i = 0; i < 3; i++) out.colours[slot * 3 + i] = v[i] * k;
    },
  };
}
const between = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** One of the Ashwright: a coat to the knee over pale breeches, a hat with a feather, white at the neck and the wrists. All coats come from one tailor. */
function dressAshwright(id: number, trade: number, side: Rgb, out: Dress): Dress {
  const { h, of, set } = wardrobe(id, out), woman = out.woman, boy = trade === POWDER_BOY, gun = trade === GUNNER || trade === MATE;
  const tone = COAT * (0.94 + 0.12 * h(0)), cloth: Rgb = [side[0] * tone, side[1] * tone, side[2] * tone], old = !boy && h(2) < 0.16, white = of(LINENS, 3);
  const skin = of(SKINS, 9);
  set(SLOT.own, [1, 1, 1]);
  set(SLOT.coat, cloth);
  set(SLOT.sleeve, cloth);
  set(SLOT.breeches, of(PALE, 6), 0.9 + 0.2 * h(7));
  set(SLOT.hose, of(WHITES, 8));
  // (Whoever serves a gun is black with it, more or less.)
  set(SLOT.skin, gun ? between(skin, POWDER, 0.3 + 0.3 * h(27)) : skin, 0.96 + 0.1 * h(10));
  set(SLOT.hair, old ? of(GREYS, 11) : of(HAIRS, 11));
  set(SLOT.felt, of(HATS, 12));
  set(SLOT.team, side);
  set(SLOT.linen, white, 1.06);
  set(SLOT.leather, of(BOOTS, 13));
  out.girth = boy || woman ? 0.12 * h(16) : h(16) ** 2 * (old ? 1.2 : 0.8);
  // Moustaches, and few beards.
  const chin = h(14), neck = h(18), boots = h(25);
  if (!boy && !woman && chin < 0.72) wear(out, "moustache");
  if (!boy && !woman && (chin < 0.12 || (old && chin < 0.4))) wear(out, "beard");
  if (woman) wear(out, h(15) < 0.6 ? "tail" : "hair");
  else if (h(15) < 0.42) wear(out, "hair");
  if (trade === PIKEMAN || trade === MUSKETEER || trade === CREW || trade === SAPPER) {
    const leader = leads(id, trade);
    wear(out, "hat", "sleeved", trade === CREW ? "doublet" : "long");
    if (leader || h(20) < 0.82) wear(out, "plume");
    if (leader) wear(out, "breast", "sash", "ruff", "boots", "sword");
    else {
      wear(out, neck < 0.78 ? "collar" : "ruff");
      wear(out, boots < 0.46 ? "boots" : "garter");
      if (trade === MUSKETEER) wear(out, "flasks");
      else if (h(23) < 0.72) wear(out, "sword");
      if (trade === SAPPER) wear(out, "breast");
    }
  } else if (boy) {
    set(SLOT.coat, of(SMOCKS, 21));
    set(SLOT.sleeve, of(SMOCKS, 21));
    wear(out, "coat", "cap", "garter", h(19) < 0.6 ? "rolled" : "sleeved");
  } else {
    // At a gun, or at the walls: his side's waistcoat, shirt sleeves, an apron. The gunner keeps his hat on.
    set(SLOT.sleeve, white, 0.96);
    wear(out, "doublet", "apron", h(19) < 0.6 ? "rolled" : "sleeved", boots < 0.35 ? "boots" : "garter");
    if (neck < 0.6) wear(out, "collar");
    if (trade === GUNNER) wear(out, "hat", "plume");
    else if (woman) wear(out, "coif");
    else wear(out, h(17) < 0.6 ? "cap" : "bandage");
  }
  return out;
}

/** One of the Graniteborn: a closed tunic of their lord's cloth (dyed at home, so no two alike), arms bare, fur over the shoulders, legs bound, a shield on the back. */
function dressGraniteborn(id: number, trade: number, side: Rgb, out: Dress): Dress {
  const { h, of, set } = wardrobe(id, out), woman = out.woman, boy = trade === POWDER_BOY, gun = trade === GUNNER || trade === MATE, fighter = !boy && !gun && trade !== MASON && trade !== HOUSEHOLD;
  const tone = COAT * (1.02 + 0.3 * h(0)), warm = (h(1) - 0.5) * 0.18, cloth: Rgb = [side[0] * tone * (1 + warm), side[1] * tone, side[2] * tone * (1 - warm)], old = !boy && h(2) < 0.2;
  const skin = of(WEATHERED, 9), flesh = 0.94 + 0.14 * h(10);
  set(SLOT.own, [1, 1, 1]);
  set(SLOT.coat, cloth);
  set(SLOT.sleeve, skin, flesh);
  // (Fur takes the shoulders from his lord's colour, so nearly half of them have breeches of it too: they must be told from afar, in the shade.)
  if (h(5) < 0.45) set(SLOT.breeches, cloth, 0.62);
  else set(SLOT.breeches, of(HIDES, 6), 0.9 + 0.3 * h(7));
  set(SLOT.hose, of(WOOLS, 8));
  set(SLOT.skin, gun ? between(skin, POWDER, 0.18 * h(27)) : skin, flesh);
  set(SLOT.hair, old ? of(GREYS, 11) : of(HILL_HAIRS, 11));
  set(SLOT.felt, of(FURS, 12));
  set(SLOT.team, side);
  set(SLOT.linen, of(WOOLS, 3), 1.5);
  set(SLOT.leather, of(LEATHERS, 13));
  out.girth = boy ? 0 : (woman ? 0.45 : 0.75) * h(16) ** 1.4;
  wear(out, "tunic", "bare", "bound");
  // Hair as it grows, on almost everybody; plaits on the women and on some who are proud of theirs.
  if (woman || (!boy && h(15) < 0.16)) wear(out, "plaits");
  if (woman || h(15) < 0.86) wear(out, "hair");
  if (!woman && !boy) {
    wear(out, "moustache");
    if (h(14) < 0.9) wear(out, "beard");
  }
  let iron = h(17) < 0.52;
  if (boy) iron = false;
  else if (fighter) {
    wear(out, "fur");
    if (leads(id, trade)) {
      iron = true;
      wear(out, "plume", "sash", "sword");
    } else wear(out, "shield", "strap");
  } else {
    // At a gun, at the walls, about the castle: a hide before him, and fur only on whoever has the word.
    if (trade !== HOUSEHOLD) wear(out, "apron");
    if (trade === GUNNER || (trade === HOUSEHOLD && h(22) < 0.6)) wear(out, "fur");
    iron = h(17) < (trade === GUNNER ? 0.7 : 0.25);
  }
  // (Where there is no hair to show, there is iron; a boy has a cap.)
  if (iron || !(out.mask & bit("hair"))) wear(out, boy ? "cap" : "iron");
  return out;
}

/**
 * One of the nation of rope. They have one trade among them, so what a man does changes little: a short jerkin of his lord's
 * cloth, laced, trousers cut close, his forearms bare; something soft on his head, or a cloth tied round it; and rope. Whoever
 * stands at a machine or a wall all day has hung most of his on a nail, and keeps an apron and a coil on his back.
 */
function dressRope(id: number, trade: number, side: Rgb, out: Dress): Dress {
  const { h, of, set } = wardrobe(id, out), woman = out.woman, boy = trade === POWDER_BOY, gun = trade === GUNNER || trade === MATE, works = trade === MASON || trade === HOUSEHOLD;
  const tone = COAT * (0.92 + 0.3 * h(0)), warm = (h(1) - 0.5) * 0.14, cloth: Rgb = [side[0] * tone * (1 + warm), side[1] * tone, side[2] * tone * (1 - warm)], old = !boy && h(2) < 0.15;
  const skin = of(TANNED, 9), flesh = 0.94 + 0.14 * h(10), leader = leads(id, trade), head = h(17), sleeves = h(19);
  set(SLOT.own, [1, 1, 1]);
  set(SLOT.coat, cloth);
  // (A rope covers a good part of his jerkin, so a good third of them have trousers of the same cloth: they must be told from afar.)
  if (h(5) < 0.38) set(SLOT.breeches, cloth, 0.52);
  else set(SLOT.breeches, of(TARRED, 6), 0.9 + 0.35 * h(7));
  set(SLOT.hose, of(SAILCLOTH, 8), 0.56 + 0.24 * h(13));
  set(SLOT.skin, skin, flesh);
  set(SLOT.hair, old ? of(GREYS, 11) : of(SALT_HAIRS, 11));
  set(SLOT.team, side);
  set(SLOT.linen, of(SAILCLOTH, 3), 1.12);
  set(SLOT.leather, of(LEATHERS, 13));
  out.girth = boy ? 0 : (woman ? 0.14 : 0.3) * h(16) ** 2;
  // Sleeves rolled above the elbow, or none at all.
  if (sleeves < 0.52) {
    set(SLOT.sleeve, skin, flesh);
    wear(out, "bare");
  } else {
    set(SLOT.sleeve, of(SAILCLOTH, 3), 1.12);
    wear(out, "rolled");
  }
  wear(out, "jerkin", "slim", h(25) < 0.16 ? "boots" : "bound");
  // His head: a hood (in his lord's cloth, or near enough; or the grey and brown of whoever does not want to be seen), a knitted cap, a cloth. Under the last two, hair.
  const long = woman || h(15) < 0.4;
  if (head < 0.36 && !gun) {
    if (leader || h(12) < 0.55) set(SLOT.felt, cloth, 0.74);
    else set(SLOT.felt, of(KNITTED, 12), 0.92);
    wear(out, "hood");
  } else {
    const inCloth = h(12) < 0.45;
    if (head < (gun ? 0.5 : 0.68)) {
      if (inCloth) set(SLOT.felt, side, 0.78);
      else set(SLOT.felt, of(KNITTED, 12));
      wear(out, "knit");
    } else {
      if (inCloth) set(SLOT.felt, side, 0.9);
      else set(SLOT.felt, of(h(20) < 0.5 ? SAILCLOTH : KNITTED, 12));
      wear(out, "kerchief");
    }
    if (long) wear(out, woman && h(21) < 0.6 ? "tail" : "hair");
    if (h(18) < 0.72) wear(out, "scarf");
  }
  // More of them shave than the hill people, and fewer than the gentlemen.
  const chin = h(14);
  if (!woman && !boy) {
    if (chin < 0.3 || (old && chin < 0.7)) wear(out, "beard");
    if (chin < 0.46) wear(out, "moustache");
  }
  // And what they are known by.
  if (works || gun) wear(out, "apron", h(22) < 0.5 ? "hank" : "gear");
  else if (!boy) {
    wear(out, "coil");
    if (leader) wear(out, "gear");
    else {
      if (trade === CREW || h(22) < 0.42) wear(out, "hank");
      if (h(23) < 0.66) wear(out, "gear");
    }
  }
  return out;
}

/** Who dresses whom. */
const DRESSERS: Record<NationName, (id: number, trade: number, side: Rgb, out: Dress) => Dress> = { ashwright: dressAshwright, graniteborn: dressGraniteborn, rope: dressRope };

/** What there is in each people's chests (`anybody`: where a match names no nations): none of them ever has on anything else, but for what he works with (ALSO). */
type Piece = keyof typeof FEATURE;
export const WARDROBE: Record<NationName | "anybody", readonly Piece[]> = {
  anybody: ["morion", "pot", "hat", "cap", "bandage", "plume", "hair", "beard", "moustache", "ruff", "collar", "coat", "doublet", "sleeved", "rolled", "apron", "breast", "sash", "strap", "flasks", "boots", "garter", "sword", "roll"],
  ashwright: ["hat", "cap", "coif", "bandage", "plume", "hair", "tail", "beard", "moustache", "ruff", "collar", "coat", "long", "doublet", "sleeved", "rolled", "apron", "breast", "sash", "flasks", "boots", "garter", "sword"],
  graniteborn: ["iron", "cap", "plume", "hair", "plaits", "beard", "moustache", "tunic", "fur", "bare", "bound", "apron", "sash", "strap", "sword", "shield"],
  rope: ["hood", "knit", "kerchief", "hair", "tail", "beard", "moustache", "scarf", "jerkin", "bare", "rolled", "slim", "boots", "bound", "apron", "coil", "hank", "gear"],
};
const ALSO: readonly Piece[] = ["chisel"];

/** The pieces that anybody on a field of these two peoples may have on, as a man's row holds them (two words of 24): what nobody there wears need not be drawn. */
export function wornBy(people: readonly (NationName | null)[]): [number, number] {
  const d = newDress();
  for (const p of people) wear(d, ...WARDROBE[p ?? "anybody"], ...ALSO);
  return [d.mask, d.more];
}
