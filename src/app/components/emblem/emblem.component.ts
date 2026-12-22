import { Component, Input } from '@angular/core';

/** Petit blason vectoriel de maison ou d'objet magique. */
@Component({
  selector: 'hp-emblem',
  standalone: true,
  templateUrl: './emblem.component.html',
  styleUrl: './emblem.component.css',
})
export class EmblemComponent {
  @Input({ required: true }) emblem = 'lion';
}
