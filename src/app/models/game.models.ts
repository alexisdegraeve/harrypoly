/** Modèles partagés du jeu Harrypoly. */

export type Language = 'fr' | 'en';

export type CardType = 'property' | 'money' | 'action' | 'joker';

export type ActionKind =
  | 'rent'
  | 'forced_deal'
  | 'sly_deal'
  | 'deal_breaker'
  | 'protego'
  | 'birthday'
  | 'collect'
  | 'double_rent'
  | 'draw2'
  | 'house'
  | 'hotel';

export type GamePhase = 'home' | 'playing' | 'won';

export type GameMode = 'local' | 'solo';

export interface LocalizedName {
  fr: string;
  en: string;
}

/** Groupe de propriétés (une série de lieux magiques). */
export interface PropertyGroup {
  id: string;
  name: LocalizedName;
  /** Couleur d'accent de la série. */
  color: string;
  /** Nombre de cartes nécessaires pour compléter la série. */
  size: number;
  /** Loyer selon le nombre de cartes posées (index 0 = 1 carte). */
  rent: number[];
}

/** Définition statique d'une carte (issue de cards.json). */
export interface CardDef {
  id: string;
  type: CardType;
  name: LocalizedName;
  value: number;
  count: number;
  icon: string;
  group?: string;
  groups?: string[];
  action?: ActionKind;
  /** Bonus de loyer apporté par une Chaumière / un Manoir. */
  rentBonus?: number;
  description?: LocalizedName;
}

export interface CardDataFile {
  groups: PropertyGroup[];
  cards: CardDef[];
}

/** Instance concrète d'une carte dans la partie. */
export interface CardInstance {
  uid: string;
  defId: string;
}

export interface PlayedProperty {
  uid: string;
  defId: string;
  group: string;
}

export interface HouseCard {
  uid: string;
  defId: string;
  group: string;
}

export interface PlayerState {
  id: number;
  name: string;
  emblem: string;
  isAI: boolean;
  hand: CardInstance[];
  bank: CardInstance[];
  properties: PlayedProperty[];
  houses: HouseCard[];
}

export interface PlayerSetup {
  name: string;
  isAI: boolean;
  emblem: string;
}

export interface GameOptions {
  players: PlayerSetup[];
  mode: GameMode;
}

/** Paramètre de journal : valeur brute ou référence à traduire. */
export type LogParam = string | number | { card: string } | { group: string };

/** Entrée du journal de partie (traduite par l'UI). */
export interface LogEntry {
  key: string;
  params?: Record<string, LogParam>;
}

/** Paiement en attente de la sélection d'un joueur humain. */
export interface PaymentPrompt {
  payerIndex: number;
  creditorIndex: number;
  amount: number;
  reason: LogEntry;
}

/** Opportunité de contrer une action avec Protego. */
export interface ProtegoPrompt {
  targetIndex: number;
  reason: LogEntry;
  amount: number | null;
}

/** Carte possédée pouvant servir à payer une dette. */
export interface SelectableAsset {
  uid: string;
  defId: string;
  value: number;
  kind: 'bank' | 'property';
  group?: string;
}

/** Options d'un sortilège joué depuis la main. */
export interface ActionOptions {
  group?: string;
  targetPlayer?: number;
  targetProperty?: string;
  ownProperty?: string;
}
