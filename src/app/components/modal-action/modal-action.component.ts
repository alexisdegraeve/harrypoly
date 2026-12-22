import { Component, inject, input, output } from '@angular/core';
import { I18nService } from '../../services/i18n.service';

/** Coquille de modale réutilisable (paiement, échange, contre, fin de partie...). */
@Component({
  selector: 'hp-modal-action',
  standalone: true,
  templateUrl: './modal-action.component.html',
  styleUrl: './modal-action.component.css',
})
export class ModalActionComponent {
  readonly i18n = inject(I18nService);

  readonly title = input('');
  readonly subtitle = input('');
  readonly dismissible = input(true);
  readonly wide = input(false);

  readonly close = output<void>();

  onBackdrop(): void {
    if (this.dismissible()) this.close.emit();
  }
}
