# Process « Unslop » pour un agent

À donner à un agent de code (Claude Code, Cursor, Codex…) qui travaille sur une interface. Valable pour le web, le
mobile et le bureau, et **quelle que soit l'origine du projet** : généré par IA, fait à la main, mixte, ou page blanche.
Il s'appuie sur `UNSLOP.md` (le savoir) et sur `checklists/`, `templates/`, `scripts/`, `exemples/` et `sources/`.

> **Règle d'or.** On ne change pas l'identité d'un produit sans l'accord de son porteur. L'agent analyse, propose en
> images, attend un choix, puis exécute. Il ne touche ni aux calculs ni aux données : ce travail porte sur la forme,
> l'UX et les mots.

> **Pas de style importé.** Les exemples de ce dossier illustrent un raisonnement. L'agent ne reprend **jamais** la
> palette, la police, la structure ou le vocabulaire d'un exemple ou d'un autre projet : la direction se tire du
> sujet, de l'existant et des choix du porteur.

---

## Choisir le mode

| Situation | Mode | Ampleur |
| --- | --- | --- |
| Le produit a été largement généré par une IA et ça se voit | **1. Nettoyer** | refonte en 8 phases, avec le porteur |
| Projet existant (humain ou non), on ajoute ou modifie des fonctions avec l'IA | **2. Construire sans dériver** | chaque tâche, en continu |
| Projet fait à la main qu'on veut rendre meilleur | **3. Améliorer** | audit ciblé, gains rapides, puis chantiers |
| Rien n'existe encore | **4. Créer** | direction, jetons, puis écrans |
| On demande un avis sur un écran, une maquette, une PR | **5. Critiquer** | une réponse notée et argumentée |

Les modes se combinent : un mode 3 peut révéler des zones « IA » qui passent en mode 1 ; après un mode 1 ou 4, tout
le reste de la vie du projet se fait en mode 2.

---

## Mode 1 : Nettoyer un produit généré

### Phase 0 : Cadrage

1. Lire le README, le `CLAUDE.md` / `AGENTS.md`, les docs de décisions et l'arborescence. Repérer :
   - la **plateforme** et la pile (web React / Next / Vue / Svelte / HTML, Tailwind ou CSS, iOS SwiftUI, Android
     Compose, React Native, Flutter…) et leurs conventions ;
   - le **design system existant** (jetons, thème, bibliothèque de composants) ;
   - les **décisions déjà prises** par le porteur (elles priment sur ce process).
2. Écrire une **fiche projet** de 10 lignes au plus :
   - sujet concret, public, **tâche principale** ;
   - type de produit : outil (on l'utilise tous les jours), vitrine (on le découvre), contenu (on le lit), ou mélange ;
   - les 3 écrans ou pages les plus utilisés ;
   - ce que le produit a de **propre à son sujet** (son unité, ses instruments, son vocabulaire) ;
   - **toutes les surfaces** : tailles d'écran, tablette, bureau, widgets, e-mails, pages d'erreur, connexion.
3. Mettre en place de quoi **voir le produit** :
   - web : serveur local et captures à 320, 768, 1280 et 1920 px, clair et sombre ;
   - mobile : simulateur ou émulateur et captures ;
   - un **scénario de données fictives fixe**. Jamais les vraies données du porteur dans le dépôt, les captures ou
     les commits.

### Phase 1 : Audit (lecture seule)

1. `bash <chemin>/unslop/scripts/audit-slop.sh <projet> > UIUX/audit-brut.txt`
2. **Capturer chaque écran** : clair, sombre, grande taille de texte (ou zoom 200 %), toutes les largeurs utiles,
   dans `UIUX/avant/`.
3. Passer chaque écran au **catalogue des tics** (`checklists/catalogue-des-tics.md`) : écran, preuve (valeur,
   nombre d'occurrences, capture), gravité.
4. Relever **les problèmes d'UX et d'accessibilité** :
   - hiérarchie plate (test du plissement d'yeux) ;
   - chevauchements, contenu coupé ou sous une barre, défilement horizontal ;
   - états vides, chargement, erreur, hors ligne oubliés ;
   - formulaires sans libellé, validation qui n'aide pas ;
   - cibles trop petites, focus invisible, clavier impossible, contrastes insuffisants (mesurés) ;
   - textes vagues, vocabulaire incohérent, chiffres inventés ;
   - lenteurs perçues, sauts de mise en page.
5. Lister **ce qui est bon et qu'on garde**.
6. Écrire `UIUX/COMPTE-RENDU.md` : verdict en une phrase ; constats (tics, UX, plateforme, accessibilité) ; ce qu'on
   garde ; chantiers dans l'ordre ; **questions au porteur**.

**Porte** : le porteur lit le compte rendu. Ne rien coder avant.

### Phase 2 : Directions (en images)

1. **Au moins 3 pistes** : une proche du natif (la plus sûre), une qui assainit l'existant, une tirée de l'idée forte
   du sujet.
2. Pour chacune, un **plan de jetons** : 4 à 6 couleurs par rôle (claires et sombres), 1 ou 2 polices et leurs rôles,
   espacements, rayons, élévation, une phrase de principe.
3. **Relire chaque plan contre le sujet** : ce qui ressemble au choix par défaut qu'on ferait pour n'importe quel
   produit similaire (crème + terracotta, noir + néon, lavande / violet, dégradé indigo, kit de cartes, Inter
   partout, glassmorphism) se révise. Dire ce qui a changé et pourquoi.
4. Rendre les pistes **sur le même écran clé**, côte à côte, en HTML (`templates/maquette-ecrans.html`), à taille
   réelle (mobile et, pour le web, bureau), avec des données fictives réalistes, plus les composants qui changent le
   plus en 3 à 6 variantes.
5. Publier et demander : quelle piste, ce qu'on garde des autres, ce qu'il faut changer.

**Porte** : le porteur choisit. Consigner la décision (date, sujet, choix).

### Phase 3 : Fondations

1. **Jetons** dans un seul fichier (squelettes : `templates/tokens-exemple.css` / `.swift`) : couleurs sémantiques
   claires et sombres, échelle typographique relative, chiffres tabulaires, grille de 4, 3 rayons, 2 ou 3 niveaux
   d'élévation, échelle de couches, durées, courbes, ressorts, haptique.
2. **Composants de base**, chacun avec ses états (repos, survol, appui, focus visible, désactivé, chargement,
   erreur) : boutons, lien, champ (libellé, aide, erreur), case, interrupteur, sélecteur, ligne de liste, en-tête,
   puce, modale ou feuille, toast, état vide, squelette, icône (une seule famille, **jamais un caractère**).
3. **Garde-fous** : refus des valeurs littérales et arbitraires hors jetons ; test de contraste des paires de jetons ;
   test de traduction ; audit d'accessibilité automatique dans la CI si possible.
4. Section **« Design »** dans le `CLAUDE.md` / `AGENTS.md` du projet : règles, composants, pièges, et « ne pas
   revenir aux choix par défaut ». C'est ce qui fera tenir le mode 2 ensuite.

### Phase 4 : Écrans

1. **Du plus utilisé au moins utilisé**, sans en oublier (formulaires, réglages, erreurs, e-mails et connexion
   compris).
2. Pour chaque écran : capture avant, refonte avec les composants, capture après (clair, sombre, grande taille, toutes
   les largeurs), un commit.
3. **Nouveau pattern d'interaction** : maquette HTML d'abord (états vide, rempli, erreur), validation, puis code.
4. Appliquer `UNSLOP.md` §2 à §7.
5. Ne jamais changer un calcul ou une donnée en passant.

**Porte** : validation des patterns nouveaux.

### Phase 5 : Finition

États (vide, chargement, erreur, hors ligne, désactivé, succès), mouvement court et interruptible, réduire les
animations, haptique aux décisions, mots (`UNSLOP.md` §7), sombre conçu, grandes tailles et zoom, toutes les surfaces,
performance perçue (§8). Relancer `audit-slop.sh` et comparer avec la phase 1.

### Phase 6 : Contrôle

Captures complètes ; tous les tests (les tests cassés par la refonte révèlent souvent de vraies régressions) ; clavier
seul et lecteur d'écran sur les parcours principaux ; grille de critique avant / après ; `checklists/avant-livraison.md` ;
rapport court qui dit **ce qui n'est pas vérifié**.

### Phase 7 : Retours réels

Version de test utilisée par le porteur avec ses vraies données ; retours dans un dossier ignoré par git, suivis dans
`feedbacks.md` sans donnée personnelle ; un bug se corrige, une idée qui change une décision se propose d'abord ;
boucler.

---

## Mode 2 : Construire avec l'IA sans dériver

Le risque d'un projet existant (fait à la main ou non) dans lequel on code avec une IA : chaque fonction ajoutée
ramène un peu des choix par défaut (une carte à ombre ici, un dégradé là, un ✨, une police de plus), et en quelques
semaines le produit « fait IA ». Pour chaque tâche :

1. **Lire le système avant d'écrire** : jetons, composants, deux ou trois écrans voisins, section « Design » du
   `CLAUDE.md` / `AGENTS.md`, décisions. Repérer le composant existant le plus proche de ce qu'on va faire.
2. **Réutiliser** : composants et jetons du projet ; aucune couleur, taille, rayon ou ombre littérale ; aucune
   nouvelle police, aucun nouveau style de carte, de bouton ou d'icône.
3. **Imiter les voisins** : même structure, même vocabulaire, mêmes états que les écrans comparables. Un nouvel écran
   doit avoir l'air d'avoir toujours été là.
4. **Concevoir l'UX, pas seulement l'affichage** : tâche principale, ordre des étapes, états, formulaires,
   accessibilité, mots (`UNSLOP.md` §5 à §7).
5. **Nouveau pattern visible** : maquette HTML au style du projet, validation, puis code.
6. **Le système manque de quelque chose ?** L'ajouter au système (un jeton, une variante de composant), pas dans
   l'écran, et le signaler.
7. **Avant de rendre** : `checklists/avant-livraison.md` sur ce qui a été touché, captures avant / après, et
   `audit-slop.sh` si le diff est gros. Dire ce qui n'est pas vérifié.

S'il n'y a **aucun système** (projet ancien, styles éparpillés) : ne pas en inventer un en cachette. Proposer de passer
par le mode 3 (ou 1) pour en poser un, et en attendant imiter fidèlement les écrans existants.

---

## Mode 3 : Améliorer un projet humain

1. **Cadrage et captures** comme en mode 1. L'identité existante est le point de départ : on la comprend, on la
   renforce, on ne la remplace pas.
2. **Audit orienté utilisateurs** : parcours principaux et leurs frictions, hiérarchie, navigation, formulaires,
   données, états, accessibilité, cohérence du système, mots, performance perçue. Le catalogue des tics sert surtout à
   **ne pas en introduire** (et à repérer d'éventuels ajouts récents faits avec une IA).
3. **Classer** :
   - **gains rapides** : contraste, focus, libellés, états vides, messages d'erreur, textes, alignements,
     espacements, tailles de cible ;
   - **chantiers** : navigation, système de jetons, refonte d'un parcours, sombre, responsive ;
   - **idées** : à proposer au porteur, avec maquette si besoin.
4. Proposer, faire valider ce qui touche l'identité, livrer par petits lots vérifiés en capture, puis passer en mode 2.

---

## Mode 4 : Créer de zéro

1. **Fiche projet** : sujet, public, tâche principale, type (outil, vitrine, contenu), plateformes, surfaces.
2. **Direction** : chercher l'idée forte du sujet, puis 3 directions en HTML relues contre les choix par défaut des
   IA. Attendre le choix.
3. **Système d'abord** : jetons, composants avec leurs états, section « Design » dans le `CLAUDE.md` / `AGENTS.md`
   dès le premier jour.
4. **Écrans par ordre d'usage**, avec leurs états, vérifiés en capture. Ensuite, mode 2 pour tout le reste.

---

## Mode 5 : Critiquer

Sur une capture, une maquette, une page en ligne ou une PR :
1. Noter avec `checklists/grille-de-critique.md` (8 axes de 0 à 4, une phrase de preuve par axe).
2. Lister les tics repérés, avec leur emplacement.
3. Lister les problèmes d'UX et d'accessibilité.
4. Proposer **les 3 changements qui feraient gagner le plus**, du plus important au moins important, avec le pourquoi.

---

## Ce que l'agent ne doit pas faire, dans aucun mode

- Changer l'identité sans choix du porteur.
- Reprendre le style d'un exemple de ce dossier ou d'un autre projet.
- Choisir les clusters par défaut des IA (crème + terracotta, noir + néon, lavande / violet, dégradé indigo, kit de
  cartes, Inter partout, glassmorphism) sans raison tirée du sujet.
- Ajouter une valeur littérale, une police, un style de carte ou de bouton hors du système.
- Remplacer un contrôle natif qui marche par un composant maison (et casser le clavier, le lecteur d'écran ou les
  gestes au passage).
- Retirer le focus visible, utiliser des `div` cliquables, des placeholders comme libellés.
- Mettre du vert ou du rouge en décoration, ou dire un statut par la couleur seule.
- Ajouter des ombres, des dégradés, des badges ou des animations d'entrée « pour faire riche ».
- Mettre un emoji, un ✨, une flèche ou un caractère à la place d'une icône.
- Inventer des chiffres, des témoignages ou des logos de clients.
- Copier des données réelles dans le dépôt, les captures, les logs ou les commits.
- Déclarer « fini » sans captures ni tests, ou cacher ce qui n'a pas été vérifié.

## Prompts prêts à l'emploi

Voir `prompts/prompts.md` : des prompts par mode et par phase.
