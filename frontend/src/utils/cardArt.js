import raja from '../assets/cards/raja.webp';
import rani from '../assets/cards/rani.webp';
import manthri from '../assets/cards/manthri.webp';
import police from '../assets/cards/police.webp';
import kallan from '../assets/cards/kallan.webp';
import praja from '../assets/cards/praja.webp';

/**
 * The painted faces of the pack, one portrait per rank. A host-authored role has no
 * bespoke portrait and borrows nobody else's either: two custom chits wearing the same
 * painting would be indistinguishable on the table, so it returns null and the caller
 * falls back to that role's own ink.
 */
const CARD_ART = {
  RAJA: raja,
  RANI: rani,
  MANTRI: manthri,
  POLICE: police,
  KALLAN: kallan,
  PRAJA: praja,
};

export function cardArtFor(role) {
  return CARD_ART[role] || null;
}

export default CARD_ART;
