import { Injectable, computed, signal } from '@angular/core';
import gameConfig from '../../data/config.json';
import { CARD_BY_ID, CARD_DEFS, GROUP_BY_ID, PROPERTY_GROUPS } from '../data/card-catalog';
import type {
  ActionOptions,
  CardDef,
  CardInstance,
  GameMode,
  GameOptions,
  GamePhase,
  HouseCard,
  LogEntry,
  PaymentPrompt,
  PlayedProperty,
  PlayerState,
  PropertyGroup,
  ProtegoPrompt,
  SelectableAsset,
} from '../models/game.models';

/** Tâche interne à résoudre (paiement ou vol d'une propriété). */
interface ChargeTask {
  kind: 'charge';
  payerIndex: number;
  creditorIndex: number;
  amount: number;
  reason: LogEntry;
}

interface StealTask {
  kind: 'steal';
  actorIndex: number;
  targetIndex: number;
  /** Propriétés prises à la cible. */
  propertyUids: string[];
  /** Propriétés données en échange (Alohomora). */
  swapUids: string[];
  reason: LogEntry;
}

type PendingTask = ChargeTask | StealTask;

/**
 * Moteur de jeu Harrypoly : pioche, tours, paiements, effets des sorts et IA.
 * Logique pure côté client, sans backend.
 */
@Injectable({ providedIn: 'root' })
export class GameEngineService {
  // --- État public de la partie -------------------------------------------
  readonly phase = signal<GamePhase>('home');
  readonly mode = signal<GameMode>('solo');
  readonly players = signal<PlayerState[]>([]);
  readonly deck = signal<CardInstance[]>([]);
  readonly discardPile = signal<CardInstance[]>([]);
  readonly currentPlayerIndex = signal(0);
  readonly actionsLeft = signal(0);
  readonly turnStarted = signal(false);
  readonly turnNumber = signal(1);
  readonly winnerIndex = signal<number | null>(null);
  readonly logEntries = signal<LogEntry[]>([]);
  readonly doubleRent = signal(false);
  readonly mustDiscard = signal(false);
  readonly pendingPayment = signal<PaymentPrompt | null>(null);
  readonly pendingProtego = signal<ProtegoPrompt | null>(null);
  readonly lastError = signal<string | null>(null);

  readonly currentPlayer = computed(() => this.players()[this.currentPlayerIndex()] ?? null);
  readonly deckCount = computed(() => this.deck().length);
  readonly maxActions = gameConfig.maxActionsPerTurn;

  // --- État privé ----------------------------------------------------------
  private taskQueue: PendingTask[] = [];
  private currentTask: PendingTask | null = null;

  // =========================================================================
  // Mise en place
  // =========================================================================

  startGame(options: GameOptions): void {
    this.resetGame();
    this.mode.set(options.mode);
    this.players.set(
      options.players.map((setup, index) => ({
        id: index,
        name: setup.name.trim() || `Joueur ${index + 1}`,
        emblem: setup.emblem,
        isAI: setup.isAI,
        hand: [],
        bank: [],
        properties: [],
        houses: [],
      })),
    );
    this.deck.set(this.shuffle(this.buildDeck()));
    this.phase.set('playing');
    this.pushLog({ key: 'log.gameStart' });

    for (let round = 0; round < gameConfig.startingHand; round++) {
      for (const player of this.players()) {
        const drawn = this.drawFromDeck(1);
        if (!drawn.length) break;
        this.updatePlayer(player.id, (p) => ({ ...p, hand: [...p.hand, ...drawn] }));
      }
    }
  }

  resetGame(): void {
    this.phase.set('home');
    this.players.set([]);
    this.deck.set([]);
    this.discardPile.set([]);
    this.currentPlayerIndex.set(0);
    this.actionsLeft.set(0);
    this.turnStarted.set(false);
    this.turnNumber.set(1);
    this.winnerIndex.set(null);
    this.logEntries.set([]);
    this.doubleRent.set(false);
    this.mustDiscard.set(false);
    this.pendingPayment.set(null);
    this.pendingProtego.set(null);
    this.lastError.set(null);
    this.taskQueue = [];
    this.currentTask = null;
  }

  // =========================================================================
  // Tours
  // =========================================================================

  beginTurn(): void {
    if (this.phase() !== 'playing' || this.turnStarted()) return;
    const player = this.currentPlayer();
    if (!player) return;
    this.lastError.set(null);
    const drawCount =
      player.hand.length === 0 ? gameConfig.drawWhenHandEmpty : gameConfig.drawPerTurn;
    this.drawCards(player.id, drawCount);
    this.actionsLeft.set(gameConfig.maxActionsPerTurn);
    this.turnStarted.set(true);
    this.pushLog({ key: 'log.turn', params: { name: player.name } });
  }

  endTurn(): void {
    if (this.phase() !== 'playing' || !this.turnStarted()) return;
    if (this.pendingPayment() || this.pendingProtego()) return;
    const player = this.currentPlayer();
    if (!player) return;

    if (player.hand.length > gameConfig.handLimit) {
      if (player.isAI) {
        const excess = player.hand.length - gameConfig.handLimit;
        const lowest = [...player.hand]
          .sort((a, b) => this.definition(a.defId).value - this.definition(b.defId).value)
          .slice(0, excess);
        this.moveHandToDiscard(player.id, lowest.map((c) => c.uid));
      } else {
        this.mustDiscard.set(true);
        return;
      }
    }
    this.advanceTurn();
  }

  discardToLimit(uids: string[]): boolean {
    if (!this.mustDiscard()) return false;
    const player = this.currentPlayer();
    if (!player) return false;
    const excess = player.hand.length - gameConfig.handLimit;
    if (uids.length !== excess || !uids.every((uid) => player.hand.some((c) => c.uid === uid))) {
      return this.fail('error.invalidCard');
    }
    this.moveHandToDiscard(player.id, uids);
    this.mustDiscard.set(false);
    this.advanceTurn();
    return true;
  }

  private advanceTurn(): void {
    const count = this.players().length;
    if (!count) return;
    this.currentPlayerIndex.update((index) => (index + 1) % count);
    this.turnNumber.update((n) => n + 1);
    this.actionsLeft.set(0);
    this.turnStarted.set(false);
    this.doubleRent.set(false);
    this.lastError.set(null);
  }

  // =========================================================================
  // Jouer des cartes
  // =========================================================================

  playToBank(uid: string): boolean {
    if (!this.canAct()) return false;
    const player = this.currentPlayer();
    if (!player) return false;
    const card = player.hand.find((c) => c.uid === uid);
    if (!card) return this.fail('error.invalidCard');

    this.updatePlayer(player.id, (p) => ({
      ...p,
      hand: p.hand.filter((c) => c.uid !== uid),
      bank: [...p.bank, card],
    }));
    this.actionsLeft.update((n) => n - 1);
    this.pushLog({
      key: 'log.bank',
      params: { name: player.name, card: { card: card.defId } },
    });
    return true;
  }

  playProperty(uid: string, group?: string): boolean {
    if (!this.canAct()) return false;
    const player = this.currentPlayer();
    if (!player) return false;
    const card = player.hand.find((c) => c.uid === uid);
    if (!card) return this.fail('error.invalidCard');
    const def = this.definition(card.defId);

    let assignedGroup: string | undefined;
    if (def.type === 'property') {
      assignedGroup = def.group;
    } else if (def.type === 'joker') {
      if (!group || !GROUP_BY_ID.has(group)) return this.fail('error.invalidGroup');
      if (def.groups?.length && !def.groups.includes(group)) {
        return this.fail('error.invalidGroup');
      }
      assignedGroup = group;
    } else {
      return this.fail('error.invalidCard');
    }
    if (!assignedGroup) return this.fail('error.invalidGroup');

    this.updatePlayer(player.id, (p) => ({
      ...p,
      hand: p.hand.filter((c) => c.uid !== uid),
      properties: [...p.properties, { uid: card.uid, defId: card.defId, group: assignedGroup }],
    }));
    this.actionsLeft.update((n) => n - 1);
    this.pushLog(
      def.type === 'joker'
        ? { key: 'log.joker', params: { name: player.name, group: { group: assignedGroup } } }
        : { key: 'log.property', params: { name: player.name, card: { card: card.defId } } },
    );
    this.checkVictory();
    return true;
  }

  playAction(uid: string, options: ActionOptions = {}): boolean {
    if (!this.canAct()) return false;
    const actor = this.currentPlayer();
    if (!actor) return false;
    const card = actor.hand.find((c) => c.uid === uid);
    if (!card) return this.fail('error.invalidCard');
    const def = this.definition(card.defId);
    const action = def.action;
    if (def.type !== 'action' || !action) return this.fail('error.invalidCard');

    let rentGroup: string | null = null;
    let rentAmount = 0;
    let targetIndex: number | null = null;
    let chosenGroup: string | null = options.group ?? null;

    // --- Validation avant de consommer la carte ---------------------------
    switch (action) {
      case 'rent': {
        const owned = this.ownedGroups(actor).filter(
          (id) => !def.groups?.length || def.groups.includes(id),
        );
        if (!owned.length) return this.fail('error.invalidGroup');
        rentGroup = options.group ?? (owned.length === 1 ? owned[0] : null);
        if (!rentGroup || !owned.includes(rentGroup)) return this.fail('error.needOption');
        rentAmount = this.rentFor(actor, rentGroup);
        if (rentAmount <= 0) return this.fail('error.invalidGroup');
        break;
      }
      case 'collect':
      case 'sly_deal':
      case 'forced_deal':
      case 'deal_breaker': {
        const target = options.targetPlayer;
        if (target === undefined || target === actor.id || !this.players()[target]) {
          return this.fail('error.needOption');
        }
        targetIndex = target;
        break;
      }
      default:
        break;
    }

    const target = targetIndex !== null ? this.players()[targetIndex] : null;

    if (action === 'sly_deal') {
      const prop = target?.properties.find((p) => p.uid === options.targetProperty);
      if (!prop) return this.fail('error.noProperty');
      if (this.isGroupComplete(target as PlayerState, prop.group)) {
        return this.fail('error.setComplete');
      }
    }

    if (action === 'forced_deal') {
      const own = actor.properties.find((p) => p.uid === options.ownProperty);
      const other = target?.properties.find((p) => p.uid === options.targetProperty);
      if (!own || !other) return this.fail('error.noProperty');
      if (
        this.isGroupComplete(actor, own.group) ||
        this.isGroupComplete(target as PlayerState, other.group)
      ) {
        return this.fail('error.setComplete');
      }
    }

    if (action === 'deal_breaker') {
      const group =
        chosenGroup ??
        target?.properties.find((p) => p.uid === options.targetProperty)?.group ??
        null;
      if (!group || !target || !this.isGroupComplete(target, group)) {
        return this.fail('error.notComplete');
      }
      chosenGroup = group;
    }

    if (action === 'house' || action === 'hotel') {
      if (!chosenGroup || !this.isGroupComplete(actor, chosenGroup)) {
        return this.fail('error.notComplete');
      }
      const already = actor.houses.some(
        (h) => h.group === chosenGroup && this.definition(h.defId).action === action,
      );
      if (already) {
        return this.fail(action === 'house' ? 'error.alreadyHouse' : 'error.alreadyHotel');
      }
    }

    // --- Consommation de la carte -----------------------------------------
    this.updatePlayer(actor.id, (p) => ({
      ...p,
      hand: p.hand.filter((c) => c.uid !== uid),
    }));
    this.actionsLeft.update((n) => n - 1);

    if ((action === 'house' || action === 'hotel') && chosenGroup) {
      const group = chosenGroup;
      this.updatePlayer(actor.id, (p) => ({
        ...p,
        houses: [...p.houses, { uid: card.uid, defId: card.defId, group }],
      }));
      this.pushLog({
        key: action === 'house' ? 'log.house' : 'log.hotel',
        params: { name: actor.name, group: { group } },
      });
      return true;
    }

    this.discardPile.update((pile) => [...pile, card]);

    // --- Résolution de l'effet --------------------------------------------
    switch (action) {
      case 'rent': {
        const group = rentGroup as string;
        const amount = this.doubleRent() ? rentAmount * 2 : rentAmount;
        if (this.doubleRent()) this.doubleRent.set(false);
        const reason: LogEntry = {
          key: 'log.rent',
          params: { name: actor.name, amount, group: { group } },
        };
        this.pushLog(reason);
        for (const opponent of this.opponents(actor.id)) {
          this.queueCharge(opponent.id, actor.id, amount, reason);
        }
        break;
      }
      case 'birthday': {
        const reason: LogEntry = { key: 'log.birthday', params: { name: actor.name } };
        this.pushLog(reason);
        for (const opponent of this.opponents(actor.id)) {
          this.queueCharge(opponent.id, actor.id, 2, reason);
        }
        break;
      }
      case 'collect': {
        const victim = this.players()[targetIndex as number];
        const reason: LogEntry = {
          key: 'log.collect',
          params: { name: actor.name, target: victim.name },
        };
        this.pushLog(reason);
        this.queueCharge(victim.id, actor.id, 5, reason);
        break;
      }
      case 'sly_deal': {
        const victim = this.players()[targetIndex as number];
        const prop = victim.properties.find((p) => p.uid === options.targetProperty);
        if (prop) {
          const reason: LogEntry = {
            key: 'log.steal',
            params: { name: actor.name, target: victim.name, card: { card: prop.defId } },
          };
          this.pushLog(reason);
          this.taskQueue.push({
            kind: 'steal',
            actorIndex: actor.id,
            targetIndex: victim.id,
            propertyUids: [prop.uid],
            swapUids: [],
            reason,
          });
        }
        break;
      }
      case 'forced_deal': {
        const victim = this.players()[targetIndex as number];
        const own = actor.properties.find((p) => p.uid === options.ownProperty);
        const other = victim.properties.find((p) => p.uid === options.targetProperty);
        if (own && other) {
          const reason: LogEntry = {
            key: 'log.swap',
            params: {
              name: actor.name,
              target: victim.name,
              card: { card: own.defId },
              card2: { card: other.defId },
            },
          };
          this.pushLog(reason);
          this.taskQueue.push({
            kind: 'steal',
            actorIndex: actor.id,
            targetIndex: victim.id,
            propertyUids: [other.uid],
            swapUids: [own.uid],
            reason,
          });
        }
        break;
      }
      case 'deal_breaker': {
        const victim = this.players()[targetIndex as number];
        const group = chosenGroup as string;
        const props = victim.properties.filter((p) => p.group === group);
        if (props.length) {
          const reason: LogEntry = {
            key: 'log.dealBreaker',
            params: { name: actor.name, target: victim.name, group: { group } },
          };
          this.pushLog(reason);
          this.taskQueue.push({
            kind: 'steal',
            actorIndex: actor.id,
            targetIndex: victim.id,
            propertyUids: props.map((p) => p.uid),
            swapUids: [],
            reason,
          });
        }
        break;
      }
      case 'double_rent': {
        this.doubleRent.set(true);
        this.pushLog({ key: 'log.doubleRent', params: { name: actor.name } });
        break;
      }
      case 'draw2': {
        this.drawCards(actor.id, 2);
        this.pushLog({ key: 'log.draw2', params: { name: actor.name } });
        break;
      }
      case 'protego': {
        // Joué hors défense : simple défausse.
        break;
      }
      default:
        break;
    }

    this.processQueue();
    this.checkVictory();
    return true;
  }

  // =========================================================================
  // File d'attente des paiements / vols / Protego
  // =========================================================================

  private queueCharge(
    payerIndex: number,
    creditorIndex: number,
    amount: number,
    reason: LogEntry,
  ): void {
    if (amount <= 0) return;
    this.taskQueue.push({ kind: 'charge', payerIndex, creditorIndex, amount, reason });
  }

  private processQueue(): void {
    if (this.phase() !== 'playing') return;
    if (this.pendingPayment() || this.pendingProtego()) return;
    const next = this.taskQueue.shift();
    if (!next) {
      this.currentTask = null;
      return;
    }
    this.currentTask = next;
    const targetIndex = next.kind === 'charge' ? next.payerIndex : next.targetIndex;
    const target = this.players()[targetIndex];
    const hasProtego = target?.hand.some(
      (c) => this.definition(c.defId).action === 'protego',
    );
    if (target && hasProtego && !target.isAI) {
      this.pendingProtego.set({
        targetIndex,
        reason: next.reason,
        amount: next.kind === 'charge' ? next.amount : null,
      });
      return;
    }
    this.executeTask(next);
  }

  resolveProtego(use: boolean): void {
    const prompt = this.pendingProtego();
    if (!prompt) return;
    const player = this.players()[prompt.targetIndex];
    const protego = player?.hand.find(
      (c) => this.definition(c.defId).action === 'protego',
    );

    this.pendingProtego.set(null);
    if (use && player && protego) {
      this.updatePlayer(player.id, (p) => ({
        ...p,
        hand: p.hand.filter((c) => c.uid !== protego.uid),
      }));
      this.discardPile.update((pile) => [...pile, protego]);
      this.pushLog({ key: 'log.protego', params: { name: player.name } });
      this.currentTask = null;
      this.processQueue();
      return;
    }
    if (this.currentTask) this.executeTask(this.currentTask);
  }

  private executeTask(task: PendingTask): void {
    if (task.kind === 'charge') {
      const payer = this.players()[task.payerIndex];
      if (!payer) {
        this.finishTask();
        return;
      }
      const assets = this.paymentAssets(payer);
      if (!assets.length) {
        // Rien à céder : la dette est abandonnée.
        this.pushLog({
          key: 'log.payAll',
          params: {
            name: payer.name,
            target: this.players()[task.creditorIndex]?.name ?? '',
            amount: 0,
          },
        });
        this.finishTask();
        return;
      }
      if (payer.isAI) {
        const picks = this.autoPaymentSelection(payer, task.amount);
        this.applyPayment(task, picks);
        this.finishTask();
      } else {
        this.pendingPayment.set({
          payerIndex: task.payerIndex,
          creditorIndex: task.creditorIndex,
          amount: task.amount,
          reason: task.reason,
        });
      }
      return;
    }
    this.executeSteal(task);
    this.finishTask();
  }

  private finishTask(): void {
    this.currentTask = null;
    this.processQueue();
  }

  private executeSteal(task: StealTask): void {
    const actor = this.players()[task.actorIndex];
    const target = this.players()[task.targetIndex];
    if (!actor || !target) return;

    const taken = target.properties.filter((p) => task.propertyUids.includes(p.uid));
    const given = actor.properties.filter((p) => task.swapUids.includes(p.uid));

    // Les aménagements d'une série raflée suivent la série (Imperium).
    const stolenGroups = new Set(taken.map((t) => t.group));
    const movedHouses =
      task.swapUids.length === 0 ? target.houses.filter((h) => stolenGroups.has(h.group)) : [];
    const movedUids = new Set(movedHouses.map((h) => h.uid));

    this.updatePlayer(target.id, (p) => ({
      ...p,
      properties: [
        ...p.properties.filter((prop) => !task.propertyUids.includes(prop.uid)),
        ...given,
      ],
      houses: p.houses.filter((h) => !movedUids.has(h.uid)),
    }));
    this.updatePlayer(actor.id, (p) => ({
      ...p,
      properties: [
        ...p.properties.filter((prop) => !task.swapUids.includes(prop.uid)),
        ...taken,
      ],
      houses: [...p.houses, ...movedHouses],
    }));

    this.checkVictory();
  }

  // =========================================================================
  // Paiements
  // =========================================================================

  paymentAssets(player: PlayerState): SelectableAsset[] {
    return [
      ...player.bank.map((card) => ({
        uid: card.uid,
        defId: card.defId,
        value: this.definition(card.defId).value,
        kind: 'bank' as const,
      })),
      ...player.properties.map((prop) => ({
        uid: prop.uid,
        defId: prop.defId,
        value: this.definition(prop.defId).value,
        kind: 'property' as const,
        group: prop.group,
      })),
    ];
  }

  pay(uids: string[]): boolean {
    const prompt = this.pendingPayment();
    const task = this.currentTask;
    if (!prompt || !task || task.kind !== 'charge') return false;
    const payer = this.players()[prompt.payerIndex];
    if (!payer) return false;

    const assets = this.paymentAssets(payer);
    const selected = assets.filter((a) => uids.includes(a.uid));
    const total = selected.reduce((sum, a) => sum + a.value, 0);
    const available = assets.reduce((sum, a) => sum + a.value, 0);

    if (total <= 0 && prompt.amount > 0) return this.fail('error.insufficient');
    if (total < prompt.amount && total < available) return this.fail('error.insufficient');

    this.applyPayment(task, selected);
    this.pendingPayment.set(null);
    this.finishTask();
    return true;
  }

  private applyPayment(task: ChargeTask, selected: SelectableAsset[]): void {
    const payer = this.players()[task.payerIndex];
    const creditor = this.players()[task.creditorIndex];
    if (!payer || !creditor) return;

    const bankUids = new Set(selected.filter((a) => a.kind === 'bank').map((a) => a.uid));
    const propUids = new Set(selected.filter((a) => a.kind === 'property').map((a) => a.uid));
    const bankCards = payer.bank.filter((c) => bankUids.has(c.uid));
    const propCards = payer.properties.filter((p) => propUids.has(p.uid));
    const total =
      bankCards.reduce((sum, c) => sum + this.definition(c.defId).value, 0) +
      propCards.reduce((sum, p) => sum + this.definition(p.defId).value, 0);

    this.updatePlayer(payer.id, (p) => ({
      ...p,
      bank: p.bank.filter((c) => !bankUids.has(c.uid)),
      properties: p.properties.filter((prop) => !propUids.has(prop.uid)),
    }));
    this.updatePlayer(creditor.id, (p) => ({
      ...p,
      bank: [...p.bank, ...bankCards],
      properties: [...p.properties, ...propCards],
    }));

    this.pushLog({
      key: total >= task.amount ? 'log.pay' : 'log.payAll',
      params: { name: payer.name, target: creditor.name, amount: total },
    });
    this.checkVictory();
  }

  private autoPaymentSelection(player: PlayerState, amount: number): SelectableAsset[] {
    const assets = this.paymentAssets(player);
    const ranked = [...assets].sort((a, b) => this.assetRank(player, a) - this.assetRank(player, b));
    const picks: SelectableAsset[] = [];
    let total = 0;
    for (const asset of ranked) {
      if (total >= amount) break;
      picks.push(asset);
      total += asset.value;
    }
    return picks;
  }

  private assetRank(player: PlayerState, asset: SelectableAsset): number {
    if (asset.kind === 'bank') return asset.value;
    const complete = asset.group ? this.isGroupComplete(player, asset.group) : false;
    return (complete ? 2 : 1) * 1000 + asset.value;
  }

  // =========================================================================
  // IA simple
  // =========================================================================

  /** Joue une carte pour le joueur IA courant. Retourne false si rien n'est joué. */
  aiPlayOneCard(): boolean {
    if (!this.canAct()) return false;
    const player = this.currentPlayer();
    if (!player?.isAI) return false;
    const hand = player.hand;
    if (!hand.length) return false;

    const property = hand.find((c) => this.definition(c.defId).type === 'property');
    if (property) return this.playProperty(property.uid);

    const joker = hand.find((c) => this.definition(c.defId).type === 'joker');
    if (joker) {
      const def = this.definition(joker.defId);
      const allowed = def.groups?.length ? def.groups : PROPERTY_GROUPS.map((g) => g.id);
      const candidates = allowed
        .filter((g) => !this.isGroupComplete(player, g))
        .sort((a, b) => this.groupCount(player, b) - this.groupCount(player, a));
      if (candidates.length) return this.playProperty(joker.uid, candidates[0]);
    }

    const rent = hand.find((c) => this.definition(c.defId).action === 'rent');
    if (rent) {
      const def = this.definition(rent.defId);
      const owned = this.ownedGroups(player).filter(
        (g) => !def.groups?.length || def.groups.includes(g),
      );
      if (owned.length) {
        const best = [...owned].sort(
          (a, b) => this.rentFor(player, b) - this.rentFor(player, a),
        )[0];
        if (this.playAction(rent.uid, { group: best })) return true;
      }
    }

    const money = hand.find((c) => this.definition(c.defId).type === 'money');
    const fallback = money ?? hand[0];
    return fallback ? this.playToBank(fallback.uid) : false;
  }

  // =========================================================================
  // Helpers de lecture
  // =========================================================================

  definition(defId: string): CardDef {
    const def = CARD_BY_ID.get(defId);
    if (!def) throw new Error(`Carte inconnue : ${defId}`);
    return def;
  }

  group(groupId: string): PropertyGroup | undefined {
    return GROUP_BY_ID.get(groupId);
  }

  groupProperties(player: PlayerState, groupId: string): PlayedProperty[] {
    return player.properties.filter((p) => p.group === groupId);
  }

  groupCount(player: PlayerState, groupId: string): number {
    return this.groupProperties(player, groupId).length;
  }

  isGroupComplete(player: PlayerState, groupId: string): boolean {
    const group = GROUP_BY_ID.get(groupId);
    return !!group && this.groupCount(player, groupId) >= group.size;
  }

  completedGroups(player: PlayerState): string[] {
    return PROPERTY_GROUPS.filter((g) => this.isGroupComplete(player, g.id)).map((g) => g.id);
  }

  completedSetCount(player: PlayerState): number {
    return this.completedGroups(player).length;
  }

  bankTotal(player: PlayerState): number {
    return player.bank.reduce((sum, card) => sum + this.definition(card.defId).value, 0);
  }

  /** Groupes possédés (au moins une carte), triés par ordre du plateau. */
  ownedGroups(player: PlayerState): string[] {
    return PROPERTY_GROUPS.filter((g) => this.groupCount(player, g.id) > 0).map((g) => g.id);
  }

  rentFor(player: PlayerState, groupId: string): number {
    const group = GROUP_BY_ID.get(groupId);
    if (!group) return 0;
    const count = this.groupCount(player, groupId);
    if (count === 0) return 0;
    const base = group.rent[Math.min(count, group.size) - 1] ?? group.rent[group.rent.length - 1] ?? 0;
    if (!this.isGroupComplete(player, groupId)) return base;
    const upgrades = player.houses
      .filter((h) => h.group === groupId)
      .reduce((sum, h) => sum + (this.definition(h.defId).rentBonus ?? 0), 0);
    return base + upgrades;
  }

  opponents(playerId: number): PlayerState[] {
    return this.players().filter((p) => p.id !== playerId);
  }

  hasProtego(player: PlayerState): boolean {
    return player.hand.some((c) => this.definition(c.defId).action === 'protego');
  }

  // =========================================================================
  // Pioche & défausse
  // =========================================================================

  drawCards(playerIndex: number, count: number): CardInstance[] {
    const drawn = this.drawFromDeck(count);
    if (drawn.length) {
      this.updatePlayer(playerIndex, (p) => ({ ...p, hand: [...p.hand, ...drawn] }));
    }
    return drawn;
  }

  private drawFromDeck(count: number): CardInstance[] {
    const drawn: CardInstance[] = [];
    for (let i = 0; i < count; i++) {
      if (this.deck().length === 0) this.reshuffleDiscardIntoDeck();
      const pile = this.deck();
      if (!pile.length) {
        this.pushLog({ key: 'log.noCards' });
        break;
      }
      drawn.push(pile[pile.length - 1]);
      this.deck.set(pile.slice(0, -1));
    }
    return drawn;
  }

  private reshuffleDiscardIntoDeck(): void {
    const discard = this.discardPile();
    if (!discard.length) return;
    this.deck.set(this.shuffle(discard));
    this.discardPile.set([]);
    this.pushLog({ key: 'log.reshuffle' });
  }

  private moveHandToDiscard(playerIndex: number, uids: string[]): void {
    const player = this.players()[playerIndex];
    if (!player) return;
    const cards = player.hand.filter((c) => uids.includes(c.uid));
    if (!cards.length) return;
    this.updatePlayer(playerIndex, (p) => ({
      ...p,
      hand: p.hand.filter((c) => !uids.includes(c.uid)),
    }));
    this.discardPile.update((pile) => [...pile, ...cards]);
    this.pushLog({
      key: 'log.discard',
      params: { name: player.name, n: cards.length },
    });
  }

  // =========================================================================
  // Victoire
  // =========================================================================

  private checkVictory(): void {
    if (this.phase() !== 'playing') return;
    for (const player of this.players()) {
      if (this.completedSetCount(player) >= gameConfig.winningSets) {
        this.winnerIndex.set(player.id);
        this.phase.set('won');
        this.pushLog({ key: 'log.win', params: { name: player.name } });
        this.taskQueue = [];
        this.currentTask = null;
        this.pendingPayment.set(null);
        this.pendingProtego.set(null);
        return;
      }
    }
  }

  // =========================================================================
  // Outils internes
  // =========================================================================

  private canAct(): boolean {
    if (this.phase() !== 'playing' || !this.turnStarted()) return false;
    if (this.pendingPayment() || this.pendingProtego() || this.mustDiscard()) return false;
    if (this.actionsLeft() <= 0) {
      this.fail('error.noActions');
      return false;
    }
    this.lastError.set(null);
    return true;
  }

  private updatePlayer(index: number, updater: (player: PlayerState) => PlayerState): void {
    this.players.update((list) => list.map((p) => (p.id === index ? updater(p) : p)));
  }

  private pushLog(entry: LogEntry): void {
    this.logEntries.update((entries) => [...entries, entry]);
  }

  private fail(key: string): false {
    this.lastError.set(key);
    return false;
  }

  private buildDeck(): CardInstance[] {
    const cards: CardInstance[] = [];
    for (const def of CARD_DEFS) {
      for (let i = 0; i < def.count; i++) {
        cards.push({ uid: `${def.id}#${i}`, defId: def.id });
      }
    }
    return cards;
  }

  shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
    const array = [...items];
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }
}
