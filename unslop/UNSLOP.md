# Unslop : rendre une interface vraiment bonne et effacer la patte IA

Ce guide réunit le savoir d'un bon designer UX/UI pour **n'importe quel projet**, quelle que soit son origine :
- **un produit généré par une IA** qu'on veut rendre bon et qui ne doit plus le paraître ;
- **un projet existant** (fait à la main ou non) dans lequel on code avec une IA, sans qu'il dérive vers le look
  « fait par une IA » ;
- **un projet humain** qu'on veut améliorer sans y injecter de tics ;
- **un projet neuf** à concevoir proprement dès le départ ;
- **une critique** ponctuelle d'un écran, d'une maquette ou d'une PR.

Il marche pour **le web** (React, Vue, Svelte, HTML/CSS, Tailwind…), **le mobile** (iOS, Android, React Native,
Flutter) et le **bureau**. Il contient les bonnes pratiques d'UX/UI qui comptent vraiment, les tics qui trahissent une
interface générée, une méthode de travail avec le porteur du projet et des listes de vérification. La marche à suivre
pour chaque situation est dans `PROCESS-AGENTS.md` (cinq modes).

> **À lire avant tout.** Ce guide ne propose **aucun style à copier**. Les exemples chiffrés (couleurs, polices,
> rayons) illustrent un raisonnement ; la direction d'un projet se tire **de son sujet et des choix de son porteur**,
> jamais d'un exemple de ce dossier. Le dossier `exemples/` raconte des cas réels (« c'était comme ça, ça n'allait pas,
> on a fait ça ») : ce sont des leçons, pas des modèles.

---

## Sommaire

0. [Plan du dossier](#0-plan-du-dossier)
1. [Le diagnostic : reconnaître une interface faite par une IA](#1-le-diagnostic)
2. [Les principes](#2-les-principes)
3. [Le système de design](#3-le-système-de-design)
4. [La mise en page](#4-la-mise-en-page)
5. [Les patterns d'UX](#5-les-patterns-dux)
6. [L'accessibilité](#6-laccessibilité)
7. [Les mots](#7-les-mots)
8. [La performance perçue](#8-la-performance-perçue)
9. [Les pièges techniques](#9-les-pièges-techniques)
10. [La méthode de travail](#10-la-méthode-de-travail)
11. [Vérifier](#11-vérifier)
12. [Sources](#12-sources)

---

## 0. Plan du dossier

```
unslop/
├── UNSLOP.md                     ← ce guide (le pourquoi et le comment, à lire en premier)
├── PROCESS-AGENTS.md             ← la marche à suivre en 5 modes (nettoyer, construire sans dériver, améliorer, créer, critiquer)
├── skill/unslop/SKILL.md         ← le même process en skill Claude Code
├── checklists/
│   ├── catalogue-des-tics.md     ← chaque tic : le repérer, pourquoi c'est un problème, quoi faire
│   ├── avant-livraison.md        ← la liste à cocher avant de livrer un écran ou une page
│   └── grille-de-critique.md     ← la notation écran par écran (avant / après)
├── prompts/prompts.md            ← prompts prêts à coller pour chaque phase
├── templates/
│   ├── maquette-ecrans.html      ← gabarit de maquette (téléphones et bureau côte à côte)
│   └── tokens-exemple.css / .swift  ← squelettes de jetons (valeurs neutres, à remplacer)
├── scripts/audit-slop.sh         ← audit en lecture seule d'un projet (web ou SwiftUI)
├── exemples/avant-apres.md       ← cas réels : ce qui n'allait pas, ce qu'on a fait, la leçon
└── sources/
    ├── INDEX.md                  ← quoi lire dans chaque source
    ├── skills/                   ← dépôts de skills design (impeccable, frontend-design, avoid-ai-design…)
    └── web/sources-web.md        ← références : guides de plateforme, accessibilité, livres, galeries
```

---

## 1. Le diagnostic

### 1.1 Pourquoi les interfaces générées se ressemblent toutes

Un modèle qui génère une interface sans direction prend **la moyenne** de ce qu'il a vu. Il refait donc les mêmes
choix d'une app à l'autre, quel que soit le sujet. Le problème n'est pas que ces choix soient laids : ils ne sont
**pas choisis**. Ils n'ont rien à voir avec le sujet, le public ou la tâche, et l'œil les reconnaît tout de suite.

Le skill `frontend-design` d'Anthropic décrit cinq « clusters » vers lesquels les interfaces générées convergent :

1. **Fond crème chaud** (vers `#F4F1EA`), grand titre à empattements contrasté, accent terracotta (vers `#D97757`).
2. **Fond presque noir** avec un seul accent vif, vert acide ou vermillon.
3. **Mise en page « journal »** : filets fins, rayon zéro, colonnes denses, partout.
4. **Le kit de cartes SaaS** : tout le contenu découpé en cartes arrondies identiques, le même rayon partout, la même
   ombre grise douce, des dégradés en décoration.
5. **L'habillage de gabarit**, présent quel que soit le sujet :
   - petite étiquette EN CAPITALES ESPACÉES au-dessus de chaque titre ;
   - méta en « A · B · C » ;
   - libellés « MOT — fragment » ;
   - police à chasse fixe pour les petites étiquettes ;
   - « → » ajouté aux boutons.

S'y ajoutent, relevés par la communauté (voir `sources/`) :
- le **violet / lavande / dégradé indigo-violet** (« the Purple Problem ») ;
- **Inter partout**, ou Space Grotesk pour « faire tech » ;
- les **rayons trop grands** (24 à 32 px sur une carte) et l'**ombre sous tout** ;
- les **emoji comme icônes** de structure, le **✨ « sparkles »** pour tout ce qui est « intelligent » ;
- les **trois cartes à icône** côte à côte (« Fast · Secure · Reliable ») ;
- le **hero** : gros titre centré, sous-titre gris, deux boutons, capture d'écran en perspective, dégradé flou derrière ;
- les **chiffres inventés** (« 10 000+ utilisateurs », « 99,9 % ») et les logos de clients factices ;
- les **barres de progression décoratives**, les **graphiques non interactifs** ;
- les **animations d'entrée** sur chaque bloc, le **survol qui fait grossir** chaque carte ;
- le **glassmorphism** et le flou en fond, sans raison ;
- les **badges « New » / « Beta » / « Pro »** semés partout.

### 1.2 Les signes propres au web

- Pages qui **tiennent toutes dans un conteneur de 1200 px centré**, avec les mêmes sections empilées (hero, logos,
  trois cartes, témoignages, prix, FAQ, pied de page).
- Classes Tailwind à rallonge copiées d'un exemple (`rounded-2xl shadow-xl bg-gradient-to-r from-indigo-500
  to-purple-600`).
- `outline: none` sur les éléments focusables : la navigation au clavier devient impossible.
- Des `div` cliquables au lieu de `button` et de `a` (pas de clavier, pas de lecteur d'écran, pas de clic du milieu).
- `transition: all`, `hover:scale-105` sur chaque carte.
- Hauteurs en `100vh` qui coupent le contenu sur mobile (barre d'adresse), largeurs fixes en px qui débordent.
- Formulaires sans `label`, placeholders utilisés comme libellés, validation qui ne dit pas quoi corriger.
- Tableaux de données transformés en grilles de cartes : on ne peut plus comparer ni trier.
- Mode sombre obtenu en inversant les couleurs, ou absent alors que le système est en sombre.

### 1.3 Les signes propres au mobile

- Barre d'onglets ou bouton retour **refaits à la main**, qui ignorent le retour par le bord, les zones sûres ou le
  paysage.
- Tailles de texte **en dur** : rien ne grandit avec la taille de texte du système.
- Cibles tactiles minuscules, contenu qui passe **sous** la barre d'onglets ou le clavier.
- Écrans qui empilent des cartes blanches sur fond gris là où la plateforme a des listes groupées.
- Aucun retour à l'appui (pas d'état pressé, pas d'haptique) ou de l'haptique partout.

### 1.4 Repérer vite : le script d'audit

```bash
bash ~/Desktop/unslop/scripts/audit-slop.sh /chemin/vers/le/projet > audit.txt
```

Le script ne modifie rien. Il compte, par famille : tailles de texte, espacements et rayons distincts, couleurs des
clusters, dégradés, ombres, cartes, ✨, « → », « — », capitales espacées, « A · B · C », polices par défaut, focus
supprimé, `div` cliquables, et pour iOS les écarts au natif. Il dit **où regarder**, pas quoi conclure : une ombre
sous une barre flottante est normale, cinquante ombres ne le sont pas.

Ensuite, **les captures d'écran tranchent** : on regarde chaque écran en vrai (navigateur aux bonnes largeurs,
simulateur) avant de juger. Voir `checklists/catalogue-des-tics.md`.

---

## 2. Les principes

### 2.1 La plateforme d'abord, la signature ensuite

> Tout ce que la plateforme sait faire (navigation, liens, boutons, champs, sélecteurs, listes, feuilles, menus,
> défilement) garde son comportement natif. La personnalité se concentre sur **ce que la plateforme ne dessine pas** :
> le contenu propre au produit, les chiffres, les graphiques, le concept, le ton.

- Pour une **app outil** (budget, tâches, réservation, back-office), la familiarité est une qualité : l'utilisateur
  doit faire confiance tout de suite, sans buter sur des contrôles « presque standard ».
- Sur le **web** : de vrais liens (`a`, clic du milieu, retour arrière qui marche), de vrais boutons, des URL qui
  reflètent l'état (filtres, onglets, pagination), le défilement natif, les champs natifs améliorés plutôt que
  remplacés.
- Sur le **mobile** : les gestes, les feuilles, le retour par le bord, les zones sûres, la taille de texte du
  système.
- Pour une **page vitrine** ou un produit grand public, plus d'expression est possible, mais elle doit venir du sujet.

Quand le porteur veut s'écarter du natif (une barre maison, une navigation originale), on **propose d'abord le
natif**, on explique ce qu'on perd, puis on respecte son choix en reprenant le comportement natif (tailles de cible,
gestes, accessibilité).

### 2.2 Une idée forte, tirée du sujet

Une identité ne vient pas d'une palette « tendance ». Elle vient d'**un détail que seul ce sujet a** : son unité, ses
instruments, son vocabulaire, son rythme.
- app de course : l'allure, le dénivelé, la météo du jour ;
- app de cuisine : la saison, le temps de repos, l'ordre des gestes ;
- outil de réservation : le créneau, l'affluence, la file d'attente ;
- site d'architecte : le plan, la coupe, la matière ;
- outil de support client : le temps d'attente, l'humeur du ticket.

Cette idée se voit **à un seul endroit fort** (un en-tête, un graphique, une manière de montrer les données), pas
partout. Elle doit être **utile** : elle aide à comprendre, pas seulement à décorer.

### 2.3 Une seule chose mémorable par écran, le reste silencieux

**Test du plissement d'yeux** : on floute la capture. Une seule chose doit ressortir, et c'est la bonne (le chiffre
qui compte, l'action principale, le titre de la page). Si trois blocs pèsent pareil, la hiérarchie est ratée. Les
leviers, dans l'ordre : la **taille**, la **graisse**, la **position**, l'**espace autour**, puis seulement la
**couleur**.

### 2.4 La couleur porte du sens, pas de la décoration

- **Une seule couleur d'action** (bouton principal, lien, sélection, focus).
- **Vert, rouge et orange réservés aux statuts** (succès, erreur, attention). Mis en décoration, ils perdent leur sens.
- **Jamais la couleur seule** pour dire quelque chose : un statut a aussi une icône ou un mot (daltonisme).
- Une couleur d'**ambiance** (marque, sujet) occupe **un endroit**, pas tout l'écran.
- Les neutres ne sont pas gris purs par défaut : on choisit leur température en fonction de la marque.

### 2.5 Moins de cartes, plus de structure

Une carte (fond, bord, rayon, ombre) dit « je suis un objet à part ». À utiliser **pour ce rôle**, pas pour tout :
- **listes** : lignes avec séparateurs, groupées par en-têtes (date, catégorie, statut) ;
- **données comparables** : un tableau, pas une grille de cartes ;
- **cartes** : seulement pour de vrais objets (un produit, un résumé, une enveloppe, un graphique) ;
- **jamais de cartes dans des cartes** ;
- les écarts de surface se font **par la teinte** et l'espace, l'ombre seulement pour ce qui **flotte** (menu,
  barre fixe, modale).

### 2.6 L'échelle est une loi

Une échelle par dimension (texte, espace, rayon, ombre, durée), utilisée partout. Un `padding: 14px` ou une taille
13 écrite à la main dans une page est une dette : la page suivante utilisera 15, et le rythme flotte. Tout passe par
des **jetons** (§3).

### 2.7 Le mouvement répond à une action

- **Oui** : un ressort à l'ouverture, un chiffre qui roule quand il change, un élément qui part d'où on l'a touché,
  une coche qui confirme, une liste qui se réordonne sans saut.
- **Non** : des fondus en cascade à l'apparition de chaque bloc, un survol qui fait grossir chaque carte, une
  animation qui retarde l'accès au contenu.
- **Toujours** respecter « Réduire les animations » (`prefers-reduced-motion`) : un fondu à la place du glissement.

### 2.8 Les mots sont du design

Voir §7. Une interface « IA » se reconnaît aussi à ses textes : verbes vagues, slogans, capitales décoratives, « → »,
« — », chiffres inventés.

### 2.9 Retenue

Avant de livrer, **enlever un accessoire** (une ombre, une couleur, un badge, une animation). Si l'écran ne perd rien,
il fallait l'enlever. Le skill `frontend-design` le dit ainsi : enlever plutôt qu'ajouter pour « faire riche ».

---

## 3. Le système de design

Squelettes : `templates/tokens-exemple.css` et `templates/tokens-exemple.swift` (valeurs neutres, **à remplacer** par
celles de la direction choisie).

### 3.1 Couleurs : des jetons sémantiques, clair et sombre

Nommer les couleurs **par rôle**, jamais par teinte :

| Jeton | Rôle |
| --- | --- |
| `bg` | fond de page / d'écran |
| `surface`, `surface-2` | blocs posés dessus (différenciés par la teinte) |
| `line` | séparateurs, bordures |
| `ink`, `ink-soft`, `ink-faint` | texte principal, secondaire, désactivé |
| `action`, `on-action` | la couleur d'action et le texte posé dessus |
| `positive`, `alert`, `warning`, `info` | statuts seulement |
| `focus` | anneau de focus (souvent = `action`) |
| `ambiance`, `ambiance-ink` | l'idée forte du sujet, à un seul endroit |

Règles :
- **Chaque jeton a sa valeur claire et sa valeur sombre.** Aucune couleur littérale dans un composant.
- **Le sombre est conçu, pas inversé** :
  - un fond pas tout à fait noir (le noir pur fatigue et fait « baver » le texte blanc, sauf choix OLED assumé) ;
  - des surfaces qui **s'éclaircissent** quand elles montent (l'élévation se lit par la clarté, pas par l'ombre) ;
  - une couleur d'action souvent plus claire ou plus chaude qu'en clair ;
  - vérifier qu'aucun élément ne devient **le plus lumineux de l'écran** par accident (une barre noire inversée en
    blanc, par exemple).
- Sur le web, trois états de thème : clair, sombre du système (`prefers-color-scheme`), choix explicite
  (`data-theme`), et `color-scheme` pour que les contrôles natifs suivent.
- **Contraste mesuré, pas estimé** (WCAG 2.2) : texte normal ≥ 4,5:1, grand texte (≥ 24 px, ou 18,7 px gras) ≥ 3:1,
  icônes et bordures porteuses de sens ≥ 3:1. Le gris clair sur blanc « élégant » échoue presque toujours.
- **OKLCH** (web) pour construire des palettes cohérentes : même luminosité perçue d'une teinte à l'autre, variations
  prévisibles. Utile pour une série de couleurs de catégories ou de graphiques.
- Une palette de **données** (graphiques, catégories) est distincte des statuts et reste lisible par les daltoniens
  (varier aussi la luminosité, pas seulement la teinte).

### 3.2 Typographie

- **Deux familles au plus** : une pour l'affichage (titres, grands chiffres), une pour le texte. Souvent une seule
  suffit. La police système est un excellent choix pour un outil.
- Éviter les polices « par défaut des IA » (Inter, Space Grotesk, une mono pour les étiquettes) **sauf choix
  argumenté**. Choisir une police pour ce qu'elle dit du sujet (chaleur, rigueur, artisanat, technique).
- La **police d'affichage seulement aux moments d'affichage** : jamais dans les boutons, les libellés, les cellules
  de tableau. Sinon tout crie.
- **Échelle de 5 à 7 crans** (par exemple 13, 15, 17, 20, 24, 32, 40 sur mobile), ratio constant. Sur le web, en
  `rem`, avec `clamp()` pour les grands crans seulement.
- **Longueur de ligne** : 45 à 75 caractères pour un texte courant (`max-width: 65ch`). Interligne 1,4 à 1,6 pour le
  texte, 1,1 à 1,25 pour les titres.
- **Respecter la taille choisie par l'utilisateur** : Dynamic Type sur iOS, tailles en `sp` sur Android, `rem` et
  zoom à 200 % sur le web. Tester jusqu'aux plus grandes tailles : la mise en page doit **passer sur plusieurs
  lignes**, jamais tronquer.
- **Chiffres tabulaires** pour tout chiffre aligné (`font-variant-numeric: tabular-nums`, `.monospacedDigit()`).
- **Formatage de la langue** pour les nombres, les dates et les devises (`Intl.NumberFormat`, `FormatStyle`) : espace
  fine insécable entre les milliers en français, vrai signe moins (U+2212), symbole monétaire à sa place.
- Titres : `text-wrap: balance` sur le web pour éviter le mot orphelin ; corps : `text-wrap: pretty`.
- Chargement des polices web : `font-display: swap`, sous-ensemble des glyphes, préchargement de la police principale,
  et une **pile de secours** proche en métrique (sinon la page saute au chargement).

### 3.3 Espacements

- **Grille de 4** (4, 8, 12, 16, 20, 24, 32, 40, 48, 64). Marge d'écran mobile 16 à 20.
- **Proximité** : l'espace entre éléments liés est plus petit que l'espace entre groupes. C'est le premier outil de
  hiérarchie, avant les bordures et les cartes.
- **Espace intérieur > espace entre** : un bouton a plus d'air dedans que d'écart avec son voisin.
- Sur le web, `gap` dans flex et grid plutôt que des marges sur chaque enfant (les marges s'additionnent ou
  s'annulent sans prévenir).

### 3.4 Rayons et élévation

- **Trois rayons au plus** : petit (champs, puces), moyen (blocs, boutons), grand (feuilles, modales), plus le cercle
  pour les pastilles.
- **Rayons concentriques** : un élément imbriqué prend le rayon du parent moins la marge.
- Les rayons à 24-32 px sur des cartes ordinaires sont un tic. Une feuille très arrondie peut être un choix
  d'identité assumé : c'est la répétition sans raison qui trahit.
- **Ombres** : une échelle de 2 ou 3 niveaux, réservée à ce qui flotte (menu, popover, barre fixe, modale). Une ombre
  réaliste est fine et colorée par le fond, pas un halo gris flou.
- Sur iOS, `style: .continuous` pour des coins sans cassure.

### 3.5 Icônes

- **Une seule famille**, graisse assortie au texte voisin, taille alignée sur la hauteur des lettres (SF Symbols,
  Material Symbols, Lucide, Phosphor…).
- **Jamais de caractère comme icône** : ▾, ›, →, ✕, ☰ deviennent de vraies icônes (rendu, alignement et accessibilité
  justes).
- **Emoji** : seulement s'ils portent un sens choisi par l'utilisateur (une catégorie qu'il a nommée, une réaction).
  Jamais comme icônes de structure.
- **Pas de ✨** pour « intelligent ». Une suggestion se dit avec des mots (« suggérée », « comme d'habitude »).
- Une icône seule a un **nom accessible** (`aria-label`, `accessibilityLabel`) et, si son sens n'est pas évident, un
  libellé visible.

### 3.6 Mouvement

- **Durées** : 100 à 150 ms pour un retour immédiat (survol, appui), 200 à 300 ms pour une transition, 300 à 500 ms
  pour une entrée de grand élément. Au-delà, ça traîne.
- **Courbes** : sortie rapide et arrivée douce (`ease-out`) pour ce qui entre, l'inverse pour ce qui sort ; des
  **ressorts** pour ce qu'on manipule au doigt (ils se laissent interrompre).
- Animer `transform` et `opacity` (pas `width`, `top` ou `height`, qui recalculent la mise en page).
- **Interruptible** : une animation en cours se laisse rattraper par le geste suivant.
- Repères de ressort (réponse / amortissement) : bascule 0,25 / 0,8 ; feuille 0,35 / 0,75 ; ouverture 0,4 / 0,7 ;
  célébration 0,5 / 0,5.
- **Haptique** (mobile) : seulement aux décisions (enregistrer, valider, supprimer, cran d'un sélecteur). Jamais au
  défilement.

### 3.7 Le design system vit dans le code

- Un seul fichier de jetons, des **composants de base** (bouton, champ, ligne, en-tête, puce, modale, état vide,
  icône) et aucune valeur littérale dans les pages.
- **Garde-fous automatiques** : un linter ou un test qui refuse une couleur, une taille ou un rayon littéral ; un test
  de contraste des paires de jetons ; un test de traduction complète.
- Une section « Design » dans le `CLAUDE.md` / `AGENTS.md` du projet : règles, composants, pièges. C'est ce qui
  empêche le prochain agent de revenir aux choix par défaut.

---

## 4. La mise en page

### 4.1 Mobile

- **Zones sûres** respectées (encoche, barre d'accueil, barres système), contenu jamais **sous** une barre fixe ou le
  clavier.
- **Cibles tactiles** ≥ 44 × 44 pt (iOS), 48 × 48 dp (Android), et de l'espace entre deux cibles.
- **Zone du pouce** : l'action principale en bas ou à portée, les actions destructrices loin d'elle.
- **Une colonne**, des listes groupées, des feuilles qui montent du bas pour les tâches courtes, des écrans poussés
  pour les détails.
- **Paysage, tablette, pliables** : la mise en page s'adapte (deux colonnes, barre latérale), elle ne s'étire pas.

### 4.2 Web

- **Mobile d'abord**, puis élargir. Points de rupture tirés **du contenu** (là où la ligne devient trop longue ou la
  grille trop serrée), pas des tailles d'appareils.
- **Container queries** pour les composants qui vivent dans des colonnes de largeurs différentes.
- **Largeur de lecture** limitée pour le texte ; les tableaux et tableaux de bord peuvent occuper toute la largeur.
- `min-height: 100dvh` plutôt que `100vh` (barre d'adresse mobile).
- **Pas de défilement horizontal** de la page à 320 px de large, sauf dans un conteneur prévu (tableau, carrousel).
- Une **grille** (12 colonnes, ou des colonnes définies par le contenu) pour aligner les blocs d'une page à l'autre.
- **Densité** : un outil métier (back-office, tableau de bord) peut être dense ; une page vitrine respire. Proposer un
  réglage de densité si les usages divergent.

### 4.3 Navigation

- **Où suis-je, où puis-je aller, comment revenir** doivent être évidents sur chaque écran.
- Mobile : 3 à 5 onglets au plus ; au-delà, un écran « Plus » organisé en **liste groupée**, pas une grille de tuiles
  identiques.
- Web : navigation principale visible sur grand écran, menu repliable sur petit ; fil d'Ariane dans les hiérarchies
  profondes ; l'élément actif marqué (pas seulement par la couleur).
- Les **URL** portent l'état (page, filtres, onglet, recherche) : on peut partager, recharger, revenir.

---

## 5. Les patterns d'UX

### 5.1 Découper selon l'ordre dans lequel l'utilisateur pense

Un écran qui veut tout montrer à la fois finit en petites zones qui défilent, en boutons qui se recouvrent et en
avertissements cachés. Découper la tâche **dans l'ordre mental de l'utilisateur** (« combien ? » puis « pour quoi ? »,
« où ? » puis « quand ? ») en étapes courtes, chacune avec une seule question. Garder un raccourci pour les
habitués (reprendre une saisie fréquente directement à la dernière étape).

### 5.2 Formulaires

- **Un libellé visible au-dessus** de chaque champ ; le placeholder n'est qu'un exemple, jamais le libellé.
- **Le bon type de champ** : `type="email"`, `inputmode="decimal"`, `autocomplete`, clavier numérique pour un montant,
  sélecteur de date natif.
- **Moins de champs** : chaque champ coûte. Valeurs par défaut intelligentes, champs facultatifs marqués comme tels
  (ou retirés).
- **Validation** : à la sortie du champ ou à l'envoi, jamais à chaque frappe pour signaler une erreur. Le message dit
  **quoi faire** (« Le code postal a 5 chiffres »), placé **sous le champ**, relié au champ (`aria-describedby`).
  Le focus va à la première erreur.
- **Le bouton dit ce qu'il fait** et où ça va (« Créer le compte », « Enregistrer dans Courses »).
- Ne jamais **effacer la saisie** après une erreur. Sauvegarder le brouillon des longs formulaires.
- **Désactiver le bouton** jusqu'à ce que le formulaire soit valide est souvent pire que de laisser envoyer et
  d'expliquer : l'utilisateur ne sait pas ce qui manque.

### 5.3 Listes, tableaux, recherche, filtres

- **Listes** : groupées par en-têtes utiles (date, statut), une information principale par ligne, le secondaire en
  plus petit et plus gris, les montants alignés à droite en chiffres tabulaires.
- **Tableaux** : en-têtes collants, tri par colonne, colonnes numériques alignées à droite, lignes cliquables avec un
  vrai lien, sur mobile une vue adaptée (lignes empilées) plutôt qu'un tableau écrasé.
- **Recherche** : visible quand elle est la tâche principale, tolérante (accents, fautes), résultats pendant la
  frappe avec un petit délai, et un état « aucun résultat » qui propose quoi faire.
- **Filtres** : appliqués et visibles sous forme de puces retirables, nombre de résultats affiché, « Tout effacer ».
- **Gros volumes** : pagination ou chargement progressif ; la position est gardée au retour.

### 5.4 Tableaux de bord et données

- Commencer par **la question de l'utilisateur** (« est-ce que ça va ? », « qu'est-ce qui a changé ? »), pas par les
  données disponibles.
- **Un chiffre avec son contexte** : comparaison (au mois dernier, à l'objectif), tendance, rythme. « 80 % du budget »
  ne dit rien sans savoir quel jour du mois on est.
- **Le graphique est l'interface** : on le touche ou on le survole pour lire une valeur, il ne sert pas de décor.
- Le bon graphique : barres pour comparer, ligne pour une évolution, une seule donnée par couleur, axes et unités
  lisibles, pas de 3D ni de camembert à 9 parts.
- Pas de **barres de progression décoratives** : une jauge doit répondre à une question.

### 5.5 Les états : vide, chargement, erreur, succès

Chaque écran a ses états, conçus comme des écrans à part entière :
- **Vide** : ce qui apparaîtra ici, et **le bouton pour commencer** (« Aucune facture. Importer un relevé »). Pas
  d'illustration générique géante.
- **Premier usage** : des données d'exemple ou un guide court, retirables.
- **Chargement** : un squelette qui a la forme du contenu (pas un spinner plein écran), au-delà de 300 ms seulement ;
  au-delà de 10 s, dire ce qui se passe.
- **Erreur** : ce qui s'est passé, en mots simples, et **quoi faire** (réessayer, corriger, contacter). Garder ce que
  l'utilisateur a saisi.
- **Hors ligne** : ce qui marche encore, ce qui attend.
- **Succès** : discret (un retour sur place, un toast court), sauf pour un vrai moment (un objectif atteint).
- **Désactivé** : on comprend **pourquoi** (texte d'aide ou info-bulle).

### 5.6 Confirmations, annulation, actions destructrices

- Préférer **l'annulation après coup** (« Supprimé. Annuler ») à la confirmation avant, pour les actions courantes.
- Une confirmation est réservée à l'**irréversible** ; elle nomme la chose et la conséquence (« Supprimer le compte
  Épargne et ses 42 opérations ? ») et le bouton reprend le verbe (« Supprimer le compte », pas « OK »).
- L'action destructrice est en rouge, éloignée de l'action principale, jamais par défaut.

### 5.7 Modales, feuilles, pages

- **Modale / feuille** : une tâche courte qui ne fait pas perdre le contexte. Elle se ferme par Échap, un geste ou
  un bouton visible ; le focus y est piégé puis rendu à l'élément d'origine.
- **Page** : tout ce qui est long, partageable ou qui mérite une URL.
- Jamais de modale sur une modale. Jamais une modale à l'ouverture de l'app « pour présenter les nouveautés » à chaque
  fois.

### 5.8 Notifications, toasts, aide

- Un **toast** pour confirmer, pas pour une erreur à corriger (elle va à côté de ce qui est faux).
- Les **notifications** sont utiles, réglables, et jamais du marketing déguisé.
- L'**aide** est là où l'on bloque : un « ? » à côté d'un graphique qui s'explique en une animation vaut mieux qu'un
  centre d'aide.
- **Suggestions automatiques** : toujours avec leur pourquoi (« Rangée dans Courses comme d'habitude ») et
  **corrigeables**. Ce qui est appris doit pouvoir être modifié ou désactivé : une automatisation qu'on ne peut pas
  corriger détruit la confiance.

### 5.9 Réglages

- Peu de réglages, avec de **bons défauts**. Chaque option se demande « qui en a besoin ? ».
- Groupés par thème, avec un **aperçu visuel** pour ce qui change l'apparence.
- Effet immédiat, sans bouton « Enregistrer » quand c'est possible.

### 5.10 Pages vitrines (landing pages)

- Au-dessus de la ligne de flottaison, à 1280 × 800 et sur mobile : **ce que c'est, pour qui, et l'action**, en
  peu de mots.
- **Aucun chiffre, témoignage ou logo inventé.** Montrer le vrai produit (vraies captures), pas une maquette 3D
  floutée.
- Une structure tirée du produit, pas la séquence obligée hero / logos / trois cartes / témoignages / prix / FAQ.
- Un seul appel à l'action principal, répété, toujours le même verbe.
- Voir `sources/skills/hallmark/` pour un plancher détaillé des pages vitrines.

### 5.11 Onboarding

- Montrer la valeur **avant** de demander un compte quand c'est possible.
- Demander une permission **au moment où elle sert**, avec la raison (« Pour vous prévenir quand une facture
  arrive »), jamais toutes au lancement.
- Peu d'écrans, passables, et repris si on quitte.

### 5.12 Toutes les surfaces

Une refonte qui oublie une surface (tablette, bureau, widgets, montre, e-mails transactionnels, page d'erreur 404,
écran de connexion) laisse une partie du produit avec l'ancienne patte. Les lister en phase 0 et les traiter.

---

## 6. L'accessibilité

Ce n'est pas une option : c'est aussi la meilleure liste de qualité qui existe. Cible : **WCAG 2.2 niveau AA**.

- **Contraste** : voir §3.1. Ne jamais compter sur la couleur seule.
- **Clavier** (web) : tout se fait au clavier, dans un ordre logique ; **focus toujours visible** (`:focus-visible`,
  jamais `outline: none` sans remplacement) ; lien d'évitement « Aller au contenu ».
- **Sémantique** : `button` pour une action, `a` pour aller quelque part, titres `h1`–`h6` dans l'ordre, `label` pour
  chaque champ, `main`, `nav`, listes en `ul`. ARIA seulement pour ce que le HTML ne sait pas dire.
- **Lecteur d'écran** : chaque contrôle a un nom ; les images ont un `alt` utile (ou vide si décoratives) ; les
  groupes se lisent d'un bloc (« Courses, 87 euros restants sur 400 ») ; les changements importants sont annoncés
  (`aria-live`).
- **Cibles** : ≥ 24 × 24 px sur le web (WCAG 2.2), ≥ 44 pt sur mobile.
- **Taille de texte et zoom** : contenu utilisable à 200 % de zoom et aux plus grandes tailles du système, sans
  défilement horizontal ni texte coupé.
- **Mouvement** : `prefers-reduced-motion` respecté ; rien ne clignote plus de 3 fois par seconde ; une animation
  automatique de plus de 5 s peut être mise en pause.
- **Temps** : pas de délai imposé sans moyen de le prolonger.
- **Formulaires** : erreurs décrites en texte, reliées au champ ; `autocomplete` pour les données personnelles.
- **Tester pour de vrai** : VoiceOver / TalkBack / NVDA, navigation au clavier seul, zoom à 200 %, mode sombre, et un
  outil automatique (axe, Lighthouse) qui n'attrape qu'environ un tiers des problèmes.

---

## 7. Les mots

| À éviter (tic d'IA ou flou) | À faire |
| --- | --- |
| « Submit », « Valider », « OK », « Envoyer » | le verbe exact et l'objet : « Créer le projet », « Enregistrer dans Courses » |
| Petite étiquette en CAPITALES au-dessus d'un titre qui dit la même chose | un seul titre |
| « Paramètres → Profil », « Transfert — Compte » | « Paramètres, puis Profil », « vers le compte », ou une vraie icône |
| Slogans dans un outil (« Supercharge your workflow ») | dire ce que fait la chose |
| Jargon maison inventé | les mots des apps que les gens connaissent déjà |
| « Oops! Something went wrong » | ce qui s'est passé et quoi faire : « Le paiement n'est pas passé. Vérifiez la date d'expiration de la carte. » |
| Une erreur qui s'excuse ou qui blâme | une erreur qui guide |
| État vide « Rien ici » | « Aucune facture ce mois-ci. » + bouton « Ajouter une facture » |
| Titre et sous-titre identiques | un sous-titre qui apprend quelque chose |
| Chiffres et témoignages inventés | des faits vérifiables, ou rien |
| « Click here », « En savoir plus » | un lien qui dit où il mène : « Lire les conditions de remboursement » |

Règles :
- **Un mot par concept**, le même de bout en bout (pas « supprimer » ici et « effacer » là). Tenir un **glossaire**.
- **Phrases courtes**, le plus important au début, voix active, deuxième personne ou impersonnel, mais constant.
- **Majuscule seulement en début de phrase** (pas de Title Case en français, pas de capitales décoratives).
- **Typographie de la langue** : en français, guillemets « », apostrophe ’, espaces insécables avant « : ; ? ! € % »,
  abréviations usuelles des mois (« janv., févr., avr. ») tirées du système plutôt que tronquées à la main.
- **Pas de « → », de « — » décoratif, de ✨, de points d'exclamation en série.**
- **Nombres** : formatés par la langue, unités claires, arrondis honnêtes (jamais arrondir un montant affiché comme
  exact).
- **Traduction** : chaque texte visible passe par le catalogue de traduction ; prévoir des textes 30 % plus longs
  (allemand, français) sans casser la mise en page. Un test qui échoue si une chaîne manque de traduction vaut de l'or.

---

## 8. La performance perçue

Une interface lente paraît mal faite, quelle que soit sa beauté.
- **Web Vitals** : affichage du contenu principal (LCP) < 2,5 s, réponse à une interaction (INP) < 200 ms, aucun saut
  de mise en page (CLS < 0,1).
- **Réserver la place** des images, des publicités, des polices et du contenu chargé ensuite (`width`/`height`,
  `aspect-ratio`) : rien ne doit sauter.
- **Interface optimiste** : l'action se voit tout de suite, l'enregistrement suit ; en cas d'échec, on le dit et on
  propose de réessayer.
- **Squelettes** plutôt que spinners, **précharger** l'étape suivante probable, **garder** les données déjà
  affichées pendant un rafraîchissement.
- Images au bon format et à la bonne taille (`srcset`, AVIF/WebP), chargement différé hors écran.
- Sur mobile : 60 images/s au défilement, pas de calcul lourd pendant une animation, listes longues paresseuses.
- **Tester sur un appareil moyen**, pas seulement sur une machine de développement.

---

## 9. Les pièges techniques

Des pièges réels rencontrés pendant des refontes. Chacun a coûté du temps.

### 9.1 Web

- **`outline: none`** retiré « parce que c'est moche » : la navigation au clavier disparaît. Utiliser
  `:focus-visible` avec un anneau conçu.
- **`z-index` en escalade** (9999, 99999) : définir une échelle de couches (contenu, barre collante, menu, modale,
  toast).
- **`position: sticky` qui ne colle pas** : un parent avec `overflow: hidden` ou `auto` le casse.
- **`100vh` sur mobile** : contenu coupé par la barre d'adresse. `100dvh` ou `min-height`.
- **Polices qui font sauter la page** : pile de secours proche, `size-adjust`, préchargement.
- **Thème sombre qui clignote** au chargement : appliquer le thème avant le premier rendu (script en tête ou
  `color-scheme`), pas après l'hydratation.
- **Hydratation** (SSR) : une date ou un nombre formaté différemment côté serveur et côté client provoque une erreur
  ou un saut ; formater avec la même langue et le même fuseau.
- **Clic sur une `div`** : pas de clavier ni de lecteur d'écran. Un `button`.
- **Tailwind** : les classes arbitraires (`text-[13px]`, `p-[14px]`) contournent l'échelle. Configurer le thème et
  interdire l'arbitraire.
- **Animations** de `height`/`top` : saccades. Animer `transform`/`opacity`, ou `grid-template-rows` pour un
  dépliement.

### 9.2 Mobile (exemples SwiftUI, la logique vaut ailleurs)

- **Faire défiler une bande horizontale fait aussi défiler la liste parente** (`ScrollViewReader.scrollTo` agit sur
  tous les conteneurs). Utiliser une position de défilement propre à la bande (`scrollPosition(id:)`).
- **Un en-tête collant qui « devine » sa position de repos** se trompe pendant les animations de marges. Lire le vrai
  décalage de défilement (`onScrollGeometryChange`) et l'arrondir.
- **Écrire un état à chaque mesure de géométrie** peut provoquer une boucle de mise en page infinie (écran figé, CPU
  à 100 %). N'écrire que si la valeur change.
- **Un rayon plus grand que la moitié de la hauteur est réduit** : un arrondi dessiné dans un élément trop bas sort
  plus petit que prévu.
- **Le contenu qui défile déborde de sa forme arrondie** sans découpe explicite.
- **Un indicateur d'état qui réserve sa place sur chaque ligne** désaligne les montants : le poser en surimpression
  (coin d'une pastille).
- **Reconstruire toute la vue pour changer de thème** remet le défilement à zéro : restaurer la position ensuite.
- **Préférences locales dans un formulaire** qui ne redessinent pas l'aperçu : passer par un état local synchronisé.
- **Tests d'interface cassés après une refonte** : les corriger révèle souvent de **vraies régressions** (une
  fonction qui a disparu de l'écran).

### 9.3 Partout

- **Une valeur affichée qui change pendant une refonte de style est un bug.** La refonte touche la forme, jamais les
  calculs.
- **Les captures avec de vraies données** finissent dans un dépôt, un ticket, un commit : n'utiliser que des données
  fictives réalistes.
- **Avant de restructurer un gros fichier**, vérifier l'équilibre des accolades et balises : une accolade en trop
  peut en compenser une manquante plus haut.

---

## 10. La méthode de travail

Ce qui suit s'applique en entier pour nettoyer un produit généré ou en créer un (modes 1 et 4). Pour construire dans
un projet existant ou l'améliorer (modes 2 et 3), on garde le même esprit à l'échelle de la tâche : voir avant de
juger, s'appuyer sur l'existant, proposer en images ce qui est nouveau, faire valider ce qui touche l'identité,
vérifier en capture.

### 10.1 Analyser avant de toucher

Le premier livrable est **un compte rendu sans une ligne de code** :
- verdict en une phrase ;
- captures de tous les écrans ;
- tics relevés avec leur **preuve** (nombre d'occurrences, valeurs exactes, capture) et leur gravité ;
- problèmes d'UX (chevauchements, hiérarchie plate, états oubliés, textes vagues) ;
- **ce qui est bon et qu'on garde** (un audit qui ne garde rien n'est pas crédible) ;
- chantiers proposés, dans l'ordre ;
- **questions au porteur**.

### 10.2 Montrer plusieurs pistes, côte à côte

Les décisions de design se prennent sur des **images**, pas sur des descriptions :
- au moins **3 directions** appliquées au **même** écran clé : une proche du natif (la plus sûre), une qui assainit
  l'existant, une tirée de l'idée forte du sujet ;
- les composants qui changent le plus en 3 à 6 variantes (ligne de liste, en-tête, navigation, bouton) ;
- en HTML (`templates/maquette-ecrans.html`), avec des données fictives réalistes, à taille réelle ;
- le porteur commente ; le tour suivant **combine** ce qu'il a aimé dans chaque piste.

### 10.3 Faire valider ce qui change l'identité

Toute décision qui touche l'identité (palette, police, navigation, ton, emoji) est **proposée, expliquée en une
phrase, puis attendue**. Elle est consignée dans un journal de décisions (`docs/DECISIONS.md`) qui prime sur les
règles générales. Un porteur peut légitimement garder un « tic » (des emoji, une police d'affichage, une barre
maison) : c'est alors un choix assumé, pas un défaut.

### 10.4 Maquette avant chaque nouveauté visible

Pour tout nouveau pattern (un écran découpé en étapes, une aide animée, un nouveau réglage visible) :
1. une page HTML (écrans côte à côte, cliquable si utile, avec les états vide / rempli / erreur) ;
2. la validation ;
3. le code.

Vingt minutes de maquette évitent de coder la mauvaise chose.

### 10.5 Une boucle courte avec de vrais retours

1. Un build de test (préproduction, TestFlight, lien de prévisualisation).
2. Le porteur utilise le produit **avec ses vraies données, sur son appareil**. C'est là qu'apparaissent les vrais
   défauts : textes trop longs, chevauchements, bugs de défilement, lenteurs.
3. Les retours (captures annotées) arrivent dans un dossier **ignoré par git** ; on les extrait hors du dépôt.
4. Chaque retour est suivi (écran, remarque résumée **sans donnée personnelle**, type, ce qu'on fait, statut, build).
5. Un bug se corrige ; une idée qui change une décision se **propose** avant d'être codée.
6. Build suivant, et on boucle.

---

## 11. Vérifier

1. **Captures** de chaque écran touché : clair et sombre, plus grande taille de texte, et pour le web 320, 768, 1280
   et 1920 px de large ; pour le mobile, petit et grand téléphone, tablette. Avec un **scénario de données fictives
   fixe**, pour comparer d'un build à l'autre.
2. **Pendant le défilement** et **pendant les interactions** (menus ouverts, erreurs affichées, clavier ouvert).
3. **Tests** unitaires et d'interface ; tests d'accessibilité automatiques ; mesure des performances.
4. **Clavier seul et lecteur d'écran** sur les parcours principaux.
5. **Grille de critique** (`checklists/grille-de-critique.md`) avant et après.
6. **Liste avant livraison** (`checklists/avant-livraison.md`).
7. **La question finale** : *quelqu'un pourrait-il dire sans hésiter qu'une IA a fait cet écran ?* Si oui, ce n'est
   pas fini.

---

## 12. Sources

Le détail est dans `sources/INDEX.md` et `sources/web/sources-web.md`. Les plus utiles :

- **impeccable** (Paul Bakaus) : critique notée, plancher de qualité, passes par dimension (typo, mise en page,
  couleur, mouvement, finition), modes « Operate » (outils) et vitrine, audit natif.
- **frontend-design** (Anthropic) : les cinq clusters, le plan en deux passes (jetons, revue contre le sujet, puis
  code), la retenue.
- **avoid-ai-design** et **design-taste** : catalogues des tics avec détection et correction.
- **taste-skill** : correcteur de biais (palettes, rayons, cartes à éviter par défaut).
- **hallmark** : le plancher des pages vitrines.
- **Jakub Krehel** (better-typography, better-colors, better-layout, better-accessibility, better-writing) : des
  valeurs mesurables par dimension.
- **Emil Kowalski** : quand et comment animer.
- **ui-ux-pro-max** : une bonne liste de vérification, mais ses recommandations de style par secteur sont souvent
  le look générique à fuir.
- **Guides de plateforme** : Apple Human Interface Guidelines, Material Design 3, WCAG 2.2, MDN, web.dev.
- **Livres et références** : *Refactoring UI*, *Don't Make Me Think*, *Laws of UX*, Nielsen Norman Group, Baymard
  (formulaires et e-commerce), GOV.UK Design System (formulaires et mots).
