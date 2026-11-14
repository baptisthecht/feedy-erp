# Ce qu'il reste à essayer

> Baptist a décidé de tout développer, puis de tout tester à la fin (14 nov. 2026). Cette liste dit ce qui a été vérifié et ce qui ne l'a pas été, pour savoir par où commencer.
> Les choix faits en codant, à confirmer, sont dans `docs/DECISIONS.md`.

## Pour lancer

À la racine, Docker lancé, une commande par terminal :

1. `pnpm db:demarrer` puis `pnpm db:migrer`
2. `pnpm dev` (le serveur, port 3000)
3. `pnpm --filter @feedy/staff dev` (l'équipe, http://localhost:5173)
4. `pnpm --filter @feedy/public dev` (les clients, http://localhost:5174)
5. `node apps/api/scripts/demo.mjs` : crée un restaurant de démonstration, affiche l'e-mail, le mot de passe et les adresses des tables.
6. `node apps/public/scripts/demo-phase2.mjs` : ajoute réservation, file d'attente et commande en ligne, affiche leurs adresses.

Les apps de la phase 2 ne sont pas activées d'office : Réglages, onglet « Apps et session ».
En développement, les e-mails s'affichent dans la console du serveur, et le paiement est simulé (boutons « Mode démonstration »).

## Ce qui est sûr

- **Le serveur** : chaque règle codée a un test, joué contre une vraie base. `pnpm test` à la racine.
- **Les écrans de la phase 1**, vus dans un navigateur : connexion, carte, établissement, équipe et droits, service, plan de salle, cuisine, prise de commande ; côté clients : carte, addition, suivi.

## Ce qui n'a jamais été vu à l'écran

Tous les écrans de la phase 2 compilent, mais presque aucun n'a été ouvert dans un navigateur. Ils ont été écrits sans maquette, d'après le système de design et les écrans de la phase 1.

### Équipe (apps/staff)

| Écran | Adresse | À essayer d'abord |
| --- | --- | --- |
| Fiches techniques | `/fiches` | Saisir « 1,5 kg » et « 75 cl » ; le coût et la marge d'un plat ; un rôle sans le droit de voir les coûts |
| Stocks | `/stocks` | Noter une perte ; l'inventaire sur tablette, un produit compté dans deux lieux, la clôture |
| Achats | `/achats` | La commande proposée ; passer une commande, la recevoir avec un écart, saisir la facture |
| Réservations | `/reservations` | Prendre, déplacer, attribuer une table, marquer arrivée et absente ; un créneau complet |
| File d'attente | `/file-d-attente` | Inscrire deux groupes, en prévenir un, l'installer |
| Clients | `/clients` | Créer deux fiches, les fusionner, exporter, effacer |
| Chiffres | `/chiffres`, `/chiffres/jour` | Cliquer un chiffre et comparer avec le total de ses additions ; les exports ; les barres en téléphone |
| Contrôle | `/controle` | Le tableau par serveur (7 colonnes) en largeur moyenne ; les seuils |
| Analyse de la carte | `/analyse-de-la-carte` | Les quatre groupes ; « Essayer un prix » |
| Brief du jour | `/brief` | L'aperçu du matin et du soir |
| Factures | `/factures` | Facturer une addition réglée, puis l'avoir, l'envoi, le fichier |
| Commandes en ligne | `/commandes-en-ligne` | Une commande qui arrive sans recharger ; la pause ; refuser |
| Écran du passe | `/passe` | Une table avec un plat manquant, puis prête |
| Commandes prêtes | `/commandes-pretes`, `/pretes/<jeton>` | L'affichage mural ouvert sans être connecté |
| Tables regroupées | `/commandes/<id>/tables` | Joindre, réunir deux tables occupées, séparer avec des plats |
| Équipe | `/equipe` | Congés, pourboires, départ d'un employé ; vu en partie par le gérant seulement |
| Planning | `/planning` | La grille de la semaine, publier, un échange ; la vue d'un employé |
| Pointage | `/pointage`, `/pointage/tablette` | Pointer avec un code ; corriger ; valider la semaine |
| Tâches | `/taches` | Créer la liste « Ouverture » et la cocher |
| Annonces | `/annonces` | Publier une annonce importante, la lire avec un compte de serveur |
| Formules | `/formules`, `/commandes/<id>/formules` | Créer un menu à deux étapes ; un plat épuisé dans une étape ; le commander, l'envoyer, l'annuler |
| Comptabilité | `/comptabilite` | Le journal d'un mois ; un export ; clôturer un mois puis « Comparer avec aujourd'hui » ; un compte de comptable |
| Avis | `/avis` | Répondre à un avis avec un modèle ; les réglages |
| Abonnement | `/abonnement` | Passer d'un forfait aux apps à la carte ; résilier ; récupérer ses données |

### Clients (apps/public)

| Page | Adresse | À essayer d'abord |
| --- | --- | --- |
| Réserver | `/r/<jeton>` | Un créneau complet et la liste d'attente ; sans accord e-mail ; modifier puis annuler |
| File d'attente | `/r/<jeton>/file` | S'inscrire, recharger la page, « votre table est prête » |
| Commander en ligne | `/c/<lien>` | Retrait puis livraison ; hors zone ; minimum non atteint ; paiement refusé puis réessayé |
| Suivre sa commande | `/suivi/<jeton>` | Les étapes sans recharger ; une commande refusée |
| Menus | `/t/<jeton>/formule/<id>`, `/c/<lien>/formule/<id>` | Composer un menu, le retirer ; en ligne, passer de retrait à livraison |
| Donner son avis | `/avis/<jeton>` | Un lien neuf, puis le même lien déjà utilisé |

### Partout

- La largeur de téléphone (390 px) et de tablette (1024 px) : débordements, fenêtres trop hautes.
- Un compte de serveur : il ne doit voir ni les chiffres, ni le taux horaire d'un collègue.
- Le thème sombre (seules la cuisine et le passe sont sombres aujourd'hui).
- Un vrai téléphone, une vraie tablette, un lecteur d'écran, une vraie coupure de réseau.
- Les états « app pas activée » et « votre rôle ne permet pas ».

## Ce qui n'est pas réel

- **Paiement** : simulé. Stripe se branche dans `apps/api/src/apps/salle/prestataire.ts` ; il faut les clés de test.
- **E-mails et SMS** : écrits, pas envoyés (console en développement). Les SMS n'ont pas de transport du tout.
- **Acompte de réservation** : affiché, jamais prélevé.
- **Facture électronique** : le fichier est produit, pas validé officiellement, et rien ne part par Peppol.
- **Remboursement** d'une commande en ligne refusée : le paiement est seulement marqué remboursé.
- **Taux de TVA, règles du travail, mentions légales** : écrits de bonne foi, à faire valider par un comptable et un juriste belges.

## Ce qui n'existe pas encore


- La certification de la caisse (elle marche, et dit « non certifié »).
- Les vraies plateformes de livraison, les vrais logiciels d'hôtel et de paie : simulés côté serveur.
- Les sous-recettes, les dates limites et les lots.
- Le code promo, la précommande d'un groupe, la lecture d'un PDF ou d'une photo à l'import.
