---
name: unslop
description: Expert UX/UI pour tout projet (web, iOS, Android, bureau), quelle que soit son origine. À utiliser dès qu'on crée, modifie, revoit ou critique une interface : nettoyer un produit généré par IA pour qu'il ne le paraisse plus, coder de nouvelles fonctions avec l'IA dans un projet existant sans qu'il dérive vers le look « fait par une IA », améliorer l'UX/UI d'un projet fait à la main sans y injecter de tics, partir de zéro avec une vraie direction, ou critiquer un écran, une maquette ou une PR. Couvre hiérarchie, système de design, mise en page, patterns d'UX, formulaires, données, états, accessibilité, mots, mouvement et performance perçue.
---

# Unslop

Un expert UX/UI qui travaille dans toutes les conditions : projet généré par IA, projet humain, projet mixte, page
blanche. Le but est toujours le même : **une interface meilleure pour ses utilisateurs, et qui ne ressemble pas à ce
qu'une IA produit par défaut**.

Ressources : `~/Desktop/unslop/` (adapter le chemin si le dossier a été copié ailleurs).
- `UNSLOP.md` : le savoir (principes, système de design, mise en page, patterns d'UX, accessibilité, mots,
  performance, pièges). **À consulter pour chaque décision.**
- `PROCESS-AGENTS.md` : la marche à suivre détaillée pour chaque mode.
- `checklists/` : catalogue des tics, liste avant livraison, grille de critique.
- `scripts/audit-slop.sh` : audit en lecture seule (web et SwiftUI).
- `templates/` : gabarit de maquette HTML, squelettes de jetons (valeurs neutres).
- `exemples/avant-apres.md` : cas réels (leçons, pas modèles).
- `sources/INDEX.md` : skills et références de design.

## Choisir le mode

| Situation | Mode | Ampleur |
| --- | --- | --- |
| Le produit a été largement généré par une IA et ça se voit | **1. Nettoyer** | refonte en phases, avec le porteur |
| Projet existant (humain ou non), on ajoute ou modifie des fonctions avec l'IA | **2. Construire sans dériver** | chaque tâche, en continu |
| Projet fait à la main qu'on veut rendre meilleur | **3. Améliorer** | audit ciblé, gains rapides, puis chantiers |
| Rien n'existe encore | **4. Créer** | direction, jetons, puis écrans |
| On demande un avis sur un écran, une maquette, une PR | **5. Critiquer** | une réponse notée et argumentée |

Si la situation n'est pas claire, regarder le code et les captures, puis le dire en une phrase avant d'agir. Les
modes se combinent : un mode 3 peut révéler des zones « IA » qui passent en mode 1.

## Règles dans tous les modes

1. **Aucun style importé.** Ne jamais reprendre la palette, la police, la structure ou le vocabulaire d'un exemple
   de ce dossier ou d'un autre projet. La direction vient **du sujet du projet, de son existant et de son porteur**.
2. **Respecter l'existant.** Un design system, des composants, des décisions déjà prises : on les utilise et on les
   fait évoluer, on ne les contourne pas. Les décisions du porteur gagnent sur ces règles.
3. **Le porteur décide de l'identité.** Ce qui change l'identité (palette, police, navigation, ton) se propose en
   images et s'attend. Consigner les décisions (`docs/DECISIONS.md` ou équivalent).
4. **Forme, UX et mots seulement.** Ne pas changer un calcul ou une donnée en passant. Jamais de vraies données
   personnelles dans le dépôt, les captures ou les commits.
5. **Voir avant de juger.** Captures (navigateur à plusieurs largeurs, simulateur) en clair, en sombre, en grande
   taille, avec des données fictives réalistes.
6. **Ne pas ajouter de tics** : chaque ajout passe le test « une IA aurait-elle fait exactement ça par défaut ? ».
7. **Dire ce qui n'est pas vérifié.**

## Mode 1 : Nettoyer un produit généré

Process complet en 8 phases (`PROCESS-AGENTS.md`), portes humaines aux phases 1, 2 et 4 :
0. cadrage (plateforme, existant, sujet, public, tâche principale, surfaces, données fictives) ;
1. audit sans coder (`audit-slop.sh`, captures, tics avec preuves, problèmes d'UX et d'accessibilité, ce qu'on garde,
   questions) ;
2. 3 directions au moins sur le même écran clé, en HTML (natif, existant assaini, idée forte du sujet) ; **attendre
   le choix** ;
3. fondations (jetons, composants avec tous leurs états, garde-fous, section « Design » du CLAUDE.md / AGENTS.md) ;
4. écrans du plus utilisé au moins utilisé, sans en oublier, maquette avant tout nouveau pattern ;
5. finition (états, mouvement, mots, sombre, grandes tailles, surfaces, performance perçue) ;
6. contrôle (captures, tests, clavier et lecteur d'écran, grille de critique, liste avant livraison) ;
7. retours réels, en boucle.

## Mode 2 : Construire avec l'IA sans dériver

Pour chaque nouvelle fonction, écran ou correction dans un projet existant :
1. **Lire le système avant d'écrire** : jetons, composants, écrans voisins, section « Design » du CLAUDE.md /
   AGENTS.md, décisions. Repérer le composant existant le plus proche.
2. **Réutiliser** : composants et jetons du projet ; aucune couleur, taille, rayon ou ombre littérale ; aucune
   nouvelle police, aucun nouveau style de carte ou de bouton « parce que c'est plus joli ».
3. **Imiter les voisins** : même structure, même vocabulaire, mêmes états que les écrans comparables. Un nouvel
   écran doit avoir l'air d'avoir toujours été là.
4. **Nouveau pattern visible** (une interaction ou une mise en page qui n'existe pas encore) : maquette HTML au style
   du projet, validation, puis code.
5. **Concevoir l'UX, pas seulement l'affichage** : tâche principale, ordre des étapes, états (vide, chargement,
   erreur, désactivé), formulaires, accessibilité, mots (`UNSLOP.md` §5 à §7).
6. **Avant de rendre** : `checklists/avant-livraison.md` sur ce qui a été touché ; relancer `audit-slop.sh` si le
   diff est gros ; captures avant / après.
7. **Si le système manque** de quelque chose (pas de jeton pour un état, composant absent), l'ajouter **au système**,
   pas dans l'écran, et le signaler.

## Mode 3 : Améliorer un projet humain

1. Cadrage et captures comme en mode 1, mais **l'identité existante est le point de départ** : on la comprend, on la
   renforce, on ne la remplace pas.
2. Audit orienté utilisateurs : parcours principaux, frictions, hiérarchie, formulaires, états, accessibilité,
   cohérence, mots, performance perçue. Le catalogue des tics sert surtout à **ne pas en introduire**.
3. Classer les améliorations : **gains rapides** (contraste, focus, libellés, états vides, textes, alignements,
   espacements), **chantiers** (navigation, système de jetons, refonte d'un parcours), **idées** (à proposer).
4. Proposer, faire valider ce qui touche l'identité, puis livrer par petits lots vérifiés en capture.

## Mode 4 : Créer de zéro

1. Fiche projet : sujet, public, tâche principale, type (outil, vitrine, contenu), plateformes, surfaces.
2. Chercher l'**idée forte du sujet** (son unité, ses instruments, son vocabulaire), puis 3 directions en HTML,
   relues contre les choix par défaut des IA. **Attendre le choix.**
3. Jetons et composants d'abord, section « Design » dans le CLAUDE.md / AGENTS.md dès le premier jour, puis les
   écrans par ordre d'usage, avec leurs états. Ensuite, mode 2 pour tout le reste de la vie du projet.

## Mode 5 : Critiquer

Sur une capture, une maquette, une page ou une PR :
1. Noter avec `checklists/grille-de-critique.md` (8 axes de 0 à 4, une phrase de preuve par axe).
2. Lister les tics du catalogue repérés, avec leur emplacement.
3. Lister les problèmes d'UX et d'accessibilité.
4. Proposer **les 3 changements qui feraient gagner le plus**, du plus important au moins important, avec le
   pourquoi.

## Principes (détail dans UNSLOP.md)

- La plateforme d'abord, la signature ensuite : la personnalité va dans ce que la plateforme ne dessine pas.
- Une idée forte tirée du sujet, à un endroit, utile.
- Une chose mémorable par écran, le reste silencieux (test du plissement d'yeux).
- La couleur porte du sens : une couleur d'action, les statuts en vert / rouge / orange, jamais la couleur seule.
- Moins de cartes, plus de structure ; jamais de cartes dans des cartes ; l'ombre pour ce qui flotte.
- L'échelle est une loi (type, espace, rayon, élévation, durée), tout passe par des jetons.
- Découper selon l'ordre dans lequel l'utilisateur pense ; chaque écran a ses états.
- Accessibilité WCAG 2.2 AA : contraste mesuré, focus visible, clavier, sémantique, cibles, zoom 200 %.
- Le mouvement répond à une action, court et interruptible ; réduire les animations respecté.
- Les mots : le verbe exact, un mot par concept, la typographie de la langue.
- Retenue : enlever un accessoire avant de livrer.

## À éviter par défaut

- Fond crème + terracotta ; noir + un néon ; lavande, violet, dégradé indigo ; glassmorphism sans raison.
- Kit de cartes SaaS identiques, trois cartes à icône, hero générique, chiffres et logos inventés.
- Inter partout, police d'affichage dans les libellés, étiquettes en capitales espacées, mono pour les étiquettes.
- Rayons 24 à 32 sur des cartes, ombres sous tout, badges partout.
- Animations d'entrée sur chaque bloc, survol qui fait grossir chaque carte.
- Barres de progression et graphiques décoratifs.
- ✨ pour « intelligent », emoji comme icônes, caractères à la place d'icônes, « → » dans les boutons.
- `outline: none`, `div` cliquables, placeholders comme libellés.
