# Moni : compte rendu UI/UX (5 nov. 2026)

> Ce que j'ai lu, ce que je constate sur l'app, ce que je propose. **Aucune ligne de l'app n'a été modifiée.**
> Le dossier `UIUX/` contient :
> - `captures-actuelles/` : tous les écrans de l'app aujourd'hui, en scénario fictif ;
> - `references/regles-design-ios.md` : mes règles de travail ;
> - `references/sources-web.md` : toutes les sources ;
> - `sources/` : 6 dépôts de skills design clonés, environ 220 Mo, ignorés par git.

---

## 1. Le verdict en une phrase

Tu as raison : Moni ressemble à **une maquette Dribbble rendue en SwiftUI**, pas à une app iOS de 2027.
- Les couleurs ne sont pas en cause, ni le soin : les textes, l'accessibilité et le mode sombre sont sérieux.
- La cause est **l'ossature**. Tout est une carte blanche arrondie à 24 posée sur un fond crème. La barre d'onglets
  est une barre maison. Chaque écran empile des blocs du même gabarit.
- Ce sont précisément les marqueurs que les catalogues « anti-IA » décrivent.

---

## 2. Ce que j'ai étudié

**Les skills GitHub** (détails dans `references/sources-web.md`) :
- **ui-ux-pro-max** (celui que tu citais) : utile comme liste de vérification, mais très orienté web. Pour une app de
  budget, il recommande « glassmorphism + mode sombre OLED », c'est-à-dire exactement le look générique à fuir.
  Je n'ai pas lancé ses scripts : la sécurité a bloqué l'exécution de code tiers, j'ai donc lu ses données.
- **impeccable** (Paul Bakaus, le plus suivi) : de loin le plus utile pour nous. Il a une référence **iOS**
  dédiée et un mode « Operate » pour les apps outils, avec une méthode de critique notée.
- **taste-skill**, **design-taste**, **avoid-ai-design** : catalogues des « tics » qui trahissent une interface
  générée.
- **frontend-design** (Anthropic) : la liste officielle des 5 looks vers lesquels l'IA converge.

**Apple 2026-2027** :
- **iOS 27** (WWDC 26) : le Liquid Glass est affiné. Bords plus nets, réglage de transparence pour l'utilisateur, et
  **impossible de le désactiver** avec Xcode 27. On compile déjà avec Xcode 27.2.
- La barre d'onglets accepte un onglet **« prominent »** (notre « + » central en version native) et devient une barre
  latérale en paysage.
- **iPhone Duo** : l'iPhone pliable, en vente depuis le 23 octobre. Sur l'écran extérieur, les barres système passent
  **à la verticale sur le bord droit**. Notre barre maison ne le fera pas.

**Références de finance** :
- **Copilot Money** (Editor's Choice, mis en avant par Apple pour Swift Charts) : « It's all native; we just tweak
  it a lot. » Les graphiques sont la surface d'interaction principale, et la couleur est réservée aux données.
- **Flighty** (Apple Design Award) : l'écran change selon le moment, une ligne par information, la couleur d'état
  porte le sens.

**Tendances 2026-2027** : je n'ai trouvé aucune prévision sérieuse pour 2027. Les articles « trends » sont des
billets d'agences. Le signal net est la **lassitude du visuel généré**, avec un retour du précis et de l'humain. Sur
iPhone, la boussole 2027, c'est Apple (iOS 27, Duo) et les apps primées.

---

## 3. Ce que je constate sur Moni

### 3.1 Les marqueurs « fait par une IA », preuves à l'appui

| Marqueur (catalogues) | Chez Moni | Gravité |
| --- | --- | --- |
| **Fond crème ~#F4F1EA** : 1er des 5 clusters IA listés par Anthropic | fond `#F4F2EC`, presque la valeur citée | forte |
| **Accent violet/lavande** (« the Purple Problem », « Lila rule ») | lavande `#E3DDFB` / `#6B5FCF` partout, dont les barres | forte |
| **Dégradé indigo → violet** : le marqueur n° 1 | écran **Bilan** : dégradé violet plein écran | forte |
| **Petit libellé en CAPITALES espacées au-dessus d'un titre** | Bilan : « VOTRE BILAN » au-dessus de « Votre novembre » | forte |
| **Cartes identiques partout** (« SaaS card kit ») | **123** `moniCard` ; Accueil, Budget, Analyse, Abonnements = piles de cartes blanches | forte |
| **Rayons trop grands** (cartes à 24-32 = marqueur IA ; la norme est 12-16) | cartes 24, lignes 20, plus 8 autres rayons ad hoc (8 à 18) | moyenne |
| **Inter partout, police d'affichage en extra-gras** | Inter + Gabarito *heavy* jusque dans les libellés et montants de lignes | moyenne |
| **Barres de progression avec piste** en guise de contenu | sur l'Accueil, le Budget, la règle 50/30/20, les épargnes | moyenne |
| **Emoji comme icônes** | catégories (F5) ; et quand il n'y en a pas, une pastille **« D »** (Dépense) répétée sur chaque ligne, qui n'apporte rien | moyenne |
| **Icône ✨ « sparkles » pour l'analyse** | carte « Analyse de novembre » : le symbole de l'IA par excellence | faible mais très visible |
| **Pastilles de statut colorées** par réflexe | légende du calendrier, barres rouges | faible |
| Chaînes « A · B · C » | « Courses · 25 nov. », « 2 · 150,40 € » : acceptable pour les lignes, à doser ailleurs | faible |

### 3.2 Ce qui n'est pas « iOS 2027 »

1. **Barre d'onglets maison** : capsule noire, disque blanc, « + » qui déborde.
   - Elle ignore le Liquid Glass d'iOS 26/27 : partout ailleurs, l'iPhone affiche du verre.
   - Elle ne se replie pas au défilement et ne s'adapte ni au Duo ni au paysage.
   - **Le contenu passe dessous** sans traitement de bord : sur l'Accueil, « Prochaines échéances » est coupé par la
     barre.
   - En sombre, elle **s'inverse en blanc** et devient l'élément le plus lumineux de l'écran.
2. **Feuilles avec bouton retour maison** (un rond avec chevron, Abonnements, Calendrier) au lieu de la barre de
   navigation système. Il n'y a pas de grands titres qui se replient.
3. **Tailles de texte en dur.** On a 20 tailles différentes (9, 10, 11… 48). Les plus fréquentes sont 13 pt (130
   fois) et 14 pt (94 fois). La norme iOS est 17 pt pour le corps, et l'échelle prévue en compte 7. Le Dynamic Type
   fonctionne (`relativeTo`), mais l'échelle n'est pas tenue.
4. **Espacements sans grille** : 15 valeurs différentes (1, 2, 3, 5, 6, 9, 14, 18…). Le rythme visuel flotte d'un écran
   à l'autre.
5. **Densité faible.** Abonnements montre 3,5 éléments par écran : chaque ligne est une carte avec deux boutons, et
   le bouton secondaire passe sur deux lignes. Une liste groupée native en montrerait 8.
6. **Graphiques décoratifs.**
   - On a 5 `Chart` seulement, sans sélection au doigt.
   - L'essentiel des chiffres passe par des barres maison.
   - Copilot fait l'inverse : le graphique *est* l'interface.
7. **Mouvement.**
   - Atouts : 70 appels haptiques, des chiffres qui roulent, « Réduire les animations » respecté.
   - Manques : 0 `sensoryFeedback` déclaratif, 0 transition « zoom » qui fait naître une feuille de son bouton,
     2 `symbolEffect`, 0 verre.
8. **Saisie : des couches qui se chevauchent** (`captures-actuelles/Saisie.png`, clavier ouvert).
   - Le bouton « Enregistrer » flotte par-dessus les catégories : « Cadeaux » et « + Nouvelle » sont coupés.
   - La barre de calcul (+ − × ÷ = OK) recouvre à son tour « Enregistrer » et « Répartir sur plusieurs
     catégories ».
   - C'est l'écran le plus utilisé de l'app. Il faut le corriger en priorité, même sans refonte.
9. **Plus : la grille de tuiles identiques** (`captures-actuelles/Plus.png`). On y trouve 11 cartes icône + mot de
   même taille : c'est le motif « trois cartes à icône » que tous les catalogues classent parmi les marqueurs IA
   les plus forts. Une liste groupée native, avec des sections (Argent, Outils, Réglages), serait plus claire et
   plus « iOS ».
10. **Hiérarchie plate.** La carte lavande de l'Accueil, les 3 tuiles de solde et les 2 cartes « Reste à dépenser »
   pèsent presque pareil. Au test du plissement d'yeux, rien ne domine vraiment.

### 3.3 Ce qui est bon et qu'on garde

- **Le fond du produit** : mois budgétaire, soldes réel / à venir, pointage, « reste à vivre ». Le contenu est
  juste et dense.
- **Le noir pour l'action**, un seul accent, et le vert et le rouge réservés aux statuts : c'est la bonne discipline,
  il faut juste changer les valeurs.
- **Les montants** : chiffres tabulaires, vrai signe moins, espaces fines, chiffres qui roulent.
- **L'accessibilité** : VoiceOver lit les montants, AX5 testé, contrastes mesurés corrects (texte secondaire 4,76:1
  sur crème, vert 5,87:1). Seul le gris secondaire sur fond neutre est un peu juste (4,31:1).
- **Le calendrier** : solde prévu en fin de journée sous chaque jour, une vraie idée de produit.
- **Le mode sombre** complet, avec option noir pur.

---

## 4. Ce que je propose

### Principe directeur

> **Natif d'abord, signature ensuite.**
> - Tout ce qu'Apple dessine (navigation, onglets, listes, feuilles, menus, boutons) devient natif, et prend donc
>   le Liquid Glass d'iOS 26/27 et l'adaptation au Duo, gratuitement.
> - La personnalité de Moni se concentre sur **ce qu'Apple ne dessine pas** : les chiffres, les graphiques, le mois
>   budgétaire, le pointage, le ton.
> - Une seule chose mémorable par écran, le reste silencieux.

### Les chantiers (dans l'ordre)

**Chantier 0 : direction visuelle (à valider avec toi avant tout code)**
- Trois pistes de palette et de typographie, montrées sur l'Accueil, la Saisie et le Budget, à choisir.
- Les trois quittent le crème et le lavande par défaut :
  - **A. « Papier blanc, encre »** : fond blanc système / gris groupé iOS, noir, un accent fort tiré de l'argent
    (vert billet profond ou bleu encre). Le plus proche d'Apple Wallet et de Copilot en clair.
  - **B. « Nuit »** : sombre par défaut, surfaces différenciées par la teinte, données lumineuses (façon Copilot).
    Risque : c'est un autre cluster IA (sombre + un néon), donc à exécuter avec une vraie palette.
  - **C. « Moni actuel, assaini »** : on garde l'esprit (fond chaud, noir, un accent), mais un fond moins crème, un
    accent qui n'est plus violet, et des cartes réduites à l'essentiel.
- Typographie : **SF Pro** (le système) pour toute l'interface, et une police de signature seulement pour les grands
  chiffres et les noms de mois. Gabarito *heavy* peut rester à ce poste ou être remplacée.
- ⚠ Cela **change des décisions du 1er novembre** (crème, lavande, Gabarito/Inter, barre noire). Il me faut ton
  accord.

**Chantier 1 : fondations (MoniDesign)**
- Jetons stricts :
  - 6 tailles de texte maximum sur des styles iOS ;
  - grille de 4 pt (4/8/12/16/20/24/32) ;
  - 3 rayons (petits contrôles, cartes 16, feuilles), tous continus et concentriques ;
  - couleurs sémantiques (surface, surface élevée, séparateur, encre, encre secondaire, action, états).
- Un garde-fou dans les tests : interdit d'écrire `MoniFont.text(13…)` ou `padding(14)` à la main dans les écrans.

**Chantier 2 : navigation native**
- `TabView` système avec 4 onglets, plus le « + » en **onglet prominent** sous iOS 27 (repli propre sous iOS 17-25),
  et repli au défilement.
- Feuilles natives (`NavigationStack`, grands titres, barres d'outils en verre, `navigationTransition(.zoom)` depuis
  le bouton).
- Résultat : Duo, paysage, iPad et Mac corrects sans code spécifique.

**Chantier 3 : listes au lieu de cartes**
- Transactions, Abonnements, Plus, Comptes, Catégories passent en **listes groupées natives** : actions au balayage,
  menus contextuels, densité doublée.
- Plus de pastille « D » : une icône de catégorie (SF Symbols, ou emoji si tu tiens à F5) ou rien.
- Les cartes restent là où elles portent une hiérarchie : le résumé du mois, un graphique.

**Chantier 4 : l'Accueil et le Budget repensés « Flighty »**
- L'en-tête dépend du moment du mois : début, milieu, fin, dépassement, salaire reçu. Une seule grande information,
  le reste en lignes.
- Les barres de progression laissent place à des **graphiques Swift Charts interactifs** (doigt qui glisse, valeur
  qui suit, cran haptique) : solde du mois jour par jour, catégories.

**Chantier 5 : finition**
- `sensoryFeedback` déclaratif, `symbolEffect`, ressorts calibrés.
- États vides (une icône, une ligne, un bouton), squelettes de chargement.
- Retrait des marqueurs : ✨, CAPITALES, dégradé violet du Bilan, « → », « — ».

**Chantier 6 : contrôle**
- Captures automatiques de chaque écran : clair, sombre, AX5, iPad, et Duo dès que le simulateur le permet.
- Critique notée écran par écran, avant / après.

### Méthode
- **Maquettes d'abord, code ensuite** : pour chaque piste du chantier 0, une page visuelle comparant l'existant et la
  proposition. Tu choisis, puis je code écran par écran, un commit par écran, avec les captures avant/après dans
  `UIUX/`.
- Les chiffres de référence (`ReferenceScenarioTests`) ne bougent pas : c'est de la forme, pas du calcul.

---

## 5. Figma : ai-je la main ?

**Pas encore.**
- Un connecteur **Figma** est installé sur ton compte claude.ai, mais **pas connecté**. Je peux lancer
  l'authentification : tu cliques un lien et tu autorises.
- Il faudra ensuite vérifier ce qu'il permet (lire tes fichiers à coup sûr, écrire probablement de façon limitée).
- Aucun fichier Figma Moni n'existe aujourd'hui. Les maquettes de référence sont les HTML de `docs/maquettes`.

**Sans Figma, j'ai déjà deux voies solides :**
1. **Pages de maquettes publiées sur claude.ai** (artefacts privés), visibles sur ton téléphone. Je peux y mettre les
   trois pistes côte à côte. Il existe sans doute un type « Design » pour ça, à vérifier sur ton compte.
2. **Le simulateur** : je code une piste derrière un réglage caché, je capture, tu compares sur de vraies captures.
   C'est le plus fidèle, puisque c'est la vraie app.

Passer par Claude Chat pour Figma plus tard, comme tu le proposes, reste possible. Pour choisir une direction,
les voies 1 et 2 suffisent.

---

## 6. Ce que j'attends de toi

1. Est-ce que tu acceptes de **remettre en cause le crème, le lavande, Gabarito/Inter et la barre noire**
   (décisions du 1er nov.) ? Sans ça, on ne fera que du polissage.
2. Ton penchant entre **A (blanc / encre)**, **B (nuit)** et **C (Moni assaini)**, ou « montre-moi les trois ».
3. Figma maintenant (je lance la connexion) ou les maquettes claude.ai d'abord ?
4. Les emoji de catégorie (F5) : on garde, on remplace par des SF Symbols, ou au choix de l'utilisateur ?

---

## 7. Propositions dans Figma (5 nov. 2026, après tes réponses)

Fichier : **https://www.figma.com/design/Pyb2nqdJv4y0DfBY5bGEtx** (équipe « Baptist's Starter team »), une seule page
« Refonte UI » en 6 sections :

| Section | Contenu |
| --- | --- |
| 0 · Lire d'abord | Comment lire le fichier, ma recommandation |
| 1 · Directions | 7 univers (Lin, Beurre, Nuit, Encre, Saison, Natif, Pêche), 8 accords de police avec Gabarito, 6 traitements des montants |
| 2 · Composants | 6 variantes chacun : barre d'onglets, en-tête d'accueil, ligne de transaction, catégorie de budget, plus contrôles et états |
| 3 · Accueil × directions | Le même accueil dans les 7 univers, chacun avec sa propre mise en page |
| 4 · Écrans clés | 4 Saisies (dont la « calculette » qui supprime les chevauchements), 3 Budgets, Transactions, Plus, 2 Bilans |
| 5 · Avant | L'app actuelle (build 10) et ses défauts |

**Fabrication.**
- `UIUX/figma/gen.py` génère le HTML (données fictives), converti en calques Figma modifiables par `html_to_figma`.
- `python3 UIUX/figma/gen.py` régénère tout.
- La relecture se fait en local avec un petit moteur WebKit (scratchpad), pour ne pas consommer le quota de lectures
  Figma du compte gratuit (environ 20 par mois).

**Défaut connu.** Saisie « Formulaire natif » : le bouton « Ajouter » est un peu coupé à droite.

## 8. Tour 2 (après les 46 commentaires Figma)

**Retenu** : direction Saison (haut d'écran à la couleur du mois, qui se fond dans le blanc, peu de cartes).
- En-tête « Bonjour Camille » avec œil, notifications et photo.
- Police Figtree ; Gabarito 800 et centimes entiers pour les montants.
- Barre en verre et « + » séparé.
- Lignes : emoji sur pastel de catégorie, groupées par jour, glisser pour pointer.
- Barre de catégorie avec repère du jour et dépassement visible ; un seul arc au lieu de 4 anneaux.
- Enveloppes façon Beurre.
- Couleurs Nuit pour le mode sombre ; le graphique de Nuit va dans Statistiques.
- Plus : grille de petites cartes avec icônes (pas d'emoji).
- Boutons à rayon 20.

**Écarté** : natif iOS, Encre, Pêche, grand chiffre seul, courbe sur l'accueil, jauges verticales.

**Dans Figma** : nouvelles sections 6 (système, 12 couleurs de mois, rayons de bouton), 7 (Accueil Saison A/B/C, sombre,
décembre, mai) et 8 (arcs, enveloppes, lignes, puis tous les écrans v2). Sources : `UIUX/figma/gen2.py`.

**Quota MCP du compte Figma gratuit atteint** le 5 nov. : plus de lecture ni de modification par l'API jusqu'au mois
prochain. Les 3 cadres du tour 2 ont été posés hors de leurs sections : il faut les ranger à la main.
