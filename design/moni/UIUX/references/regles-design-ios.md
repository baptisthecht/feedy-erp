# Règles de design iOS « non IA » (synthèse)

Synthèse de mes lectures du 5 nov. 2026 : skills impeccable (`skill/reference/ios.md`, `operate.md`,
`craft-floor.md`), taste-skill, design-taste, avoid-ai-design, frontend-design (Anthropic), ui-ux-pro-max,
iOS App Beauty, notes WWDC25 « Build a SwiftUI app with the new design », guides iOS 27 / iPhone Duo.
Les sources complètes sont dans `UIUX/sources/` (non versionné) et `sources-web.md`.

## 1. Le test qui compte pour une app (mode « Operate »)

> Un utilisateur d'iPhone habitué fait-il confiance tout de suite à l'app, ou bute-t-il sur des contrôles « pas tout
> à fait iOS » ? (impeccable, iOS slop test)

Une app de budget est un outil : on y fait une tâche. La personnalité se loge dans les détails précis (chiffres,
mouvement, haptique, mots), pas dans des composants réinventés. **La familiarité est une qualité.**

## 2. Structure et navigation

- Barre d'onglets **système** pour 2 à 5 sections (des sections, jamais des actions). Pas de barre globale maison.
- Pile de navigation pour la hiérarchie, **feuille** pour une sous-tâche autonome. Bouton Annuler / OK clairs.
- **Grands titres** sur les écrans de premier niveau, qui se replient en titre inline au défilement.
- Le geste de retour par le bord gauche reste toujours actif.
- Listes groupées (`List` / `Form` insetGrouped) pour tout ce qui ressemble à des réglages ; **pas de piles de
  cartes maison** pour ça.
- iOS 26/27 : barres d'onglets et d'outils en Liquid Glass automatiques, `Tab(role: .search)`,
  `.tabBarMinimizeBehavior(.onScrollDown)`, `.tabViewBottomAccessory {}` (un élément au-dessus de la barre),
  feuilles partielles en verre, `navigationTransition(.zoom)` + `matchedTransitionSource` (la feuille naît du
  bouton), menus et alertes qui « jaillissent » du bouton.
- iOS 27 : rôle **prominent** sur n'importe quel onglet (le « + » central pourrait être un onglet prominent natif) ;
  barre d'onglets en barre latérale sur iPhone en paysage.
- iPhone Duo (pliable, en vente depuis le 23 oct. 2026, iOS 27.1) : écran extérieur compact, intérieur large ;
  **les barres système passent à la verticale sur le bord droit** de l'écran extérieur. Une barre maison ne le fait
  pas. Concevoir pour deux classes de taille, jamais pour une largeur fixe.

## 3. Liquid Glass

- Le verre est la **couche de navigation** (barres, boutons flottants, menus, feuilles), **jamais le contenu**
  (cartes, lignes, listes). Citation Apple : « Don't use Liquid Glass in the content layer. »
- Pas de verre sur un fond uni : il n'y a rien à réfracter, ça fait un rectangle teinté.
- Pas de `.blur`, `.opacity`, `.background` empilés sur un `.glassEffect`. Plusieurs éléments de verre qui bougent
  ensemble → `GlassEffectContainer` + `.glassEffectID`.
- Styles de bouton `.glass` et `.glassProminent` ; coins **concentriques** (`.containerConcentric`).
- iOS 27 : réglage système de transparence (de clair à teinté) → tester toute la plage ; bords plus nets,
  verre sombre plus clair ; l'option qui désactivait le verre ne marche plus avec Xcode 27.
- Déploiement iOS 17 chez nous : tout ce qui est iOS 26+ passe derrière `if #available(iOS 26, *)`.

## 4. Typographie

- **Dynamic Type obligatoire** : styles de texte, pas de tailles en dur. Plancher 11 pt ; corps 17 pt sur iOS.
- Une app outil n'a pas besoin de deux familles. La police système (SF Pro, SF Pro Rounded, SF Mono pour les
  chiffres alignés) porte l'interface ; une police de marque n'apparaît qu'aux **moments d'affichage** (grand solde,
  titre de mois). « Display fonts in UI labels, buttons, data » est un interdit en mode Operate.
- Échelle resserrée : rapport 1,125 à 1,2 entre les crans, **peu de crans** (5 à 6), graisses franches.
- Chiffres tabulaires pour les montants ; `contentTransition(.numericText())` pour les montants qui changent.
- Gros chiffres : interlettrage légèrement négatif (−0,02 à −0,03 em), interligne serré.

## 5. Couleur

- Couleurs **sémantiques** (label, secondaryLabel, systemBackground, separator, tint) ou jetons qui les imitent,
  et qui suivent mode sombre + contraste augmenté.
- **Une seule teinte d'action**, jamais décorative. Couleurs d'état standardisées (succès, alerte, attention).
- Contraste : texte ≥ 4,5:1 (le gris secondaire sur fond crème est à vérifier), icônes porteuses de sens ≥ 3:1.
- Mode « Restrained » par défaut ; un écran peut être « Committed » (une couleur porte tout l'écran) s'il le mérite.
- Les écarts de surface se font par **teinte** (fond, surface, surface élevée), pas par bordures ni ombres.

## 6. Formes et espacements

- Grille de 4/8 pt : 4, 8, 12, 16, 20, 24, 32. **Une seule** échelle, utilisée partout.
- Rayons : petits contrôles 6–10, cartes et lignes 12–16 (plusieurs skills : « 24/28/32 sur une carte = tic
  d'IA »), feuilles ~16–20, pilules pour les petits contrôles. Toujours `style: .continuous`.
- Rayons concentriques : un élément imbriqué = rayon du parent − marge.
- Cartes seulement quand l'élévation encode une hiérarchie ; sinon regrouper par espace, en-têtes, séparateurs.
  **Jamais de cartes imbriquées.**

## 7. Mouvement et haptique

- Ressorts pour tout ce qui bouge (`.snappy`, `.smooth`, `.bouncy` avec parcimonie) ; 150–250 ms ; le mouvement
  dit un **changement d'état**, rien d'autre ; pas de séquences d'entrée.
- Repères (réponse / amortissement) : bascule 0,25/0,8 ; feuille 0,35/0,75 ; carte qui s'ouvre 0,4/0,7 ;
  célébration 0,5/0,5 ; relâché de glisser 0,3/0,65.
- `symbolEffect` (bounce, replace, pulse) au lieu d'animations manuelles d'icônes.
- Haptique `sensoryFeedback` déclaratif, **seulement** aux décisions et changements d'état (enregistrer, pointer,
  supprimer, cran d'un graphique). Pas de spam.
- « Réduire les animations » : fondu à la place des glissements.

## 8. Icônes

- SF Symbols uniquement, **graisse assortie au texte voisin**, rendu monochrome / hiérarchique cohérent.
- **Pas d'emoji comme icônes de structure** (catégories incluses : à discuter, c'est un choix de Baptist, F5).

## 9. Graphiques (Swift Charts)

- Les graphiques sont une **surface d'interaction**, pas une décoration : `chartXSelection`, `RuleMark` +
  annotation au doigt, cran haptique, défilement `chartScrollableAxes` pour les séries longues.
- Couleur réservée aux données ; le « chrome » (axes, grilles) reste silencieux.
- Interdit : anneaux de progression, sparklines et barres décoratives « qui remplacent du contenu ».

## 10. Les mots

- Le contrôle nomme son action ; l'erreur nomme le problème et la solution ; l'état vide invite à agir
  (une icône, une ligne, un bouton).
- Pas d'étiquette au-dessus d'un titre qui dit la même chose ; pas de chaînes « A · B · C » par réflexe.
- Tiret cadratin « — » : marqueur d'écriture IA ; on le réserve à « aucune valeur ».

## 11. Liste de vérification avant livraison d'un écran

1. Capture simulateur iPhone (clair, sombre, AX5) + iPad ; vérifier le Duo quand Xcode le permet.
2. Composants natifs partout où un équivalent existe.
3. Toutes les tailles de texte viennent de l'échelle ; tous les rayons de l'échelle ; tous les espacements de la grille.
4. Contraste mesuré, pas estimé.
5. Chaque élément tactile ≥ 44 pt, retour pressé visible, haptique justifié.
6. États : chargement (squelette), vide, erreur, désactivé.
7. Test du plissement d'yeux : la chose la plus importante de l'écran se voit en premier.
8. Test « quelqu'un pourrait-il dire sans hésiter qu'une IA a fait ça ? »
