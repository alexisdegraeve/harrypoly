# UX & Direction Artistique — Harrypoly

## Direction artistique (Harry Potter — Vectoriel Sobre & Magique)

* **Style visuel** : Esthétique **vectorielle SVG épurée** inspirée d'un grimoire moderne et élégant. Lignes fines dorées/sombres, formes géométriques nettes, ombres douces, ambiance chaleureuse et mystérieuse **sans surcharge visuelle**.
* **Palette de couleurs** :
  * Fond table de jeu (nuit profonde / ardoise veloutée) : `#141923`
  * Surface cartes & parchemin sobre : `#F5EFE2`
  * Encre principale : `#1E222B`
  * Or ancien (bordures, accents, victoires) : `#C8A45D`
  * Accents magiques adoucis (séries de propriétés) : bordeaux `#7C2D36`, vert émeraude `#2D5E4C`, bleu nuit `#2B4C7E`, ocre `#C28C38`, violet prune `#5B3E6B`, turquoise `#2E6F73`, terre cuite `#9E4B3B`, ardoise `#4A5568`.
* **Typographie** : Une police sérif élégante et sobre pour les titres et noms de lieux (ex. `Cinzel` ou `Playfair Display`) et une police sans-serif très lisible pour les règles, valeurs et montants en Gallions (`Inter` ou `system-ui`).
* **Images vectorielles (SVG)** : Icônes cohérentes au trait fin (`stroke-width: 1.5`) : baguette, vif d'or, chouette, chapeau, chaudron, clé ailée, parchemin, blasons géométriques, pièces de Gallions.

## Écrans & Flux utilisateur

1. **Écran d'accueil**
   * Titre vectoriel **Harrypoly** orné d'un petit blason SVG minimaliste.
   * Sélecteur de langue discret (`FR` / `EN`) en haut à droite.
   * Choix du mode : *Pass & Play (2-4 humains)* ou *Solo vs IA*.
   * Personnalisation rapide : noms des joueurs et choix d'un emblème de maison/objet vectoriel.
   * Bouton **Jouer** sobre avec liseré doré.

2. **Table de jeu (Écran principal)**
   * **Organisation sans scrollbar** (`100vh`, layout en CSS Grid) :
     * **Haut / Côtés** : Zones compactes des adversaires (nombre de cartes en main, **Banque** en Gallions, **Séries de propriétés** miniatures).
     * **Centre** : Pioche vectorielle (dos de carte gravé), Défausse visible, compteur de cartes restantes, indicateur du tour (ex. `Tour 2/3 actions`) et mini-journal des 3 dernières actions.
     * **Bas** : Zone personnelle du joueur actif (**Banque**, **Séries posées**) et **Main** en éventail horizontal léger (les cartes se soulèvent proprement au survol).
   * **Panneau d'actions contextuel** : Boutons clairs (*Jouer en Banque*, *Poser en Propriété*, *Lancer le sort*, *Fin de tour*).

3. **Cartes & Modales**
   * **Carte** : Format vertical net avec bande supérieure de couleur, illustration SVG centrale, coût en `G` dans un médaillon rond, et table des loyers épurée.
   * **Modale d'action / Paiement** : Fond légèrement assombri (`backdrop-filter: blur(4px)`), choix clair des cartes à céder pour payer un loyer ou bouton *Contrer avec Protego*.
   * **Pass & Play** : Écran de transition simple (« Tour de [Nom] — Prêt ? ») pour préserver la confidentialité des mains.
   * **Fin de partie** : Overlay sobre avec blason animé et étincelles dorées vectorielles en cas de victoire, ou message élégant en cas de défaite, avec bouton *Rejouer*.

## Animations maîtrisées

* **Micro-interactions uniquement** (pas d'effets lourds ni clignotants) :
  * Survol d'une carte en main : légère élévation `transform: translateY(-10px)` (`180ms ease-out`).
  * Pose / pioche : glissement et fondu doux (`250ms cubic-bezier(0.22, 1, 0.36, 1)`).
  * Victoire : halo doré progressif et quelques particules SVG discrètes.
* Respect de `@media (prefers-reduced-motion: reduce)` pour désactiver les transitions si l'utilisateur le préfère.

## Accessibilité & Confort

* **Contraste élevé** sur les parchemins `#F5EFE2` / encre `#1E222B` et les fonds sombres `#141923` / texte `#F5EFE2`.
* **Lisibilité immédiate** : Les séries complètes affichent un fin contour doré `#C8A45D` ; les cartes jouables sont mises en évidence.
* **Rythme maîtrisé** : Tours de l'IA rapides (délai de `600–900 ms`) pour que la partie reste fluide.
* **Responsive** : Pensé pour ordinateur et tablette en mode paysage.
