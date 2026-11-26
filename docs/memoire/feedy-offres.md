---
name: feedy-offres
description: Ce qui se vend chez Feedy — un socle et neuf apps, pas les 55 modules un par un (décidé le 16 nov. 2026)
metadata:
  type: project
---

Feedy ne vend pas ses 55 modules un par un (trop de dépendances) : il vend un **socle, « Feedy Salle », compris dans tout abonnement, et neuf apps** : Caisse, QR à table, Vente à emporter, Réservations, Fidélisation, Cuisine, Équipe, Pilotage, Réseau. Trois forfaits : Essentiel, Service, Complet. Les prix sont des exemples, pas fixés.

**Why:** Baptist, le 16 nov. 2026 : « on peut pas vendre les 55 modules à part car y a des dépendances » ; il a validé ma proposition (« Oui, applique »).

**How to apply:** la source est `packages/core/src/offres.ts` (reprise dans `docs/outils/structure.py`). Règle à tenir : un module n'a besoin que du socle ou d'un module de sa propre app (test `apps/api/test/offres.test.ts`). Un nouveau module se range dans le socle ou dans une app. Dans les textes vus par le restaurateur, « app » = ce qui se vend. Voir aussi [[feedy-structure]].
