import { Component, computed, inject } from '@angular/core';
import { GameEngineService } from './services/game-engine.service';
import { HomeComponent } from './pages/home/home.component';
import { GameComponent } from './pages/game/game.component';

@Component({
  selector: 'hp-root',
  standalone: true,
  imports: [HomeComponent, GameComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  private readonly engine = inject(GameEngineService);
  readonly inGame = computed(() => this.engine.phase() !== 'home');
}
