# Reprendre Feedy sur une autre machine

Écrit le 26 nov. 2026, avant un changement de Mac. Tout le code, les maquettes, les documents et la mémoire sont dans le dépôt, branche `main`.

## Installer

Il faut Node 24, pnpm, Docker et Python 3 (pour les maquettes et les documents générés).

1. `pnpm install`
2. `cp .env.example .env` (les valeurs d'exemple suffisent en développement ; aucune clé réelle n'existe encore)
3. `pnpm db:demarrer` puis `pnpm db:migrer`
4. `pnpm verifier` et `pnpm test` pour s'assurer que tout passe
5. Trois serveurs, un par terminal : `pnpm dev` (API, 3000), `pnpm --filter @feedy/staff dev` (équipe, 5173), `pnpm --filter @feedy/public dev` (clients, 5174). Pour y accéder depuis un téléphone : `docs/COMPTE-DEMO.md`.

## Ce qui n'est pas dans le dépôt, et comment le retrouver

- **La base de données** (le compte de démonstration et ses données) : elle vivait dans Docker sur l'ancien Mac. La refaire : `node apps/api/scripts/demo.mjs`, puis `node apps/api/scripts/demo-complet.mjs <e-mail affiché>`. Les identifiants et les liens de `docs/COMPTE-DEMO.md` sont ceux de l'ancienne base : ils changent, mettre le fichier à jour.
- **Les photos déposées** (`apps/api/stockage/`) : des images d'essai, recréées par les scripts de démonstration ou à redéposer.
- **Les sources du guide unslop** (`unslop/sources/`, 330 Mo de documents tiers) : à recopier à la main depuis l'ancien Mac si on veut les relire ; le guide lui-même (`unslop/`, skill `.claude/skills/unslop`) est dans le dépôt.
- **La mémoire de Claude** : elle est rangée hors du dépôt (`~/.claude/projects/<dossier>/memory/`). Une copie est dans `docs/memoire/`. Sur la nouvelle machine, demander à Claude : « recopie `docs/memoire/` dans ta mémoire ». Quand la mémoire change, refaire la copie dans `docs/memoire/`.
- **Les outils de vérification à l'écran** : des scripts jetables (Playwright sans fenêtre) dans un dossier temporaire ; rien à reprendre. `pnpm dlx playwright install chromium` suffit pour en refaire.
- **Les artefacts publiés** (maquettes des écrans sur claude.ai) : ils restent sur le compte claude.ai ; leurs sources sont dans `design/ecrans/`.

## Où on en est

- **Fait** : le serveur et les écrans des 55 modules (phases 1 à 3 et caisse), les pages des clients (téléphone et grand écran), l'abonnement en un socle et neuf apps, le menu de l'équipe rangé par app vendue et limité aux apps prises.
- **Pas réel** : Stripe (prestataire simulé), e-mails et SMS (console), certification de la caisse, formats des plateformes, de l'hôtel, de la paie, Peppol. Liste à jour dans `docs/A-TESTER.md`.
- **Jamais essayé par Baptist** : presque tout. Il teste à la fin ; la liste est dans `docs/A-TESTER.md`.
- **Points ouverts connus** :
  - l'écran Réservations de l'équipe a affiché 0 pour aujourd'hui alors que des réservations existaient (pas étudié) ;
  - un écran dont l'app n'est pas prise dit « activez-la dans les réglages » sans nommer l'app à prendre, et s'ouvre encore par son adresse ;
  - le logo du restaurant n'est pas sur les tickets, les e-mails ni le menu de l'équipe ;
  - les formules ne se commandent pas à la borne ni depuis une chambre ;
  - le serveur refuse de créer dans le passé (données de démonstration limitées) ;
  - beaucoup de formulaires de l'équipe ont été ouverts par script mais jamais remplis ;
  - les prix de l'abonnement sont des exemples ;
  - dans `docs/DECISIONS.md`, les lignes « à confirmer » (droits par défaut, panier de caisse envoyé en cuisine avant paiement, densités).
- **Dernière suite complète des tests** : 789 sur 790 le 16 nov. 2026, le test restant corrigé et rejoué seul. À relancer en entier sur la nouvelle machine.

## Pièges rencontrés

- Modifier un fichier de l'API relance le serveur (`tsx watch`) : ne pas le faire pendant qu'un script de démonstration tourne.
- Deux serveurs API en même temps se battent pour le port 3000 : arrêter l'ancien.
- Le serveur Next des clients doit parfois être relancé pour voir une nouvelle adresse.
- `demo-complet.mjs` sur un compte déjà rempli crée des doublons ; le lot « salle » occupe les tables, il passe en dernier.
- Le volet navigateur de l'app Claude ne lance pas ces serveurs depuis le Bureau : terminal, ou scripts Playwright sans fenêtre.
