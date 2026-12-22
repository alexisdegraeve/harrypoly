import { Component, computed, inject, input } from '@angular/core';
import type { PlayerState, PropertyGroup } from '../../models/game.models';
import { PROPERTY_GROUPS } from '../../data/card-catalog';
import { GameEngineService } from '../../services/game-engine.service';
import { I18nService } from '../../services/i18n.service';
import { EmblemComponent } from '../emblem/emblem.component';
import { CardComponent } from '../card/card.component';

interface SetView {
  group: PropertyGroup;
  cards: PlayerState['properties'];
  houses: PlayerState['houses'];
  complete: boolean;
}

/** Zone d'un joueur : banque, séries de propriétés et aménagements. */
@Component({
  selector: 'hp-player-zone',
  standalone: true,
  imports: [EmblemComponent, CardComponent],
  templateUrl: './player-zone.component.html',
  styleUrl: './player-zone.component.css',
})
export class PlayerZoneComponent {
  readonly i18n = inject(I18nService);
  private readonly engine = inject(GameEngineService);

  readonly player = input.required<PlayerState>();
  readonly compact = input(false);
  readonly isCurrent = input(false);

  readonly bankTotal = computed(() => this.engine.bankTotal(this.player()));
  readonly completedSets = computed(() => this.engine.completedSetCount(this.player()));

  readonly sets = computed<SetView[]>(() => {
    const player = this.player();
    return PROPERTY_GROUPS.map((group) => {
      const cards = player.properties.filter((p) => p.group === group.id);
      return {
        group,
        cards,
        houses: player.houses.filter((h) => h.group === group.id),
        complete: cards.length >= group.size,
      };
    }).filter((entry) => entry.cards.length > 0);
  });

  bankValue(defId: string): number {
    return this.engine.definition(defId).value;
  }
}
