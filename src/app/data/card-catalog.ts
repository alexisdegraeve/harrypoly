import type { CardDataFile, CardDef, PropertyGroup } from '../models/game.models';
import rawCards from '../../data/cards.json';

/**
 * Catalogue statique des cartes, chargé depuis src/data/cards.json.
 * Point d'accès unique pour le moteur, l'UI et l'i18n.
 */
const data = rawCards as unknown as CardDataFile;

export const PROPERTY_GROUPS: readonly PropertyGroup[] = data.groups;
export const CARD_DEFS: readonly CardDef[] = data.cards;

export const GROUP_BY_ID: ReadonlyMap<string, PropertyGroup> = new Map(
  PROPERTY_GROUPS.map((group) => [group.id, group]),
);

export const CARD_BY_ID: ReadonlyMap<string, CardDef> = new Map(
  CARD_DEFS.map((card) => [card.id, card]),
);
