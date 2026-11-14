# Prompts prêts à coller

Remplacer `<…>`. Chaque prompt suppose que le dossier `unslop` est accessible à l'agent (le copier dans le projet,
ou donner son chemin absolu `~/Desktop/unslop`). Avec le skill installé, « utilise le skill unslop » suffit souvent.

---

## Mode 1 : nettoyer un produit généré

### Cadrage et audit

```
Lis ~/Desktop/unslop/UNSLOP.md, ~/Desktop/unslop/PROCESS-AGENTS.md (mode 1) et ~/Desktop/unslop/checklists/catalogue-des-tics.md.

Fais les phases 0 et 1 sur ce projet, sans modifier une seule ligne :
- fiche projet (sujet, public, tâche principale, type de produit, 3 écrans les plus utilisés, ce qui est propre au
  sujet, toutes les surfaces) ;
- bash ~/Desktop/unslop/scripts/audit-slop.sh . > UIUX/audit-brut.txt ;
- captures de chaque écran (clair, sombre, grande taille, toutes les largeurs utiles) avec des données fictives,
  dans UIUX/avant/ ;
- UIUX/COMPTE-RENDU.md : verdict, tics avec preuves et gravité, problèmes d'UX et d'accessibilité, ce qu'on garde,
  chantiers proposés, questions pour moi.

Réponds avec le verdict en une phrase et tes questions.
```

### Directions

```
Propose 3 directions visuelles pour <produit>, tirées de son sujet (<sujet>) et pas des choix par défaut des IA
(UNSLOP.md §1.1) : une proche du natif <plateforme>, l'esprit actuel assaini, une idée forte propre au sujet.
Ne reprends le style d'aucun exemple du dossier unslop ni d'aucun autre projet.

Pour chacune : plan de jetons (4 à 6 couleurs par rôle claires et sombres, 1 ou 2 polices et leurs rôles,
espacements, rayons, élévation, une phrase de principe), relu contre le sujet (révise ce qui ressemble à un défaut et
dis pourquoi).

Rends-les côte à côte sur <écran clé>, en HTML, à partir de ~/Desktop/unslop/templates/maquette-ecrans.html, à taille
réelle (mobile et bureau si web), avec des données fictives réalistes. Ajoute 3 variantes de <composant>.
Ne code rien dans le produit.
```

### Fondations

```
J'ai choisi la direction <X> avec <ajustements>. Consigne la décision dans docs/DECISIONS.md.
Phase 3 : jetons dans un seul fichier (couleurs sémantiques claires et sombres, échelle typographique relative,
grille de 4, 3 rayons, élévation, couches, mouvement), composants de base avec tous leurs états, garde-fous (pas de
valeur littérale hors jetons, contraste, traductions, accessibilité automatique), section « Design » dans le
CLAUDE.md / AGENTS.md. Ne change aucun calcul. Lance les tests.
```

### Écrans

```
Phase 4 : refais les écrans dans cet ordre : <liste>. Pour chacun : capture avant, refonte avec les composants,
capture après (clair, sombre, grande taille, toutes les largeurs), un commit par écran. Pour tout nouveau pattern
d'interaction, maquette HTML d'abord et attends mon accord. Vérifie chaque écran avec
~/Desktop/unslop/checklists/avant-livraison.md.
```

### Finition et contrôle

```
Phases 5 et 6 : états (vide, chargement, erreur, hors ligne, désactivé), mouvement (rien de décoratif, réduire les
animations), relecture de tous les textes (UNSLOP.md §7), sombre, grandes tailles et zoom, toutes les surfaces,
performance perçue. Relance audit-slop.sh et compare avec le premier audit. Captures complètes, tous les tests,
clavier seul et lecteur d'écran sur les parcours principaux, grille de critique avant / après par écran. Dis
clairement ce qui n'est pas vérifié.
```

---

## Mode 2 : construire avec l'IA sans dériver

### À mettre une fois dans le CLAUDE.md / AGENTS.md du projet

```
## Design
- Avant toute interface, lire <fichier de jetons>, <dossier de composants> et deux écrans voisins.
- Réutiliser les composants et les jetons ; aucune couleur, taille, rayon ou ombre littérale ; aucune nouvelle
  police, aucun nouveau style de carte, de bouton ou d'icône sans décision.
- Un nouvel écran imite les écrans comparables (structure, vocabulaire, états).
- Nouveau pattern visible : maquette HTML d'abord, validation, puis code.
- Chaque écran a ses états : vide, chargement, erreur, désactivé.
- Ne pas revenir aux choix par défaut des IA (voir ~/Desktop/unslop/checklists/catalogue-des-tics.md).
- Avant de rendre : ~/Desktop/unslop/checklists/avant-livraison.md et captures.
```

### Pour une tâche

```
Ajoute <fonction / écran>. Utilise le skill unslop en mode 2 : lis d'abord le système de design du projet et les
écrans voisins, réutilise les composants et les jetons, conçois l'UX (étapes, états, formulaire, accessibilité,
mots), et si un pattern nouveau apparaît, montre-moi une maquette HTML avant de coder. Termine par la liste avant
livraison et des captures avant / après.
```

---

## Mode 3 : améliorer un projet humain

```
Utilise le skill unslop en mode 3 sur ce projet. L'identité actuelle est le point de départ : ne la remplace pas.
Fais un audit orienté utilisateurs (parcours principaux, frictions, hiérarchie, formulaires, états, accessibilité,
cohérence, mots, performance perçue), sans rien modifier, et classe les améliorations en gains rapides, chantiers et
idées. Vérifie aussi qu'il n'y a pas de tics « IA » récents. Donne-moi la liste, je choisirai par quoi commencer.
```

---

## Mode 4 : créer de zéro

```
Nouveau projet : <sujet, public, tâche principale, plateformes>. Utilise le skill unslop en mode 4 : fiche projet,
idée forte tirée du sujet, 3 directions en HTML sur l'écran principal (relues contre les choix par défaut des IA),
et attends mon choix. Ensuite : jetons et composants d'abord, section « Design » dans le CLAUDE.md, puis les écrans
par ordre d'usage avec leurs états.
```

---

## Mode 5 : critiquer

```
Voici <une capture / une URL / une PR> de <écran>. Note-le avec ~/Desktop/unslop/checklists/grille-de-critique.md,
liste les tics du catalogue que tu vois (avec leur emplacement), les problèmes d'UX et d'accessibilité, puis propose
les 3 changements qui feraient gagner le plus, du plus important au moins important.
```

---

## Pratiques communes

### Maquette avant un nouveau pattern

```
Avant de coder <la fonctionnalité>, fais-moi une maquette HTML au style du projet (écrans côte à côte à taille
réelle, cliquable si utile) à partir de ~/Desktop/unslop/templates/maquette-ecrans.html. Montre les états (vide,
rempli, erreur, chargement). Envoie le lien et attends.
```

### Retours réels

```
J'ai mis des retours dans <dossier>. Extrais-les hors du dépôt, résume chacun dans feedbacks.md (écran, remarque sans
donnée personnelle, type, ce qu'on fait, statut, version). Corrige les bugs. Pour une idée qui change une décision,
propose-la-moi avant de la coder. Vérifie chaque correction en capture.
```
