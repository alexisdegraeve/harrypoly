# Harrypoly

Un **Monopoly des cartes** façon *Monopoly Deal*, réinventé dans l'univers Harry Potter : réunissez **3 séries complètes** de lieux magiques pour gagner.

Application **100 % frontend** : toute la logique de jeu tourne dans le navigateur, sans backend.

## Technologies

- **Angular 22** (composants standalone, signals, change detection zoneless)
- **TypeScript strict**
- **CSS pur** (aucune librairie de composants)
- **SVG vectoriel** pour les cartes, blasons et icônes
- Données des cartes en **JSON** (`src/data/`)
- Tests unitaires du moteur avec **Vitest**

## Lancer le projet

```bash
npm install
npm start      # http://localhost:4200
npm run build  # build de production dans dist/
npm run test:ci
```

## Modes de jeu

- **Pass & Play** : 2 à 4 joueurs humains sur le même écran, avec écran de transition entre les tours.
- **Solo vs IA** : 1 joueur humain contre 1 à 3 sorciers contrôlés par une IA simple (pioche, pose, loyers).

## Règles implémentées

- 108 cartes : lieux, jokers de propriété, Gallions, sortilèges et loyers.
- 5 cartes en main au départ, 2 pioches par tour (5 si la main est vide), **3 actions maximum** par tour, défausse à 7 cartes.
- Loyers par série, **Double Loyer**, Chaumière / Manoir.
- Sorts : **Protego**, **Accio**, **Alohomora**, **Imperium**, Anniversaire à Poudlard, Collecte de la Maison, Accès Réserve.
- Paiements avec banque et propriétés, **sans rendu de monnaie**.
- Victoire immédiate à **3 séries complètes**.

## Structure

```
src/
  app/
    components/
      card/          # rendu vectoriel d'une carte
      emblem/        # blasons de maisons / objets
      modal-action/  # coquille de modale réutilisable
      player-zone/   # banque, séries et aménagements d'un joueur
    data/
      card-catalog.ts
    models/
      game.models.ts
    pages/
      home/          # accueil : mode, joueurs, langue
      game/          # table de jeu et orchestration des tours
    services/
      game-engine.service.ts   # moteur pur + IA
      i18n.service.ts          # traductions FR/EN
  data/
    cards.json
    config.json
    i18n/fr.json
    i18n/en.json
```
