---
name: feedy-architecture
description: "Feedy target architecture — Odoo-style modular monolith with generic engines, module manifests and country packs"
metadata:
  node_type: memory
  type: project
  originSessionId: 212aa084-31a6-4c03-997b-d3466133762f
  modified: 2026-11-13T22:13:01.914Z
---

L'utilisateur veut une architecture à la Odoo (décrite par Fabien Pinckaers) : moteurs génériques + modules/apps branchables qui partagent un moteur de données commun.

Cible agréée (2026-11-13) :
- **Monolithe modulaire**, une seule base (Postgres), multi-tenant et multi-établissements dès le départ. Pas de microservices.
- **Noyau** : établissements, utilisateurs/rôles/permissions, registre de modules, bus d'événements, paramètres, clients, catalogue (produits, cartes, options, recettes).
- **Moteurs génériques** : commande (un seul modèle ; canal = paramètre : caisse/table/emporter/livraison), addition & paiement (split, acomptes, pourboires), stock (recettes → déduction), fiscal, planning (créneaux résa + horaires staff), notifications.
- **Packs pays** = surtout des données qui paramètrent le moteur fiscal (taux TVA, numérotation, archivage) + plugins de conformité sur points d'extension (BE : TVA 12/6/21 %, SCE/FDM, Peppol ; FR : 10/5,5/20 %, NF525, Factur-X).
- **Apps** avec manifeste (dépendances) : résa+site, carte QR, commande en ligne, caisse, KDS, planning, achats, avis, marketing, compta. Modules "pont" possibles.
- Plus discipliné qu'Odoo : extension via points explicites (événements, hooks, champs déclarés dans le manifeste) ; un module n'écrit que dans ses propres tables.
- Caisse = app autonome offline-first qui se synchronise.

**Why:** communication facile entre apps + adaptation multi-pays par paramètres, comme Odoo, sans la fragilité de l'héritage implicite.
**How to apply:** ne pas construire le framework dans le vide — faire 2-3 apps concrètes (noyau + moteur de commande + carte QR/commande à table) puis extraire ce qui se répète. Voir [[feedy-vision]].

**Stack validée le 2026-11-14** (« ok ça me va ») : TypeScript partout, un seul dépôt ; NestJS (une app = un module) ; PostgreSQL avec RLS et Drizzle, montants en centimes ; pg-boss ; WebSocket ; React + Vite en PWA pour l'équipe ; Next.js en rendu serveur pour les clients ; design system CSS existant emballé en composants React, sans Tailwind ; file locale IndexedDB pour le hors connexion ; Stripe Connect ; Vitest et Playwright ; hébergement UE. Reporté à la phase 2 : base locale synchronisée (PowerSync ou ElectricSQL) et appli Capacitor pour la caisse. Il n'a pas dit avec quels langages il est à l'aise ni s'il développe seul. Aucun code produit n'existe encore.

**Code commencé le 2026-11-14** : dépôt git à la racine de `~/Desktop/Feedy`, pnpm. `packages/core` et `apps/api` (socle : comptes, connexion, droits, registre des apps, événements, journal, RLS). Les règles du code et les commandes sont dans `CLAUDE.md`. PostgreSQL tourne dans Docker (port 5433) : il faut Docker lancé pour les tests (`pnpm db:demarrer`). Prochaine étape prévue : l'app Carte.

**App Carte (A24) écrite côté serveur le 2026-11-14** dans `apps/api/src/apps/carte/` : c'est le modèle à suivre pour les apps suivantes (manifeste, calcul pur dans `vue.ts`, service, façade HTTP, branchement dans `src/racine.ts`). Deux commits sur `main`. `unslop/sources/` est volontairement hors du dépôt (330 Mo). Aucun écran n'est encore codé.

**État du code au 2026-11-14 (soir)** : toute la phase 1 est codée et testée côté serveur (`apps/api`, 100 tests) ; les écrans sont dans `apps/staff` (équipe, React + Vite) et `apps/public` (clients, Next.js). Le détail, les commandes et la liste de ce qui n'est pas fait sont dans `CLAUDE.md` (section « Le code ») ; les choix faits en codant, à confirmer avec lui, sont dans `docs/DECISIONS.md`. Écarts assumés avec la stack validée : Server-Sent Events au lieu de WebSocket, pas de pg-boss, paiement simulé en attendant les clés Stripe, e-mails dans la console. `node apps/api/scripts/demo.mjs` crée un restaurant de démonstration. Le lanceur d'aperçu de l'app Claude ne peut pas lancer les serveurs Vite ou Next depuis le Bureau (droit d'accès refusé) : les lancer par un terminal ou en arrière-plan.

**Écrans codés le 2026-11-14** : `apps/staff` (toute la phase 1 côté équipe) et `apps/public` (côté clients) existent, branchés sur le vrai serveur, construits par des sous-agents d'après les maquettes. L'utilisateur ne les a pas encore vus : les écarts avec ses maquettes sont listés dans `docs/DECISIONS.md` et attendent son avis. Pour travailler vite sur ce projet, lancer des sous-agents par dossier (`apps/staff/src/ecrans/<lot>/`) avec un cahier précis a bien marché ; leur faire relire les fichiers communs avant de les modifier.

**Phase 2 côté serveur (2026-11-14, soir)** : 18 apps ajoutées dans `apps/api/src/apps/` (`stocks/`, `accueil/`, `gestion/`, `vente/`, `equipe/`, `factures/`), 383 tests verts ensemble. Aucun écran de phase 2. Reste côté serveur : caisse, avis, comptabilité, abonnement, plateformes, menus et formules. Méthode qui a marché : cinq sous-agents en parallèle, un dossier et un numéro de migration réservés chacun, une base de test par agent (`FEEDY_TEST_DB`), ajouts d'une ligne dans `manifestes.ts` et `racine.ts`. Si un agent s'arrête sur la limite d'usage, le relancer par SendMessage en lui disant de relire ce qu'il a déjà écrit. L'utilisateur a dit « on teste à la fin » : ne pas lui demander de valider en cours de route, avancer et lister les choix à confirmer dans `docs/DECISIONS.md`.
