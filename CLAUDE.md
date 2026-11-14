# Feedy

Logiciel tout-en-un pour restaurateurs. Décisions : `docs/DECISIONS.md`. **Ce qu'il reste à essayer** (Baptist teste tout à la fin) : `docs/A-TESTER.md`, à tenir à jour à chaque lot. **Cahier des charges** : `docs/CAHIER-DES-CHARGES.md`, généré par `docs/outils/cahier.py` (c'est ce fichier qu'on modifie ; il reprend les apps de `structure.py`). Fiche projet : `design/FICHE-PROJET.md`.
**Écrans** : on avance un écran à la fois, validé par Baptist avant le suivant. Liste et état dans `docs/ECRANS.md`, maquettes dans `design/ecrans/` (un script `NN-nom.py` par écran, outils communs dans `_outil.py` : `phone()` et `artefact()` pour le téléphone, `app()`, `reglages()`, `large()` et `artefact_large()` pour le PC, la tablette et la cuisine).
**Structure du produit** (les apps, leurs familles, leurs phases, les moteurs communs) : `docs/STRUCTURE.md`, généré par `docs/outils/structure.py` (c'est ce fichier qu'on modifie), page `design/structure.html`.
Méthode de design : `unslop/` (skill `unslop`). Après la création du système, tout travail d'interface se fait en mode 2, « construire sans dériver ».

## Technique (validé par Baptist le 14 nov. 2026, détail dans `docs/DECISIONS.md`)

TypeScript partout, un seul dépôt. Serveur NestJS (une app = un module avec son manifeste), PostgreSQL (RLS, montants en centimes entiers) avec Drizzle, file pg-boss, WebSocket. Équipe : React + Vite en PWA. Clients : Next.js rendu côté serveur. Design : `tokens.css` et `composants.css` tels quels, emballés en composants React, **sans Tailwind**. Hors connexion : file locale IndexedDB avec identifiant unique par action. Stripe Connect. Tests Vitest et Playwright.

### Le code (commencé le 14 nov. 2026)

- `packages/core` : ce qui est partagé entre le serveur et les appareils. `argent.ts` (montants en centimes entiers, partage en parts égales), `manifeste.ts` (ce que chaque app déclare).
- `apps/api` : le serveur (NestJS). `src/socle/` : base et séparation des restaurants, comptes, connexion (mot de passe, session, code personnel, liens à usage unique, limite d'essais), rôles et droits, registre des apps, événements (`evenements.ts`, réveillé par la base), temps réel (`flux.ts`), messages (`messagerie.ts`), fichiers (`fichiers.ts`), journal. `src/apps/` : `manifestes.ts` (les 14 apps de la phase 1), `carte/` (plats, ingrédients, allergènes, ruptures, horaires, traductions), `salle/` (plan de salle, commandes, cuisine, addition, côté clients par le jeton de la table, service), `reglages/` (pays, matériel et impression, tickets, import). Phase 2, côté serveur seulement : `stocks/` (fiches techniques, stocks, achats), `accueil/` (clients, réservations, file d'attente), `gestion/` (chiffres, contrôle, analyse de la carte, brief du jour), `vente/` (commande en ligne, écran commande prête, écran du passe), `equipe/` (équipe, planning, pointage, tâches, annonces), `factures/`. `src/racine.ts` assemble tout. `migrations/*.sql` est la vérité du schéma. `scripts/demo.mjs` crée un restaurant de démonstration. `test/` : chaque règle du cahier des charges qui est codée a son test.
- **Le modèle d'une app** : un manifeste (droits, événements publiés et écoutés), un calcul pur sans base de données quand il y a des règles (`carte/vue.ts`, `salle/calcul.ts`, `reglages/ticket.ts`, `reglages/import.ts` : réutilisables hors connexion et faciles à tester), un service, une façade HTTP sans règle.
- `apps/staff` : les écrans de l'équipe (React + Vite). `apps/public` : les écrans des clients du restaurant (Next.js, `/t/<jeton>`). Ils lisent `design/system/` tel quel ; leurs ajouts de style sont marqués « Ajout web ».
- **Règles du code** : toute table d'un restaurant porte `compte_id` avec la séparation forcée (RLS) ; on y accède par `base.pourCompte()`, jamais autrement. Une app déclare ses droits et ses événements dans son manifeste, et le registre refuse de démarrer sinon. Un événement se publie dans la même transaction que le changement. Les actions sensibles passent par `noter()` (journal, jamais modifié). Les messages d'erreur disent quoi faire (`erreurs.ts`). Noms du métier en français, sans accents dans le code.
- **Commandes** (à la racine) : `pnpm db:demarrer` (PostgreSQL dans Docker, port 5433), `pnpm db:migrer`, `pnpm test`, `pnpm verifier` (types) ; pour lancer plusieurs séries de tests en même temps, donner à chacune sa base : `FEEDY_TEST_DB=feedy_test_x pnpm vitest run test/x.test.ts`, `pnpm dev` (l'API, port 3000), `pnpm --filter @feedy/staff dev` (équipe, port 5173), `pnpm --filter @feedy/public dev` (clients, port 5174), `node apps/api/scripts/demo.mjs` (données de démonstration, affiche les adresses et les identifiants). Le lanceur d'aperçu de l'app Claude ne peut pas lancer ces serveurs depuis le Bureau : les lancer dans un terminal.
- **Écarts avec la stack décidée, à connaître** : le bus d'événements est une table (`evenements`) lue par un distributeur maison que la base réveille (pas pg-boss) ; le temps réel passe par des flux Server-Sent Events (pas WebSocket) ; le paiement passe par un prestataire simulé (`salle/prestataire.ts`), Stripe se branche sur cette interface et demande ses clés ; les e-mails s'affichent dans la console (`TransportConsole`) ; les photos sont rangées sur le disque (`apps/api/stockage/`). **Pas encore fait** : menus et formules, horaires d'ouverture de l'établissement, regrouper des tables, lecture d'un PDF ou d'une photo à l'import, double vérification à la connexion, SMS, reçu par e-mail et note de frais, Corbeille générale.

## Design : le système « Saison » repris de Moni (décidé par Baptist le 14 nov. 2026, ne pas réinventer)

Feedy reprend le design system de l'app Moni, déjà en production. **Tout ce qui avait été conçu avant pour Feedy (palette « Chocolat », Bricolage Grotesque, IBM Plex Sans, composants `fd-*` de la première version) est abandonné.**

**À lire avant de toucher à une interface** :
- `design/moni/DESIGN-SAISON.md` : le résumé du design « Saison » ;
- `design/moni/UIUX/` : l'étude (`COMPTE-RENDU.md`), les règles (`references/regles-design-ios.md`) et les maquettes (`figma/*.html`, dont `systeme.html`, `composants.html`, `composants2.html`, `typo.html`) ;
- `design/moni/code/` : le code SwiftUI d'origine (`Colors.swift`, `Typography.swift`, `Components.swift`, `Saison.swift`…) ;
- `design/system/tokens.css` : ces valeurs portées pour le web (`--fd-*`). C'est la source des couleurs, tailles et rayons de Feedy ;
- `design/system/composants.css` : les composants de Moni portés pour le web (classes `fd-*`), démonstration dans `design/system/index.html` ;
- `design/logo/` : le logo (bol adouci + « feedy » en minuscules, Gabarito 800), planche `logo.html`.

### Règles

- **Tout passe par les jetons** de `design/system/tokens.css` et **les composants** de `composants.css`. Aucune valeur en dur ; s'il manque un composant, l'ajouter au système en le marquant « Ajout web ». On ne change pas une valeur de Moni sans décision de Baptist.
- **Teinte** : le haut de chaque écran prend une teinte, et une **feuille blanche arrondie** (rayon 34) tombe dessus. Chez Moni la teinte suivait le mois ; **chez Feedy c'est un réglage** (12 teintes reprises de Moni, claires et sombres, attribut `data-tint`, « brique » par défaut). Pas de couleur automatique par mois.
- **Clair** : fond blanc, blocs `#F5F2EE`, texte `#1B1714` / `#6F6760`, action à l'encre `#1B1714`. **Sombre (« Nuit »)** : `#0E0F12`, surfaces `#17191E`, action ambre `#FFB547`.
- **Vert et rouge uniquement pour les statuts**, orange pour « attention ». Toujours avec un mot ou une icône.
- **Polices** : Gabarito 800 (titres, noms, montants) et Figtree (texte), fichiers dans `design/fonts/`. Chiffres tabulaires.
- **Rayon 18** pour les blocs et les boutons, 14 pour les lignes, marges de 20, **pas d'ombres** (sauf une barre flottante).
- **Icônes Lucide** (vraies icônes, v0.460.0, licence ISC, dans `design/icons/lucide/`, planche `design/icons/lucide-sprite.svg`), jamais un caractère à la place d'une icône.
- **Deux densités** : « confort » = les mesures de Moni, pour le doigt (défaut) ; « dense » (`data-density="dense"`) = échelle fine pour le PC et la tablette au stylet (texte 13, lignes 38 px, boutons 32 px, coins 6 à 14). Les tailles passent par les jetons `--fd-btn-h`, `--fd-row-h`, etc. En dense, les cibles passent sous 44 px : ne pas l'utiliser pour un écran au doigt.
- **Textes** : typographie française (’ « » espaces insécables), pas de capitales décoratives ni de « → », verbes d'action clairs. Ton : `docs/TON.md`.
- **Accessibilité** : contraste mesuré, focus visible, vrais contrôles, cibles de 44 px au doigt.

### Points à trancher avec Baptist

- **Structure d'un écran PC : menu à gauche** (classes `fd-app`, `fd-side`, `fd-nav-item`, `fd-app-sheet`, `fd-app-head`). Une colonne teintée porte le logo et la navigation, le contenu tient sur une feuille blanche. L'élément en cours est un fond clair discret et du gras, **pas une pilule foncée**. Sur PC, éviter ce qui fait « gros » ou « enfant » : grosses pilules, coins très ronds, formes pleines partout, écrans surchargés (trois colonnes avec tableau, refusé).
- **Briques disponibles** (`composants.css`) : écran et feuille, structure PC, titres, bloc, boutons, pilules, étiquettes, pastilles, listes, jauges, barre flottante, état vide, champs, interrupteur, tableau, onglets (`fd-tabs`), menu (`fd-menu`), fenêtre (`fd-dialog`, élément natif `<dialog>`), message (`fd-toast`), infobulle (`data-tip` + `aria-label`), pagination (`fd-pager`), chargement (`fd-skeleton`, `fd-spinner`), bandeau (`fd-banner`), compteur de quantité (`fd-stepper`), avatar (`fd-avatar`), plat et fiche (`fd-dish`, `fd-fiche`), options (`fd-options`), ligne de commande et totaux (`fd-cart-line`, `fd-sum`), étapes (`fd-steps`), pavé de saisie (`fd-keypad`), plan de salle (`fd-plan`, `fd-spot`), bon de cuisine (`fd-bon`), zone de dépôt (`fd-drop`), pastille de teinte (`fd-swatch`), vignette (`fd-thumb`), grille de formulaire (`fd-form`), message sur un plat (`fd-note`). L'ombre (`--fd-shadow-float`) ne sert qu'à ce qui flotte.
- Le tableau (`fd-table`) reste une proposition (« Ajout web ») : à valider par Baptist avant de s'en servir.
- **Pastilles de catégorie : des icônes Lucide, pas d'emojis** (Moni utilise des emojis, Feedy non). Une icône posée sur un pastel n'est **jamais noire** : elle prend l'encre du pastel (`--fd-pastel-N-ink`), la même teinte en foncé.
- Les champs et l'interrupteur n'existent pas chez Moni : ils ont été dessinés dans son esprit (« Ajout web »), à valider.
- Côté clients du restaurant (carte QR, réservation, commande en ligne), c'est la marque du restaurant qui s'affiche : Feedy n'y met que « Propulsé par feedy ».
