import { Component, computed, inject, signal } from '@angular/core';
import { EmblemComponent } from '../../components/emblem/emblem.component';
import { GameEngineService } from '../../services/game-engine.service';
import { I18nService } from '../../services/i18n.service';
import type { GameMode } from '../../models/game.models';

interface EditablePlayer {
  key: number;
  name: string;
  isAI: boolean;
  emblem: string;
}

const EMBLEMS = ['lion', 'serpent', 'eagle', 'badger', 'wand', 'snitch'] as const;
const DEFAULT_NAMES = ['Harry', 'Drago', 'Luna', 'Cedric'];

@Component({
  selector: 'hp-home',
  standalone: true,
  imports: [EmblemComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class HomeComponent {
  readonly i18n = inject(I18nService);
  private readonly engine = inject(GameEngineService);

  readonly emblems = EMBLEMS;
  readonly mode = signal<GameMode>('solo');
  readonly players = signal<EditablePlayer[]>([
    { key: 0, name: 'Harry', isAI: false, emblem: 'lion' },
    { key: 1, name: 'Drago', isAI: true, emblem: 'serpent' },
  ]);
  private nextKey = 2;

  readonly canAdd = computed(() => this.players().length < 4);
  readonly canRemove = computed(() => this.players().length > 2);

  setMode(mode: GameMode): void {
    this.mode.set(mode);
    this.players.update((list) =>
      list.map((player, index) => ({
        ...player,
        isAI: mode === 'solo' ? index > 0 : false,
      })),
    );
  }

  addPlayer(): void {
    if (!this.canAdd()) return;
    const key = this.nextKey++;
    const index = this.players().length;
    this.players.update((list) => [
      ...list,
      {
        key,
        name: DEFAULT_NAMES[index] ?? `Sorcier ${index + 1}`,
        isAI: this.mode() === 'solo' || index > 0,
        emblem: EMBLEMS[index % EMBLEMS.length],
      },
    ]);
  }

  removePlayer(key: number): void {
    if (!this.canRemove()) return;
    this.players.update((list) => list.filter((p) => p.key !== key));
  }

  setName(key: number, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.players.update((list) => list.map((p) => (p.key === key ? { ...p, name: value } : p)));
  }

  setEmblem(key: number, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.players.update((list) => list.map((p) => (p.key === key ? { ...p, emblem: value } : p)));
  }

  start(): void {
    this.engine.startGame({
      mode: this.mode(),
      players: this.players().map(({ name, isAI, emblem }) => ({
        name: name.trim() || this.i18n.t('home.namePlaceholder'),
        isAI,
        emblem,
      })),
    });
  }
}
