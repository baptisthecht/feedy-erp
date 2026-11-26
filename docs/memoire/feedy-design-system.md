---
name: feedy-design-system
description: Feedy reuses the "Saison" design system of the user's Moni app (decided 2026-11-14) — where it lives, what was abandoned, what is still open
metadata:
  type: project
---

Le 2026-11-14, l'utilisateur a rejeté tout le design conçu pour Feedy (directions v1/v2, palette « Chocolat », Bricolage Grotesque + IBM Plex Sans, charte, design system `fd-*` v1) et décidé de **reprendre le design system « Saison » de son app Moni**, qu'il adore et qui est en production. L'ancien travail est dans la Corbeille (`Feedy-design-ancien-20261114-105143`).

Où c'est :
- source d'origine : `~/Downloads/Moni/UIUX` (le dossier s'appelle UIUX, pas UXUI) et `~/Downloads/Moni/MoniKit/Sources/MoniDesign` ;
- copie dans Feedy : `design/moni/` (UIUX, code SwiftUI, `DESIGN-SAISON.md`), polices dans `design/fonts/` (Gabarito, Figtree, licence OFL) ;
- port web : `design/system/tokens.css` (jetons `--fd-*`), `composants.css` (classes `fd-*` : écran et feuille, boutons, pilules, étiquettes, pastilles, listes, barre de rythme, arc, petites cartes, barre flottante, état vide, champs), démonstration `index.html`.

Décision du 2026-11-14 : **pas de couleur par mois**. Les 12 teintes de Moni sont gardées mais deviennent un **réglage** (`data-tint`, « brique » par défaut).

L'essentiel de « Saison » : haut d'écran à la couleur du mois (12 teintes) + feuille blanche arrondie (rayon 34) ; clair : blanc, blocs #F5F2EE, encre #1B1714 / #6F6760, action à l'encre ; sombre « Nuit » : #0E0F12, action ambre #FFB547 ; vert/rouge réservés aux statuts ; Gabarito 800 (titres, montants) + Figtree (texte) ; rayon 18, marges 20, pas d'ombres ; icônes Lucide.

Logo validé le 2026-11-14 : le **bol adouci** (angles arrondis, couvercle épais) + « feedy » en **Gabarito 800** converti en tracé. Fichiers dans `design/logo/` (planche `logo.html`, script `outils/faire_logo.py`). Nom en minuscules, confirmé.

Ajouté le 2026-11-14 : densité « dense » (`data-density="dense"`, ~un tiers plus serré, jetons de taille `--fd-btn-h` etc.), composant tableau `fd-table`, vraies icônes Lucide dans `design/icons/lucide/`. Dans la v1 de Feedy (avant cette session), il utilisait des icônes Lucide pour les catégories d'aliments.

Décision du 2026-11-14 : **pastilles en icônes Lucide, pas en emojis** (contrairement à Moni). Une icône sur un pastel n'est jamais noire, elle prend la même teinte que le fond en foncé (`--fd-pastel-N-ink`).

Écran PC : une première maquette dense en trois colonnes avec tableau a été rejetée (« trop chargé »). Il a retenu la structure **menu à gauche**, mais l'a trouvée « un peu gros, un peu enfant » : il a choisi la variante **« affinée »** (colonne teintée + feuille blanche, élément actif en fond clair discret, petites pastilles). Elle est dans le système : classes `fd-app`, `fd-side`, `fd-nav-item`, `fd-app-sheet`, et la densité « dense » a pris cette échelle fine (texte 13, lignes 38 px, boutons 32 px, coins 6 à 14). Démonstration dans `design/system/index.html`, section « Assemblé sur un PC ». Densité dense et icônes validées.

Briques complétées le 2026-11-14 : onglets, menu, fenêtre, message, infobulle, pagination, chargement, bandeau, compteur de quantité, avatar (toutes « Ajout web »).

**Prochaine étape décidée** : dessiner les écrans du module **commande à table** (carte QR côté client, prise de commande côté salle, addition et division).

Encore ouvert : champs et interrupteur ajoutés pour le web à valider ; ton « le partenaire » (`docs/TON.md`) à confirmer.

**Why:** il préfère un système éprouvé qu'il aime à un système inventé pour l'occasion.
**How to apply:** ne rien réinventer ; partir des fichiers de Moni et de `tokens.css` ; ne changer aucune valeur sans son accord ; suivre la section « Design » de `CLAUDE.md`. Voir [[feedy-design-lessons]].
