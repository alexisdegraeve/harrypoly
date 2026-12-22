import { Component, computed, inject, input } from '@angular/core';
import type { CardDef, CardInstance, PropertyGroup } from '../../models/game.models';
import { CARD_BY_ID, GROUP_BY_ID } from '../../data/card-catalog';
import { I18nService } from '../../services/i18n.service';

/** Rendu vectoriel d'une carte du jeu. */
@Component({
  selector: 'hp-card',
  standalone: true,
  templateUrl: './card.component.html',
  styleUrl: './card.component.css',
})
export class CardComponent {
  readonly i18n = inject(I18nService);

  readonly card = input.required<CardInstance>();
  readonly selected = input(false);
  readonly mini = input(false);
  readonly faceDown = input(false);
  readonly playable = input(false);

  readonly def = computed<CardDef | undefined>(() => CARD_BY_ID.get(this.card().defId));
  readonly group = computed<PropertyGroup | undefined>(() => {
    const def = this.def();
    return def?.group ? GROUP_BY_ID.get(def.group) : undefined;
  });
  readonly icon = computed(() => this.def()?.icon ?? 'crest');
  readonly typeLabel = computed(() => {
    const def = this.def();
    if (!def) return '';
    switch (def.type) {
      case 'property':
        return 'card.property';
      case 'money':
        return 'card.money';
      case 'joker':
        return 'card.joker';
      default:
        return 'card.action';
    }
  });

  readonly accent = computed(() => {
    const def = this.def();
    if (def?.type === 'joker') {
      const colors = (def.groups ?? [])
        .map((id) => GROUP_BY_ID.get(id)?.color)
        .filter((color): color is string => !!color);
      if (colors.length >= 2) return `linear-gradient(100deg, ${colors[0]}, ${colors[1]})`;
      return 'linear-gradient(100deg, #7C2D36, #2B4C7E, #2D5E4C, #C28C38)';
    }
    const group = this.group();
    if (group) return group.color;
    if (def?.type === 'money') return '#C8A45D';
    return '#2B4C7E';
  });

  jokerGroupColor(index: number): string {
    const groups = this.def()?.groups ?? [];
    const id = groups[index];
    return (id && GROUP_BY_ID.get(id)?.color) || '#C8A45D';
  }
}
