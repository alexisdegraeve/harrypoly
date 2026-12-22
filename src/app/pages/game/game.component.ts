import { Component, OnInit, computed, inject, signal } from '@angular/core';
import gameConfig from '../../../data/config.json';
import { PROPERTY_GROUPS } from '../../data/card-catalog';
import type {
  ActionKind,
  ActionOptions,
  CardDef,
  CardInstance,
  SelectableAsset,
} from '../../models/game.models';
import { GameEngineService } from '../../services/game-engine.service';
import { I18nService } from '../../services/i18n.service';
import { CardComponent } from '../../components/card/card.component';
import { EmblemComponent } from '../../components/emblem/emblem.component';
import { ModalActionComponent } from '../../components/modal-action/modal-action.component';
import { PlayerZoneComponent } from '../../components/player-zone/player-zone.component';

type DraftStep = 'target' | 'ownProperty' | 'targetProperty' | 'group';

interface ActionDraft {
  cardUid: string;
  defId: string;
  action: ActionKind;
  step: DraftStep;
  targetPlayer?: number;
  ownProperty?: string;
  targetProperty?: string;
  group?: string;
}

/** Table de jeu : orchestre les tours humains/IA et les modales d'action. */
@Component({
  selector: 'hp-game',
  standalone: true,
  imports: [CardComponent, PlayerZoneComponent, ModalActionComponent, EmblemComponent],
  templateUrl: './game.component.html',
  styleUrl: './game.component.css',
})
export class GameComponent implements OnInit {
  readonly engine = inject(GameEngineService);
  readonly i18n = inject(I18nService);

  readonly propertyGroups = PROPERTY_GROUPS;
  readonly deckBack: CardInstance = { uid: 'deck-back', defId: 'money_1' };

  readonly transitionVisible = signal(false);

  readonly current = this.engine.currentPlayer;
  readonly opponents = computed(() => {
    const list = this.engine.players();
    const index = this.engine.currentPlayerIndex();
    if (!list.length) return [];
    return [...list.slice(index + 1), ...list.slice(0, index)];
  });
  readonly hand = computed(() => this.current()?.hand ?? []);
  readonly topDiscard = computed<CardInstance | null>(
    () => this.engine.discardPile().at(-1) ?? null,
  );
  readonly recentLog = computed(() => this.engine.logEntries().slice(-3).reverse());
  readonly actionPips = computed(() =>
    Array.from({ length: this.engine.maxActions }, (_, i) => i < this.engine.actionsLeft()),
  );

  readonly canInteract = computed(() => {
    const player = this.current();
    return (
      !!player &&
      !player.isAI &&
      this.engine.turnStarted() &&
      !this.engine.pendingPayment() &&
      !this.engine.pendingProtego() &&
      !this.engine.mustDiscard() &&
      !this.transitionVisible() &&
      this.engine.phase() === 'playing'
    );
  });

  // --- Sélection en main -----------------------------------------------
  readonly selectedUid = signal<string | null>(null);
  readonly selectedCard = computed(
    () => this.hand().find((c) => c.uid === this.selectedUid()) ?? null,
  );
  readonly selectedDef = computed<CardDef | null>(() => {
    const card = this.selectedCard();
    return card ? this.engine.definition(card.defId) : null;
  });
  readonly selectedIsProperty = computed(() => {
    const type = this.selectedDef()?.type;
    return type === 'property' || type === 'joker';
  });
  readonly selectedIsAction = computed(() => this.selectedDef()?.type === 'action');

  // --- Paiement en cours ------------------------------------------------
  readonly payment = this.engine.pendingPayment;
  readonly payer = computed(() => {
    const prompt = this.payment();
    return prompt ? this.engine.players()[prompt.payerIndex] : null;
  });
  readonly creditor = computed(() => {
    const prompt = this.payment();
    return prompt ? this.engine.players()[prompt.creditorIndex] : null;
  });
  readonly paymentAssets = computed<SelectableAsset[]>(() => {
    const payer = this.payer();
    return payer ? this.engine.paymentAssets(payer) : [];
  });
  readonly paymentSelected = signal<string[]>([]);
  readonly paymentSelectedAssets = computed(() => {
    const selected = this.paymentSelected();
    return this.paymentAssets().filter((asset) => selected.includes(asset.uid));
  });
  readonly paymentTotal = computed(() =>
    this.paymentSelectedAssets().reduce((sum, asset) => sum + asset.value, 0),
  );
  readonly paymentAvailable = computed(() =>
    this.paymentAssets().reduce((sum, asset) => sum + asset.value, 0),
  );
  readonly paymentAmount = computed(() => this.payment()?.amount ?? 0);
  readonly canConfirmPayment = computed(() => {
    const amount = this.paymentAmount();
    const total = this.paymentTotal();
    if (amount <= 0) return true;
    if (total >= amount) return true;
    return total >= this.paymentAvailable();
  });

  // --- Protego ----------------------------------------------------------
  readonly protego = this.engine.pendingProtego;
  readonly protegoTarget = computed(() => {
    const prompt = this.protego();
    return prompt ? this.engine.players()[prompt.targetIndex] : null;
  });
  readonly protegoReason = computed(() => {
    const prompt = this.protego();
    return prompt ? this.i18n.formatLog(prompt.reason) : '';
  });

  // --- Défausse ---------------------------------------------------------
  readonly discardSelected = signal<string[]>([]);
  readonly discardValid = computed(() => {
    const selected = this.discardSelected();
    return selected.filter((uid) => this.hand().some((card) => card.uid === uid));
  });
  readonly discardNeeded = computed(
    () => (this.current()?.hand.length ?? 0) - gameConfig.handLimit,
  );
  readonly canConfirmDiscard = computed(
    () => this.discardValid().length === this.discardNeeded(),
  );

  // --- Modales de choix -------------------------------------------------
  readonly jokerPrompt = signal<{ cardUid: string; groups: string[] } | null>(null);
  readonly actionDraft = signal<ActionDraft | null>(null);
  readonly draftDef = computed<CardDef | null>(() => {
    const draft = this.actionDraft();
    return draft ? this.engine.definition(draft.defId) : null;
  });
  readonly draftTarget = computed(() => {
    const draft = this.actionDraft();
    return draft?.targetPlayer !== undefined
      ? (this.engine.players()[draft.targetPlayer] ?? null)
      : null;
  });
  readonly rentGroups = computed<string[]>(() => {
    const draft = this.actionDraft();
    const player = this.current();
    if (!draft || draft.action !== 'rent' || !player) return [];
    const allowed = this.draftDef()?.groups;
    return PROPERTY_GROUPS.filter(
      (group) =>
        this.engine.groupCount(player, group.id) > 0 &&
        (!allowed?.length || allowed.includes(group.id)),
    ).map((group) => group.id);
  });
  readonly upgradeGroups = computed<string[]>(() => {
    const draft = this.actionDraft();
    const player = this.current();
    if (!draft || (draft.action !== 'house' && draft.action !== 'hotel') || !player) return [];
    return PROPERTY_GROUPS.filter(
      (group) =>
        this.engine.isGroupComplete(player, group.id) && !this.hasUpgrade(group.id, draft.action),
    ).map((group) => group.id);
  });
  readonly winner = computed(() => {
    const index = this.engine.winnerIndex();
    return index === null ? null : (this.engine.players()[index] ?? null);
  });
  readonly defeat = computed(() => this.winner()?.isAI ?? false);

  private aiToken = 0;

  ngOnInit(): void {
    this.beginCurrentTurn();
  }

  // =====================================================================
  // Tours
  // =====================================================================

  private beginCurrentTurn(): void {
    if (this.engine.phase() !== 'playing') return;
    const player = this.current();
    if (!player) return;
    if (this.engine.mode() === 'local' && !player.isAI) {
      this.transitionVisible.set(true);
      return;
    }
    if (player.isAI) {
      this.scheduleAiTurn();
      return;
    }
    this.engine.beginTurn();
  }

  confirmTransition(): void {
    this.transitionVisible.set(false);
    this.engine.beginTurn();
    if (this.current()?.isAI) this.scheduleAiTurn();
  }

  private scheduleAiTurn(): void {
    const token = ++this.aiToken;
    this.engine.beginTurn();
    setTimeout(() => this.aiAct(token), gameConfig.aiDelayMs);
  }

  private aiAct(token: number): void {
    if (token !== this.aiToken || this.engine.phase() !== 'playing') return;
    const player = this.current();
    if (!player?.isAI) return;
    if (this.engine.pendingPayment() || this.engine.pendingProtego() || this.engine.mustDiscard()) {
      return;
    }
    if (!this.engine.turnStarted()) this.engine.beginTurn();

    if (this.engine.actionsLeft() > 0 && this.engine.aiPlayOneCard()) {
      setTimeout(() => this.aiAct(token), gameConfig.aiDelayMs);
      return;
    }

    setTimeout(() => {
      if (token !== this.aiToken || this.engine.phase() !== 'playing') return;
      if (this.engine.pendingPayment() || this.engine.pendingProtego()) return;
      this.engine.endTurn();
      this.afterTurnChange();
    }, gameConfig.aiDelayMs);
  }

  private afterTurnChange(): void {
    this.aiToken++;
    this.selectedUid.set(null);
    this.discardSelected.set([]);
    this.transitionVisible.set(false);
    this.beginCurrentTurn();
  }

  /** Relance l'IA ou la suite de la file après une modale bloquante. */
  private resumeFlow(): void {
    if (this.engine.phase() !== 'playing') return;
    if (this.engine.pendingPayment() || this.engine.pendingProtego() || this.engine.mustDiscard()) {
      return;
    }
    if (this.current()?.isAI) this.aiAct(this.aiToken);
  }

  endTurn(): void {
    if (!this.canInteract()) return;
    this.selectedUid.set(null);
    this.engine.endTurn();
    if (this.engine.mustDiscard()) return;
    this.afterTurnChange();
  }

  // =====================================================================
  // Cartes en main
  // =====================================================================

  selectCard(uid: string): void {
    if (!this.canInteract()) return;
    this.selectedUid.update((current) => (current === uid ? null : uid));
  }

  clearSelection(): void {
    this.selectedUid.set(null);
  }

  playBank(): void {
    const card = this.selectedCard();
    if (!card) return;
    if (this.engine.playToBank(card.uid)) this.selectedUid.set(null);
  }

  playProperty(): void {
    const card = this.selectedCard();
    const def = this.selectedDef();
    if (!card || !def) return;
    if (def.type === 'joker') {
      const groups = def.groups?.length
        ? def.groups
        : PROPERTY_GROUPS.map((group) => group.id);
      this.jokerPrompt.set({ cardUid: card.uid, groups });
      return;
    }
    if (this.engine.playProperty(card.uid)) this.selectedUid.set(null);
  }

  castSpell(): void {
    const card = this.selectedCard();
    const def = this.selectedDef();
    if (!card || !def?.action) return;
    switch (def.action) {
      case 'rent':
      case 'house':
      case 'hotel':
        this.actionDraft.set({
          cardUid: card.uid,
          defId: def.id,
          action: def.action,
          step: 'group',
        });
        break;
      case 'collect':
      case 'sly_deal':
      case 'forced_deal':
      case 'deal_breaker':
        this.actionDraft.set({
          cardUid: card.uid,
          defId: def.id,
          action: def.action,
          step: 'target',
        });
        break;
      default:
        if (this.engine.playAction(card.uid)) this.selectedUid.set(null);
        break;
    }
  }

  // =====================================================================
  // Modale joker
  // =====================================================================

  chooseJokerGroup(groupId: string): void {
    const prompt = this.jokerPrompt();
    if (!prompt) return;
    if (this.engine.playProperty(prompt.cardUid, groupId)) {
      this.jokerPrompt.set(null);
      this.selectedUid.set(null);
    }
  }

  closeJoker(): void {
    this.jokerPrompt.set(null);
  }

  // =====================================================================
  // Assistant de sort
  // =====================================================================

  chooseTarget(playerId: number): void {
    const draft = this.actionDraft();
    if (!draft) return;
    const next: ActionDraft = { ...draft, targetPlayer: playerId };
    switch (draft.action) {
      case 'collect':
        this.executeDraft(next);
        break;
      case 'sly_deal':
        next.step = 'targetProperty';
        this.actionDraft.set(next);
        break;
      case 'forced_deal':
        next.step = 'ownProperty';
        this.actionDraft.set(next);
        break;
      case 'deal_breaker':
        next.step = 'group';
        this.actionDraft.set(next);
        break;
      default:
        this.actionDraft.set(next);
        break;
    }
  }

  chooseOwnProperty(uid: string): void {
    const draft = this.actionDraft();
    if (!draft) return;
    this.actionDraft.set({ ...draft, ownProperty: uid, step: 'targetProperty' });
  }

  chooseTargetProperty(uid: string): void {
    const draft = this.actionDraft();
    if (!draft) return;
    this.executeDraft({ ...draft, targetProperty: uid });
  }

  chooseGroup(groupId: string): void {
    const draft = this.actionDraft();
    if (!draft) return;
    this.executeDraft({ ...draft, group: groupId });
  }

  closeDraft(): void {
    this.actionDraft.set(null);
  }

  private executeDraft(draft: ActionDraft): void {
    const options: ActionOptions = {
      group: draft.group,
      targetPlayer: draft.targetPlayer,
      targetProperty: draft.targetProperty,
      ownProperty: draft.ownProperty,
    };
    if (this.engine.playAction(draft.cardUid, options)) {
      this.actionDraft.set(null);
      this.selectedUid.set(null);
    }
  }

  rentGroupAllowed(groupId: string): boolean {
    const groups = this.draftDef()?.groups;
    return !groups?.length || groups.includes(groupId);
  }

  hasUpgrade(groupId: string, action: ActionKind): boolean {
    const player = this.current();
    if (!player) return false;
    return player.houses.some(
      (house) =>
        house.group === groupId && this.engine.definition(house.defId).action === action,
    );
  }

  // =====================================================================
  // Paiement / Protego / Défausse
  // =====================================================================

  togglePaymentAsset(uid: string): void {
    this.paymentSelected.update((list) =>
      list.includes(uid) ? list.filter((id) => id !== uid) : [...list, uid],
    );
  }

  isPaymentSelected(uid: string): boolean {
    return this.paymentSelected().includes(uid);
  }

  confirmPayment(): void {
    if (!this.canConfirmPayment()) return;
    const uids = this.paymentSelectedAssets().map((asset) => asset.uid);
    if (this.engine.pay(uids)) {
      this.paymentSelected.set([]);
      this.resumeFlow();
    }
  }

  answerProtego(use: boolean): void {
    this.engine.resolveProtego(use);
    this.resumeFlow();
  }

  toggleDiscard(uid: string): void {
    this.discardSelected.update((list) =>
      list.includes(uid) ? list.filter((id) => id !== uid) : [...list, uid],
    );
  }

  isDiscardSelected(uid: string): boolean {
    return this.discardSelected().includes(uid);
  }

  confirmDiscard(): void {
    if (!this.canConfirmDiscard()) return;
    if (this.engine.discardToLimit(this.discardValid())) {
      this.discardSelected.set([]);
      this.afterTurnChange();
    }
  }

  // =====================================================================
  // Helpers de template
  // =====================================================================

  assetName(asset: SelectableAsset): string {
    return this.i18n.cardName(asset.defId);
  }

  assetColor(asset: SelectableAsset): string {
    return asset.group ? (this.engine.group(asset.group)?.color ?? '#C8A45D') : '#C8A45D';
  }

  groupColor(groupId: string): string {
    return this.engine.group(groupId)?.color ?? '#C8A45D';
  }

  isHumanTurn(): boolean {
    return !this.current()?.isAI;
  }

  replay(): void {
    this.aiToken++;
    this.engine.resetGame();
  }
}
