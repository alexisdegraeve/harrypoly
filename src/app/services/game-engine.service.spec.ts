import { describe, expect, it } from 'vitest';
import { CARD_DEFS } from '../data/card-catalog';
import type { CardInstance, PlayedProperty, PlayerState } from '../models/game.models';
import { GameEngineService } from './game-engine.service';

function makePlayer(id: number, patch: Partial<PlayerState> = {}): PlayerState {
  return {
    id,
    name: `Joueur ${id + 1}`,
    emblem: 'lion',
    isAI: false,
    hand: [],
    bank: [],
    properties: [],
    houses: [],
    ...patch,
  };
}

function card(uid: string, defId: string): CardInstance {
  return { uid, defId };
}

function prop(uid: string, defId: string, group: string): PlayedProperty {
  return { uid, defId, group };
}

/** Moteur prêt à jouer, avec un état contrôlé (hors mélange). */
function freshEngine(players?: PlayerState[]): GameEngineService {
  const engine = new GameEngineService();
  engine.phase.set('playing');
  engine.players.set(players ?? [makePlayer(0), makePlayer(1)]);
  engine.currentPlayerIndex.set(0);
  engine.turnStarted.set(true);
  engine.actionsLeft.set(3);
  engine.deck.set([]);
  return engine;
}

describe('GameEngineService - pioche et tours', () => {
  it('crée un deck complet et distribue 5 cartes', () => {
    const engine = new GameEngineService();
    engine.startGame({
      mode: 'solo',
      players: [
        { name: 'A', isAI: false, emblem: 'lion' },
        { name: 'B', isAI: true, emblem: 'serpent' },
      ],
    });

    const expectedDeckSize = CARD_DEFS.reduce((sum, def) => sum + def.count, 0);
    expect(engine.players()[0].hand).toHaveLength(5);
    expect(engine.players()[1].hand).toHaveLength(5);
    expect(engine.deck().length).toBe(expectedDeckSize - 10);
    expect(engine.phase()).toBe('playing');
  });

  it('pioche 2 cartes au début du tour et rend 3 actions', () => {
    const engine = freshEngine([
      makePlayer(0, { hand: [card('a', 'money_1')] }),
      makePlayer(1),
    ]);
    engine.turnStarted.set(false);
    engine.deck.set([card('d1', 'money_1'), card('d2', 'money_2'), card('d3', 'money_3')]);

    engine.beginTurn();

    expect(engine.players()[0].hand).toHaveLength(3);
    expect(engine.actionsLeft()).toBe(3);
    expect(engine.turnStarted()).toBe(true);
  });

  it('pioche 5 cartes si la main est vide', () => {
    const engine = freshEngine();
    engine.turnStarted.set(false);
    engine.deck.set([
      card('d1', 'money_1'),
      card('d2', 'money_1'),
      card('d3', 'money_1'),
      card('d4', 'money_1'),
      card('d5', 'money_1'),
      card('d6', 'money_1'),
    ]);

    engine.beginTurn();

    expect(engine.players()[0].hand).toHaveLength(5);
  });

  it('limite à 3 cartes jouées par tour', () => {
    const engine = freshEngine([
      makePlayer(0, {
        hand: [card('a', 'money_1'), card('b', 'money_2'), card('c', 'money_3'), card('d', 'money_4')],
      }),
      makePlayer(1),
    ]);

    expect(engine.playToBank('a')).toBe(true);
    expect(engine.playToBank('b')).toBe(true);
    expect(engine.playToBank('c')).toBe(true);
    expect(engine.playToBank('d')).toBe(false);
    expect(engine.players()[0].bank).toHaveLength(3);
  });

  it('mélange sans perdre de cartes et sans muter la source', () => {
    const engine = new GameEngineService();
    const source = [1, 2, 3, 4, 5, 6, 7, 8];
    const shuffled = engine.shuffle(source, () => 0.42);

    expect([...shuffled].sort((a, b) => a - b)).toEqual(source);
    expect(source).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('GameEngineService - loyers et paiements', () => {
  it('réclame le loyer et fait payer un adversaire humain', () => {
    const engine = freshEngine([
      makePlayer(0, {
        hand: [card('rent', 'rent_hogwarts_ministry')],
        properties: [
          prop('h1', 'hogwarts_castle', 'hogwarts'),
          prop('h2', 'great_hall', 'hogwarts'),
          prop('h3', 'room_requirement', 'hogwarts'),
          prop('h4', 'astronomy_tower', 'hogwarts'),
        ],
      }),
      makePlayer(1, { bank: [card('m10', 'money_10')] }),
    ]);

    expect(engine.playAction('rent', { group: 'hogwarts' })).toBe(true);
    expect(engine.pendingPayment()?.amount).toBe(10);

    expect(engine.pay(['m10'])).toBe(true);
    expect(engine.pendingPayment()).toBeNull();
    expect(engine.players()[0].bank.map((c) => c.uid)).toContain('m10');
    expect(engine.players()[1].bank).toHaveLength(0);
  });

  it('paie automatiquement pour une IA, sans rendu de monnaie', () => {
    const engine = freshEngine([
      makePlayer(0),
      makePlayer(1, { isAI: true, bank: [card('m10', 'money_10')] }),
    ]);
    engine.players()[0].hand.push(card('collect', 'collect'));

    expect(engine.playAction('collect', { targetPlayer: 1 })).toBe(true);
    expect(engine.pendingPayment()).toBeNull();
    expect(engine.players()[0].bank.map((c) => c.uid)).toContain('m10');
  });

  it('refuse un paiement insuffisant quand le joueur peut couvrir la dette', () => {
    const engine = freshEngine([
      makePlayer(0),
      makePlayer(1, { bank: [card('m1', 'money_1'), card('m2', 'money_2')] }),
    ]);
    engine.players()[0].hand.push(card('collect', 'collect'));
    engine.playAction('collect', { targetPlayer: 1 });

    expect(engine.pay(['m1'])).toBe(false);
    expect(engine.paymentAssets(engine.players()[1])).toHaveLength(2);
    expect(engine.pay(['m1', 'm2'])).toBe(true);
  });

  it("abandonne la dette quand le joueur n'a aucun bien", () => {
    const engine = freshEngine([makePlayer(0), makePlayer(1)]);
    engine.players()[0].hand.push(card('collect', 'collect'));

    expect(engine.playAction('collect', { targetPlayer: 1 })).toBe(true);
    expect(engine.pendingPayment()).toBeNull();
  });

  it('double le loyer avec Double Loyer', () => {
    const engine = freshEngine([
      makePlayer(0, {
        hand: [card('double', 'double_rent'), card('rent', 'rent_hogwarts_ministry')],
        properties: [prop('h1', 'hogwarts_castle', 'hogwarts'), prop('h2', 'great_hall', 'hogwarts')],
      }),
      makePlayer(1, { bank: [card('m10', 'money_10')] }),
    ]);

    expect(engine.playAction('double')).toBe(true);
    expect(engine.doubleRent()).toBe(true);
    expect(engine.playAction('rent', { group: 'hogwarts' })).toBe(true);
    expect(engine.pendingPayment()?.amount).toBe(8);
    expect(engine.doubleRent()).toBe(false);
  });

  it('ajoute le bonus de loyer des Chaumières sur une série complète', () => {
    const engine = freshEngine([
      makePlayer(0, {
        properties: [prop('h1', 'hogwarts_castle', 'hogwarts'), prop('h2', 'great_hall', 'hogwarts')],
        houses: [{ uid: 'house1', defId: 'house', group: 'hogwarts' }],
      }),
    ]);
    const player = engine.players()[0];

    // Série incomplète : pas de bonus.
    expect(engine.rentFor(player, 'hogwarts')).toBe(4);
    player.properties.push(prop('h3', 'room_requirement', 'hogwarts'), prop('h4', 'astronomy_tower', 'hogwarts'));
    expect(engine.rentFor(engine.players()[0], 'hogwarts')).toBe(13);
  });
});

describe('GameEngineService - sorts et victoire', () => {
  it('annule une action avec Protego', () => {
    const engine = freshEngine([
      makePlayer(0, {
        hand: [card('rent', 'rent_hogwarts_ministry')],
        properties: [prop('h1', 'hogwarts_castle', 'hogwarts')],
      }),
      makePlayer(1, { hand: [card('protego', 'protego')] }),
    ]);

    engine.playAction('rent', { group: 'hogwarts' });
    expect(engine.pendingProtego()).not.toBeNull();
    expect(engine.pendingProtego()?.targetIndex).toBe(1);

    engine.resolveProtego(true);

    expect(engine.pendingPayment()).toBeNull();
    expect(engine.players()[1].hand.some((c) => c.defId === 'protego')).toBe(false);
    expect(engine.discardPile().some((c) => c.defId === 'protego')).toBe(true);
  });

  it('vole une propriété hors série complète avec Accio', () => {
    const engine = freshEngine([
      makePlayer(0, { hand: [card('sly', 'sly_deal')] }),
      makePlayer(1, { properties: [prop('b1', 'burrow', 'burrow')] }),
    ]);

    expect(engine.playAction('sly', { targetPlayer: 1, targetProperty: 'b1' })).toBe(true);
    expect(engine.players()[0].properties.map((p) => p.uid)).toContain('b1');
    expect(engine.players()[1].properties).toHaveLength(0);
  });

  it('interdit de voler dans une série complète avec Accio', () => {
    const engine = freshEngine([
      makePlayer(0, { hand: [card('sly', 'sly_deal')] }),
      makePlayer(1, {
        properties: [prop('b1', 'burrow', 'burrow'), prop('b2', 'gnome_garden', 'burrow')],
      }),
    ]);

    expect(engine.playAction('sly', { targetPlayer: 1, targetProperty: 'b1' })).toBe(false);
    expect(engine.players()[1].properties).toHaveLength(2);
  });

  it('échange deux propriétés avec Alohomora', () => {
    const engine = freshEngine([
      makePlayer(0, {
        hand: [card('swap', 'forced_deal')],
        properties: [prop('a1', 'diagon_alley', 'diagon')],
      }),
      makePlayer(1, { properties: [prop('b1', 'burrow', 'burrow')] }),
    ]);

    expect(
      engine.playAction('swap', {
        targetPlayer: 1,
        ownProperty: 'a1',
        targetProperty: 'b1',
      }),
    ).toBe(true);
    expect(engine.players()[0].properties.map((p) => p.uid)).toContain('b1');
    expect(engine.players()[1].properties.map((p) => p.uid)).toContain('a1');
  });

  it('détecte la victoire à 3 séries complètes', () => {
    const engine = freshEngine([
      makePlayer(0, {
        hand: [card('finish', 'astronomy_tower')],
        properties: [
          prop('d1', 'diagon_alley', 'diagon'),
          prop('d2', 'flourish_blotts', 'diagon'),
          prop('g1', 'gringotts', 'gringotts'),
          prop('g2', 'vault', 'gringotts'),
          prop('h1', 'hogwarts_castle', 'hogwarts'),
          prop('h2', 'great_hall', 'hogwarts'),
          prop('h3', 'room_requirement', 'hogwarts'),
        ],
      }),
      makePlayer(1),
    ]);

    expect(engine.phase()).toBe('playing');
    expect(engine.completedSetCount(engine.players()[0])).toBe(2);

    engine.playProperty('finish');

    expect(engine.phase()).toBe('won');
    expect(engine.winnerIndex()).toBe(0);
  });

  it('termine le tour et passe la main', () => {
    const engine = freshEngine();
    engine.endTurn();
    expect(engine.currentPlayerIndex()).toBe(1);
    expect(engine.turnStarted()).toBe(false);
    expect(engine.turnNumber()).toBe(2);
  });
});
