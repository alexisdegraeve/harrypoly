# Harrypoly (Card Edition)

Jeu de **Monopoly sous forme de cartes** (type *Monopoly Deal*) revisité sur le thème **Harry Potter**, illustré dans un style **vectoriel SVG sobre et magique**. Application **100 % frontend** (sans backend) avec données des cartes stockées en JSON.
Le jeu est disponible en **français** et en **anglais**.

## Stack & contraintes

* **Backend** : Aucun. Toute la logique de jeu, le moteur de tours, la gestion de la pioche/défausse, des transactions et de l'IA tournent côté client (sauvegarde optionnelle en `localStorage`).
* **Frontend** : **Angular 22 standalone** (pas de Vue), **TypeScript strict**, **CSS pur** (pas d'Angular Material ni de grosse librairie de composants).
* **Architecture des composants** : Fichiers strictement séparés pour chaque composant (`*.component.ts`, `*.component.html`, `*.component.css`).
* **Illustrations** : Images et icônes en **vectoriel SVG** intégrés ou stockés dans `public/assets/svg/` (blasons, baguettes, parchemins, galleons, reliques, lieux magiques).
* **Données** : Stockées dans des fichiers statiques JSON (`src/data/cards.json`, `src/data/i18n/fr.json`, `src/data/i18n/en.json`, `src/data/config.json`).
* **Simplicité** : Pas de mockups inutiles ni de sur-architecture ; garder le code court, modulaire et lisible.

## Règles du jeu (strictes — Monopoly Deal version Harry Potter)

* **Objectif** : Être le premier joueur à réunir **3 séries complètes** de Lieux/Propriétés de couleurs différentes posées devant soi.
* **Mise en place** : Deck de ~108–110 cartes mélangé. Chaque joueur commence avec **5 cartes** en main.
* **Déroulement d'un tour** :
  1. **Piocher 2 cartes** (ou 5 si le joueur a la main vide au début de son tour).
  2. **Jouer jusqu'à 3 cartes** maximum (posées en banque comme *Gallions*, posées comme *Propriété / Lieu*, ou jouées en *Action / Sortilège*).
  3. **Défausse** : En fin de tour, si le joueur possède plus de **7 cartes** en main, il se défausse jusqu'à en avoir 7.
* **Types de cartes** :
  * **Propriétés (Lieux magiques)** : Ex. *Chemin de Traverse*, *Pré-au-Lard*, *Forêt Interdite*, *Poudlard*, *Quai 9 ¾*, *Ministère de la Magie*, *Banque Gringotts*, *Terrier*, etc., regroupées en séries de 2, 3 ou 4 cartes.
  * **Jokers de propriété** : Bicolores ou multicolores (utilisables pour compléter une série).
  * **Gallions (Argent)** : Valeurs de `1G` à `10G` placées en **Banque** pour payer les loyers/dettes.
  * **Sortilèges / Actions** :
    * *Loyer* (bicolore ou multicolore) : fait payer les adversaires selon le nombre de cartes de la couleur possédée.
    * *Alohomora / Échange forcé* : échange une propriété.
    * *Accio / Saisie de propriété* : vole une propriété hors série complète.
    * *Imperium / Rafle* : vole une série complète adverse.
    * *Protego / Non merci !* : annule une carte Action visant le joueur.
    * *Anniversaire à Poudlard* : chaque adversaire paie `2G`.
    * *Collecte de la Maison* : un adversaire paie `5G`.
    * *Double Loyer* : double le montant d'un loyer.
    * *Piocher 2 (Accès Réserve)* : pioche 2 cartes supplémentaires.
    * *Chaumière / Manoir (Maisons / Hôtels)* : augmente la valeur d'une série complète.
* **Paiement des dettes** : Un joueur paie avec l'argent de sa **Banque** et/ou des **Propriétés** posées devant lui (pas de monnaie rendue sur les billets/cartes dépassant le montant).
* **Modes supportés** :
  1. **Local multijoueur (Pass & Play)** : 2 à 4 joueurs humains sur le même écran (avec écran de transition pour cacher les mains).
  2. **Solo vs IA** : 1 joueur humain + 1 à 3 ordinateurs (IA simple côté frontend qui pioche, pose de l'argent/propriétés et déclenche les loyers).
* **Fin de partie** : Dès qu'un joueur valide sa 3e série complète, afficher une petite animation vectorielle maîtrisée de félicitation (étincelles dorées) en cas de victoire, et une animation sobre en cas de défaite.

## Structure des composants Angular 22 (fichiers séparés)

* `src/app/pages/home/` (`home.component.ts`, `.html`, `.css`) : Accueil, choix du mode, noms, langue FR/EN.
* `src/app/pages/game/` (`game.component.ts`, `.html`, `.css`) : Table de jeu, pioche, défausse, mains, plateau des adversaires.
* `src/app/components/card/` (`card.component.ts`, `.html`, `.css`) : Rendu vectoriel d'une carte (propriété, action, argent, joker).
* `src/app/components/player-zone/` (`player-zone.component.ts`, `.html`, `.css`) : Zone de banque et de séries posées d'un joueur.
* `src/app/components/modal-action/` (`modal-action.component.ts`, `.html`, `.css`) : Modale de paiement, d'échange, de contre (*Protego*) ou de fin de partie.
* `src/app/services/game-engine.service.ts` : Logique pure (pioche, tours, paiements, effets d'actions, victoire, IA).
* `src/app/services/i18n.service.ts` : Traductions FR/EN.

## Structure des données JSON (frontend)

* `src/data/cards.json` : Définition des cartes (id, type, nom FR/EN, groupe de couleur, valeur en Gallions, loyers par nombre de cartes, action, quantité dans le deck, icône SVG).
* `src/data/config.json` : Paramètres de jeu (cartes de départ, max actions/tour, limite en main, délai IA).

## Testing (simple & économe)

* **Unitaires** (`npm run test:ci` minimal) : Tester uniquement la logique critique du moteur de jeu (`game-engine.service.ts`) :
  * Mélange, pioche (2 cartes ou 5 si main vide) et défausse (limite à 7).
  * Limite des 3 cartes jouées par tour.
  * Calcul des loyers et paiement des dettes (Banque + Propriétés sans rendu de monnaie).
  * Effets clés (*Protego*, *Accio*, *Double Loyer*).
  * Détection de victoire (3 séries complètes).
* Ne pas générer de gros jeux de tests E2E ni de mocks complexes.
