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

Les apps de la phase 2, la caisse et celles de la phase 3 ne sont pas activées d'office : Réglages, onglet « Apps et session ».
En développement, les e-mails s'affichent dans la console du serveur, et le paiement est simulé (boutons « Mode démonstration »).

## Ce qui est sûr

- **Le serveur** : chaque règle codée a un test, joué contre une vraie base. `pnpm test` à la racine.
- **Les écrans de la phase 1**, vus dans un navigateur : connexion, carte, établissement, équipe et droits, service, plan de salle, cuisine, prise de commande ; côté clients : carte, addition, suivi.

- **Caisse et phase 3, passées dans un navigateur sans fenêtre le 14 nov. 2026** (compte et liens : `docs/COMPTE-DEMO.md`) :
  - tous les écrans de l'équipe et tous leurs onglets s'ouvrent, sans erreur ni débordement, sur PC et à 390 px ;
  - parcours joués jusqu'au bout : caisse (ouvrir une session, vendre au comptoir, payer en espèces avec monnaie rendue, ticket, fermer avec un écart, clôturer la journée) ; addition (« Encaisser à la caisse », « Porter sur une chambre » avec un mauvais nom) ; soirée côté client (réserver, paiement simulé, code du billet) ; devis (lire, accepter) ; borne (commander, payer, numéro, retour à l'accueil) ; chambre d'hôtel (commander, porter sur la chambre avec un mauvais puis le bon nom).
  - Ce passage est fait par un script : il dit que ça marche, pas que c'est beau. Quelques captures ont été regardées (caisse, vente au comptoir, dépenses, campagne, hygiène, billet).

## Ce qui n'a pas été essayé, ou seulement ouvert

Pour la caisse et la phase 3, les écrans ci-dessous ont été ouverts, mais leurs formulaires n'ont pas été remplis, sauf les parcours cités plus haut : fidélité, campagnes, événements (côté équipe), mise en place, hygiène, anti-gaspillage, dépenses, prévisions, paie, groupe, plateformes, marques, connexions, livraison, bornes, hôtel et site (côté équipe). Côté clients, jamais ouverts avec un vrai lien : carte de fidélité, désinscription, site publié, suivi de livraison.

Tous les écrans de la phase 2, de la caisse et de la phase 3 compilent, mais presque aucun n'a été ouvert dans un navigateur. Ils ont été écrits sans maquette, d'après le système de design et les écrans de la phase 1.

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
| Logo | `/reglages` | Déposer un logo, enregistrer, ouvrir une page de client : il remplace les initiales ; un logo large ou sombre |
| Caisse | `/caisse` | Ouvrir une session avec 100 €, la fermer en comptant 98 € : « 2,00 € manquants » |
| Vente au comptoir | `/caisse/vente` | Vendre un plat, payer en espèces avec 20 €, vérifier la monnaie rendue ; le panier part en cuisine avant le paiement |
| Tickets de caisse | `/caisse/tickets` | Annuler un ticket, ouvrir le ticket d'annulation ; un remboursement partiel |
| Clôtures | `/caisse/clotures` | Clôturer avec une session ouverte (refus), puis la fermer et clôturer ; l'export |
| Réglages de la caisse | `/caisse/reglages` | Retirer « Espèces » : l'écran de paiement ne la propose plus |
| Addition, gestes ajoutés | `/commandes/<id>/addition` | « Encaisser à la caisse » (visible si une caisse est ouverte) ; « Porter sur une chambre » (visible si l'app Hôtels est activée) |
| Fidélité | `/fidelite` | Régler en tampons, ajouter une récompense, chercher un client et voir sa carte |
| Campagnes | `/campagnes`, `/campagnes/nouvelle` | Un modèle en SMS et son coût estimé ; « Les anniversaires du jour » envoyée toute seule ; les résultats |
| Soirées | `/soirees`, `/soirees/entree` | Créer une soirée à deux options, publier, annuler ; valider deux fois le même code à l'entrée |
| Événements privés | `/evenements` | Une demande de traiteur, un devis, l'envoi, l'acompte, la confirmation |
| Mise en place | `/mise-en-place`, `/mise-en-place/reglages` | Cocher la liste du jour au doigt ; noter un reste ; une étiquette |
| Hygiène | `/hygiene` | Relever un frigo hors norme (commentaire exigé) ; un refroidissement ; un produit reçu ; l'export |
| Anti-gaspillage | `/anti-gaspillage` | Noter une perte, lire son coût par raison |
| Dépenses | `/depenses` | Une charge, une charge qui revient, le résultat du mois, le seuil, la trésorerie (saisir le solde) |
| Prévisions | `/previsions` | Les sept jours ; prévu et réel ; un événement local |
| Paie | `/paie` | Le mois précédent, les anomalies, l'export ; clôturer puis rouvrir avec un motif |
| Groupe | `/groupe` | Les chiffres consolidés sur 7 jours ; copier une carte, pousser un prix |
| Plateformes de livraison | `/plateformes` | Relier la plateforme simulée, envoyer une commande d'essai, l'accepter |
| Marques virtuelles | `/marques` | Créer une enseigne, deux plats, les bons de cuisine |
| Connexions | `/connexions` | Créer une clé d'accès : montrée une seule fois |
| Livraison | `/livraison`, `/livraison/mes-courses` | Un livreur au planning, une commande prête, « Confier » ; côté livreur sur téléphone : partir, remettre |
| Bornes | `/bornes` | Ajouter une borne, copier son adresse, la mettre hors service |
| Hôtel | `/hotel` | Ajouter la chambre 12, ouvrir un séjour, lire la note |
| Site du restaurant | `/site` | Choisir une adresse, écrire une présentation, publier |

### Clients (apps/public)

| Page | Adresse | À essayer d'abord |
| --- | --- | --- |
| Réserver | `/r/<jeton>` | Un créneau complet et la liste d'attente ; sans accord e-mail ; modifier puis annuler |
| File d'attente | `/r/<jeton>/file` | S'inscrire, recharger la page, « votre table est prête » |
| Commander en ligne | `/c/<lien>` | Retrait puis livraison ; hors zone ; minimum non atteint ; paiement refusé puis réessayé |
| Suivre sa commande | `/suivi/<jeton>` | Les étapes sans recharger ; une commande refusée |
| Menus | `/t/<jeton>/formule/<id>`, `/c/<lien>/formule/<id>` | Composer un menu, le retirer ; en ligne, passer de retrait à livraison |
| Donner son avis | `/avis/<jeton>` | Un lien neuf, puis le même lien déjà utilisé |
| Soirée et billet | `/soirees/<jeton>`, `/billets/<lien>` | Réserver une soirée payante, « Paiement accepté » en mode démonstration, le code du billet ; annuler |
| Désinscription | `/desinscription/<jeton>` | Ouvrir le lien deux fois |
| Carte de fidélité | `/fidelite/<lien>` | Le solde, les récompenses, l'historique |
| Devis | `/devis/<lien>` | Accepter un devis, rouvrir son lien |
| Borne | `/borne/<jeton>` | Commander, payer en simulé, laisser l'écran inactif : retour à l'accueil |
| Commande depuis une chambre | `/hotel/<jeton>` | « Porter sur ma chambre » avec un mauvais nom, puis le bon |
| Site du restaurant | `/site/<slug>` | Un site publié : horaires, annonces, boutons Réserver et Commander |
| Suivi de livraison | `/livraison/<jeton>` | Après le départ du livreur : étapes, code de remise, heure estimée |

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
- **Caisse** : elle marche et dit « non certifié » partout ; l'export est celui de Feedy, pas un format légal.
- **Plateformes de livraison, logiciels d'hôtel, formats de paie** : simulés derrière une interface. L'export de paie est un CSV générique.
- **Remboursement d'un billet de soirée** : noté, rien n'est commandé chez le prestataire.
- **Nom de domaine du site** : enregistré, rien ne le fait pointer vers Feedy.
- **Taux de TVA, seuils d'hygiène, règles du travail, mentions légales** : écrits de bonne foi, à faire valider par un comptable et un juriste belges.

## Ce qui n'existe pas encore


- La certification de la caisse (elle marche, et dit « non certifié »).
- Les vraies plateformes de livraison, les vrais logiciels d'hôtel et de paie : simulés côté serveur.
- Les sous-recettes, les dates limites et les lots.
- Le code promo, la précommande d'un groupe, la lecture d'un PDF ou d'une photo à l'import.
- Les menus et formules à la borne et depuis une chambre ; le sélecteur de langue de la page de chambre.
- Payer avec une carte cadeau et rattacher un client fidèle depuis l'écran d'addition (le serveur le sait, aucun écran ne le propose).
- Les zones de livraison ; le code QR du billet (le code s'affiche en lettres) ; la lecture d'un billet par caméra ; la météo des prévisions.
- Modifier une campagne en brouillon ; une page « Retrouver ma carte de fidélité ».

## Petites choses relevées en écrivant les écrans

- Les dates saisies (soirées, campagnes, refroidissement) sont lues à l'heure de l'appareil ; les pages des clients de la phase 3 écrivent à l'heure de Paris et en euros, faute de fuseau et de monnaie dans les réponses.
- Les pages du billet et de la désinscription n'ont pas la teinte du restaurant.
- La session de caisse en cours demande le droit d'encaisser : qui a seulement le droit de voir ne la voit pas.
- Un ticket de caisse ne dit pas s'il a déjà été annulé ou remboursé : c'est le refus du serveur qui l'explique.
- « Mes courses » s'affiche dans le menu de tout le monde.
- La trésorerie utilise le tableau (`fd-table`), qui n'est pas encore validé.
- Le menu de gauche devient long : la famille « Salle » compte 14 entrées quand tout est activé. À revoir avec Baptist.
- Sur PC, le formulaire d'une campagne finit par deux boutons sur toute la largeur.
- Une vente au comptoir laissée sans paiement reste une commande ouverte, déjà partie en cuisine.
