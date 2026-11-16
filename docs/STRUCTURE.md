# Structure de Feedy

> Tout ce que Feedy propose, rangé en apps. Validée par Baptist le 14 nov. 2026.
> Fichier généré par `docs/outils/structure.py` : c'est là qu'on modifie la liste. Vue en page : `design/structure.html`.

**55 apps** dans **9 familles**, sur **8 moteurs** communs.

## Les trois phases

| Phase | Idée | Apps |
| --- | --- | --- |
| 1 | Le module d'accroche : le client commande et paie à table, la cuisine reçoit le bon. Feedy s'ajoute à la caisse existante. | Service, Plan de salle, Prise de commande, Addition, Carte QR, Commande à table, Paiement à table, Écran cuisine, Carte, Établissements, Utilisateurs et droits, Matériel, Packs pays, Import |
| 2 | Feedy remplace la caisse et gère tout le restaurant. | Caisse, Réservations, Commande en ligne, Avis, Fiches techniques, Stocks, Achats, Planning, Pointage, Équipe, Clients, Chiffres, Comptabilité, Factures, Abonnement, Plateformes de livraison, File d'attente, Écran commande prête, Écran du passe, Tâches et consignes, Annonces, Brief du jour, Analyse de la carte, Contrôle |
| 3 | Les apps qui font la différence une fois le reste en place. | Site du restaurant, Fidélité et cartes cadeaux, Mise en place, Hygiène, Paie, Campagnes, Événements, Dépenses, Connexions, Livraison, Soirées à thème, Prévisions, Groupe, Anti-gaspillage, Borne de commande, Marques virtuelles, Hôtels |

## Ce qui se vend

Les apps ci-dessous dépendent trop les unes des autres pour être vendues une par une. On vend **un socle, compris dans tout abonnement, et neuf apps**. Une app vendue n'a besoin que du socle : elle se prend seule. Décidé avec Baptist le 16 nov. 2026 ; les prix ne sont pas fixés.

| Ce qu'on vend | Pour quoi faire | Ce qu'elle contient |
| --- | --- | --- |
| **Feedy Salle** (le socle) | De quoi tenir un service, de la carte à l'addition. Compris dans tout abonnement. | Établissements, Utilisateurs et droits, Packs pays, Abonnement, Matériel, Carte, Import, Plan de salle, Service, Prise de commande, Écran cuisine, Addition, Clients, Chiffres, Équipe |
| **Caisse** | Encaisser au comptoir, clôturer la journée, facturer et préparer la comptabilité. | Caisse, Factures, Comptabilité |
| **QR à table** | Les clients lisent la carte, commandent et paient depuis leur téléphone, à table ou depuis leur chambre. | Carte QR, Commande à table, Paiement à table, Hôtels |
| **Vente à emporter** | La commande en ligne, la livraison, la borne, les plateformes et les marques virtuelles. | Commande en ligne, Écran commande prête, Livraison, Borne de commande, Plateformes de livraison, Marques virtuelles |
| **Réservations** | Les réservations, la file d'attente, les soirées à billets et les événements privés. | Réservations, File d'attente, Événements, Soirées à thème |
| **Fidélisation** | La fidélité, les campagnes par e-mail et SMS, et les avis. | Fidélité et cartes cadeaux, Campagnes, Avis |
| **Cuisine** | Les fiches techniques, les stocks, les achats, la mise en place, l'hygiène et l'anti-gaspillage. | Fiches techniques, Stocks, Achats, Mise en place, Hygiène, Anti-gaspillage, Écran du passe |
| **Équipe** | Le planning, le pointage, les tâches, les annonces et la préparation de la paie. | Planning, Pointage, Tâches et consignes, Annonces, Paie |
| **Pilotage** | Le brief du jour, l'analyse de la carte, le contrôle, les prévisions et les dépenses. | Brief du jour, Analyse de la carte, Contrôle, Prévisions, Dépenses |
| **Réseau** | Plusieurs établissements, le site du restaurant et les connexions avec d'autres logiciels. | Groupe, Site du restaurant, Connexions |

Trois forfaits possibles : **Essentiel** : Le socle seul. **Service** : Le socle, la Caisse, le QR à table et les Réservations. **Complet** : Le socle et les neuf apps.

Dans la suite de ce document, « app » désigne chacun des 55 éléments ; dans le logiciel et pour le restaurateur, « app » désigne ce qui se vend.

## Les apps

### Salle et service

Ce que l'équipe de salle utilise pendant le service.

#### Service

La vue d'ensemble du service en cours.

- Tables à traiter, en cours et libres
- Chiffres du service : couverts, encaissé, attente des plats
- Alertes : retards, ruptures, additions demandées
- Réservations et commandes en ligne à venir

*Pour* : Gérant, Salle. *Sur* : PC, Tablette, Téléphone. *Phase* : 1.

#### Plan de salle

Le dessin de la salle et l'état de chaque table.

- Zones (salle, terrasse, étage) et tables à placer soi-même
- État de chaque table en couleur et en mots
- Regrouper ou séparer des tables
- Attribuer une table à un serveur

*Pour* : Gérant, Salle. *Sur* : PC, Tablette. *Phase* : 1.

#### Prise de commande

Le serveur prend la commande à la table.

- Choisir les plats, les options et les cuissons
- Notes et allergies pour la cuisine
- Envoyer en cuisine par service (entrées, plats, desserts)
- Modifier ou annuler une ligne
- Fonctionne sans connexion, puis se resynchronise

*Pour* : Salle. *Sur* : Tablette, Téléphone. *Phase* : 1. *A besoin de* : Carte.

#### Addition

Préparer l'addition et la partager.

- Diviser en parts égales, par personne ou par plat
- Remises, offerts, pourboires
- Acomptes et titres-restaurant
- Ticket imprimé ou envoyé par e-mail

*Pour* : Salle. *Sur* : Tablette, Téléphone, PC. *Phase* : 1. *A besoin de* : Prise de commande.

#### Caisse

Encaisser et rester en règle avec le fisc.

- Carte bancaire, espèces, titres-restaurant, paiement mixte
- Vente au comptoir, sans table
- Fond de caisse, clôture de journée, ticket Z
- Conformité fiscale du pays (NF525 en France, boîte noire en Belgique)
- Tiroir-caisse, imprimante et terminal de paiement

*Pour* : Gérant, Salle. *Sur* : Tablette, PC. *Phase* : 2. *A besoin de* : Addition, Packs pays.

#### Plateformes de livraison

Les commandes Uber Eats, Deliveroo et autres arrivent dans Feedy.

- Une seule tablette au lieu d'une par plateforme
- La carte et les ruptures envoyées à toutes les plateformes
- Les commandes partent en cuisine comme les autres
- Chiffres par plateforme, commissions comprises

*Pour* : Gérant, Salle. *Sur* : Tablette, PC. *Phase* : 2. *A besoin de* : Carte, Écran cuisine.

#### Livraison

Pour les restaurants qui livrent eux-mêmes.

- Attribuer les commandes aux livreurs
- Tournées et suivi sur une carte
- Le client voit où en est sa commande
- Preuve de remise

*Pour* : Gérant, Salle. *Sur* : Téléphone, PC. *Phase* : 3. *A besoin de* : Commande en ligne, Équipe, Addition.

### Côté clients

Ce que voient les clients du restaurant, sur leur téléphone ou sur le web. La marque affichée est celle du restaurant.

#### Carte QR

La carte du restaurant sur le téléphone du client, en scannant un code.

- Un code par table
- Photos, descriptions, allergènes calculés d'après les ingrédients
- Plusieurs langues
- Plats épuisés ou désactivés : masqués ou grisés tout seuls, au choix du restaurateur
- Filtres par allergie et par régime (végétarien, sans gluten, halal)
- Aux couleurs du restaurant

*Pour* : Client du restaurant. *Sur* : Téléphone. *Phase* : 1. *A besoin de* : Carte.

#### Commande à table

Le client commande depuis son téléphone, sans attendre le serveur.

- Panier commun à toute la table
- Options, cuissons, remarques
- Recommander un verre ou un dessert en cours de repas
- Appeler le serveur
- « Tout se passe bien ? » : un retour discret pendant le repas, pour rattraper un problème avant l'avis en ligne
- Suivi de la commande après l'envoi ; le restaurant choisit s'il affiche le temps estimé et le suivi plat par plat

*Pour* : Client du restaurant. *Sur* : Téléphone. *Phase* : 1. *A besoin de* : Carte QR, Écran cuisine.

#### Paiement à table

Le client paie depuis son téléphone et partage l'addition.

- Payer sa part, un montant ou toute l'addition
- Pourboire : le restaurateur règle les pourcentages proposés et celui qui est choisi d'avance
- Reçu par e-mail
- Note de frais : une facture avec TVA envoyée d'un geste au client professionnel
- Apple Pay, Google Pay, carte bancaire

*Pour* : Client du restaurant. *Sur* : Téléphone. *Phase* : 1. *A besoin de* : Addition.

#### Réservations

Réserver une table en ligne, et gérer le carnet côté restaurant.

- Page de réservation et bouton à poser sur un site
- Créneaux, capacité, durée d'un repas
- Confirmation et rappel par e-mail ou SMS
- Acompte ou empreinte de carte contre les absences
- Liste d'attente
- Précommande : choisir son menu à l'avance, pratique pour les groupes
- Carnet du jour et attribution des tables

*Pour* : Client du restaurant, Gérant, Salle. *Sur* : Site public, Téléphone, PC, Tablette. *Phase* : 2. *A besoin de* : Plan de salle.

#### Commande en ligne

Commander à emporter ou en livraison.

- Retrait sur place ou livraison
- Créneaux et délais de préparation
- Zones et frais de livraison
- Paiement en ligne
- Suivi de la commande pour le client
- Accepter, refuser ou mettre en pause côté restaurant

*Pour* : Client du restaurant, Gérant, Salle. *Sur* : Site public, Téléphone, PC, Tablette. *Phase* : 2. *A besoin de* : Carte, Écran cuisine.

#### Site du restaurant

Un site vitrine prêt à l'emploi.

- Présentation, horaires, plan d'accès
- La carte, toujours à jour
- Boutons Réserver et Commander
- Nom de domaine du restaurant

*Pour* : Client du restaurant, Gérant. *Sur* : Site public. *Phase* : 3. *A besoin de* : Carte.

#### Avis

Demander un avis après la visite et y répondre.

- E-mail ou SMS le lendemain
- Note et commentaire privés
- Invitation à publier sur Google quand l'avis est bon
- Répondre aux avis depuis Feedy

*Pour* : Client du restaurant, Gérant. *Sur* : Téléphone, PC. *Phase* : 2. *A besoin de* : Clients.

#### Fidélité et cartes cadeaux

Récompenser les habitués et vendre des bons.

- Points ou tampons
- Récompenses
- Cartes cadeaux à offrir
- Solde utilisable en caisse et en ligne

*Pour* : Client du restaurant, Gérant. *Sur* : Téléphone, PC. *Phase* : 3. *A besoin de* : Clients, Addition.

#### File d'attente

Accueillir sans réservation, sans faire attendre debout.

- Le client s'inscrit en arrivant, ou en scannant un code
- Temps d'attente estimé
- SMS quand la table est prête
- Liste du jour côté salle

*Pour* : Client du restaurant, Salle. *Sur* : Téléphone, Tablette. *Phase* : 2. *A besoin de* : Plan de salle.

#### Écran commande prête

Les numéros des commandes à emporter, en préparation et prêtes.

- Mise à jour toute seule depuis la cuisine
- Aux couleurs du restaurant
- Annonce sonore possible

*Pour* : Client du restaurant. *Sur* : Écran. *Phase* : 2. *A besoin de* : Écran cuisine.

#### Soirées à thème

Vendre des places à l'avance.

- Saint-Valentin, réveillon, dégustation, concert
- Menu unique et nombre de places limité
- Paiement à la réservation
- Liste des participants

*Pour* : Client du restaurant, Gérant. *Sur* : Site public, Téléphone, PC. *Phase* : 3. *A besoin de* : Clients.

### Cuisine

Ce qui se passe derrière le passe.

#### Écran cuisine

Les bons de commande à l'écran, à la place du papier.

- Bons par ordre d'arrivée, avec le temps écoulé
- Étapes : à faire, en cours, prêt
- Postes séparés (chaud, froid, bar, pâtisserie)
- Allergies bien visibles
- Commandes sur place, à emporter et en livraison au même endroit
- Prévenir la salle quand c'est prêt

*Pour* : Cuisine. *Sur* : Écran, Tablette. *Phase* : 1. *A besoin de* : Prise de commande.

#### Fiches techniques

La recette de chaque plat, avec son coût.

- Ingrédients et quantités
- Coût de revient et marge du plat
- Étapes et photos de dressage

*Pour* : Gérant, Cuisine. *Sur* : PC, Tablette. *Phase* : 2. *A besoin de* : Carte, Stocks.

#### Mise en place

Ce qu'il faut préparer avant le service.

- Liste de préparation selon les réservations et les ventes habituelles
- Cocher ce qui est fait
- Étiquettes avec date limite

*Pour* : Cuisine. *Sur* : Tablette. *Phase* : 3. *A besoin de* : Fiches techniques.

#### Hygiène

Les relevés obligatoires, sans classeur.

- Températures des frigos
- Plan de nettoyage
- Traçabilité des produits reçus
- Historique à montrer en cas de contrôle

*Pour* : Gérant, Cuisine. *Sur* : Tablette, PC. *Phase* : 3.

#### Écran du passe

Faire partir ensemble les plats d'une même table.

- Vue par table, tous postes confondus
- Ce qui est prêt et ce qui manque encore
- Signal à la salle quand la table peut partir

*Pour* : Cuisine, Salle. *Sur* : Écran. *Phase* : 2. *A besoin de* : Écran cuisine.

### Carte, stocks et achats

Ce qu'on vend, ce qu'on a, ce qu'on commande.

#### Carte

Tout ce que le restaurant vend, au même endroit.

- Plats, boissons, catégories
- Options, suppléments, cuissons
- Menus et formules
- Prix selon le canal (sur place, à emporter, livraison)
- Disponibilité selon l'heure et le jour
- Photos, descriptions, traductions
- Ingrédients de chaque plat, avec leurs allergènes : ceux du plat se calculent tout seuls
- Un ingrédient en rupture désactive tous les plats qui en contiennent, et toute l'équipe est prévenue
- Réactiver un plat avec un message affiché sur la carte (« le cheddar est remplacé par de l'emmental aujourd'hui »)
- Marquer un plat ou un ingrédient épuisé d'un geste

*Pour* : Gérant. *Sur* : PC, Tablette. *Phase* : 1.

#### Stocks

Savoir ce qu'il reste, sans compter tous les jours.

- Le stock baisse tout seul à chaque vente
- Un ingrédient à zéro rend indisponibles tous les plats qui en contiennent, partout (carte, commande, plateformes)
- Inventaire
- Pertes et casse
- Alertes de stock bas
- Valeur du stock

*Pour* : Gérant, Cuisine. *Sur* : PC, Tablette. *Phase* : 2. *A besoin de* : Fiches techniques.

#### Achats

Commander chez les fournisseurs et suivre les livraisons.

- Fournisseurs et leurs prix
- Commandes proposées selon le stock et les ventes
- Réception et écarts
- Factures des fournisseurs

*Pour* : Gérant. *Sur* : PC. *Phase* : 2. *A besoin de* : Stocks.

### Équipe

Les personnes, leurs horaires et leur paie.

#### Planning

Les horaires de la semaine.

- Créer le planning par poste
- Chaque employé voit ses horaires sur son téléphone
- Échanges et remplacements
- Coût du personnel comparé au chiffre d'affaires prévu

*Pour* : Gérant, Salle. *Sur* : PC, Téléphone. *Phase* : 2. *A besoin de* : Équipe.

#### Pointage

Les heures réellement faites.

- Pointer à l'arrivée et au départ
- Écarts avec le planning
- Heures supplémentaires
- Feuilles d'heures

*Pour* : Gérant, Salle, Cuisine. *Sur* : Tablette, Téléphone. *Phase* : 2. *A besoin de* : Planning.

#### Équipe

Les fiches des employés.

- Coordonnées, poste, contrat
- Documents
- Congés et absences
- Répartition des pourboires

*Pour* : Gérant. *Sur* : PC. *Phase* : 2.

#### Paie

Préparer la paie sans ressaisie.

- Heures et variables du mois
- Export vers le logiciel de paie ou le secrétariat social

*Pour* : Gérant, Comptable. *Sur* : PC. *Phase* : 3. *A besoin de* : Pointage.

#### Tâches et consignes

Ce qu'il faut faire, et ce qu'il faut savoir.

- Listes d'ouverture et de fermeture à cocher
- Tâches à une personne ou à un poste
- Cahier de transmission entre l'équipe du midi et celle du soir
- Historique : qui a fait quoi

*Pour* : Gérant, Salle, Cuisine. *Sur* : Tablette, Téléphone. *Phase* : 2. *A besoin de* : Équipe.

#### Annonces

Ce que toute l'équipe doit voir en début de service.

- Plat du jour, ruptures, consignes
- Affichées à la prise de poste
- Accusé de lecture

*Pour* : Gérant, Salle, Cuisine. *Sur* : Téléphone, Tablette. *Phase* : 2. *A besoin de* : Équipe.

### Clients et marketing

Connaître ses clients et les faire revenir.

#### Clients

Le fichier des clients du restaurant.

- Une fiche par client, créée toute seule à la réservation ou à la commande
- Historique des visites et des dépenses
- Préférences et allergies
- Consentements (RGPD)

*Pour* : Gérant, Salle. *Sur* : PC, Tablette. *Phase* : 2.

#### Campagnes

Écrire à ses clients.

- E-mails et SMS
- Groupes de clients (habitués, perdus de vue, anniversaires)
- Offres et codes promo
- Résultats : ouvertures, réservations obtenues

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Clients.

#### Événements

Les groupes, les privatisations et le traiteur.

- Demandes et devis
- Menus de groupe
- Acomptes
- Suivi jusqu'au jour J

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Clients, Réservations.

### Gestion et finance

Piloter le restaurant et tenir ses comptes.

#### Chiffres

Comprendre comment va le restaurant.

- Chiffre d'affaires par jour, service, canal, serveur
- Plats les plus vendus et les plus rentables
- Ticket moyen, couverts, taux de remplissage
- Coût des matières et du personnel
- Comparaison avec la semaine ou l'année précédente

*Pour* : Gérant. *Sur* : PC, Téléphone. *Phase* : 2.

#### Comptabilité

Les écritures prêtes pour le comptable.

- Journal des ventes et TVA par taux
- Export vers le logiciel comptable
- Rapprochement des encaissements
- Accès réservé au comptable

*Pour* : Gérant, Comptable. *Sur* : PC. *Phase* : 2. *A besoin de* : Caisse, Packs pays.

#### Factures

Les factures des clients professionnels.

- Facture à partir d'une addition
- Facture électronique obligatoire (Peppol en Belgique, Factur-X en France)
- Suivi des paiements

*Pour* : Gérant, Comptable. *Sur* : PC. *Phase* : 2. *A besoin de* : Packs pays.

#### Dépenses

Ce qui sort, pour voir la marge réelle.

- Charges fixes et variables
- Résultat du mois
- Prévision de trésorerie

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Chiffres.

#### Brief du jour

Le matin, ce qui attend le restaurant. Le soir, le bilan.

- Réservations, absences, produits à commander
- Bilan du service : chiffre, couverts, incidents
- Par e-mail ou dans Feedy
- Ce qui sort de l'ordinaire est mis en avant

*Pour* : Gérant. *Sur* : PC, Téléphone. *Phase* : 2. *A besoin de* : Chiffres.

#### Prévisions

L'affluence attendue dans les jours qui viennent.

- D'après l'historique, la météo, les jours fériés et les vacances
- Couverts et chiffre d'affaires prévus
- Sert au planning et aux achats

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Chiffres.

#### Analyse de la carte

Quels plats garder, pousser, revoir ou retirer.

- Chaque plat classé selon ses ventes et sa marge
- Plats qui se vendent mais ne rapportent rien
- Effet d'un changement de prix
- Évolution d'un mois sur l'autre

*Pour* : Gérant. *Sur* : PC. *Phase* : 2. *A besoin de* : Chiffres, Carte.

#### Contrôle

Repérer ce qui sort de l'ordinaire en caisse.

- Annulations, remises et offerts, par serveur
- Écarts de caisse
- Alertes quand un seuil est dépassé
- Détail de chaque action, avec l'heure et l'auteur

*Pour* : Gérant. *Sur* : PC, Téléphone. *Phase* : 2. *A besoin de* : Utilisateurs et droits.

#### Groupe

Piloter plusieurs restaurants ensemble.

- Comparer les établissements
- Une carte commune, avec des différences par restaurant
- Transferts de stock de l'un à l'autre
- Chiffres consolidés

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Établissements, Chiffres.

#### Anti-gaspillage

Voir ce qui part à la poubelle, et ce que ça coûte.

- Pertes et invendus par produit
- Coût par semaine
- Produits proches de leur date limite
- Pistes pour réduire : quantités, plat du jour

*Pour* : Gérant, Cuisine. *Sur* : PC, Tablette. *Phase* : 3. *A besoin de* : Stocks.

### Autres métiers

Pour ouvrir Feedy à d'autres formes de restauration.

#### Borne de commande

Le client commande et paie debout, sur une borne.

- Pour la restauration rapide
- Carte en grand, photos, suggestions
- Paiement par carte
- Numéro de commande à retirer

*Pour* : Client du restaurant. *Sur* : Borne. *Phase* : 3. *A besoin de* : Carte, Écran cuisine.

#### Marques virtuelles

Plusieurs enseignes de livraison sur une seule cuisine.

- Une carte et un nom par enseigne
- Tout arrive sur le même écran de cuisine
- Chiffres par enseigne

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Commande en ligne, Plateformes de livraison.

#### Hôtels

Le restaurant d'un hôtel.

- Commande depuis la chambre
- Addition portée sur la chambre
- Petit-déjeuner compris ou en supplément

*Pour* : Client du restaurant, Gérant, Salle. *Sur* : Téléphone, Tablette, PC. *Phase* : 3. *A besoin de* : Commande à table, Addition.

### Réglages

Ce qu'on configure une fois, et le socle commun à toutes les apps.

#### Établissements

Le ou les restaurants du compte.

- Coordonnées, horaires, fermetures
- Plusieurs établissements sous un même compte
- Logo et couleurs du restaurant pour les pages côté clients
- Langue, monnaie, pays

*Pour* : Gérant. *Sur* : PC. *Phase* : 1.

#### Utilisateurs et droits

Qui peut faire quoi.

- Comptes de l'équipe
- Rôles : gérant, responsable, serveur, cuisine, comptable
- Code personnel pour se connecter vite sur une tablette partagée
- Journal des actions sensibles (annulations, remises)

*Pour* : Gérant. *Sur* : PC. *Phase* : 1.

#### Matériel

Les appareils branchés à Feedy.

- Imprimantes de tickets et de cuisine
- Terminaux de paiement
- Écrans de cuisine et tablettes
- Tiroirs-caisse

*Pour* : Gérant. *Sur* : PC. *Phase* : 1.

#### Connexions

Les services extérieurs reliés à Feedy.

- Plateformes de livraison (Uber Eats, Deliveroo)
- Logiciels de comptabilité et de paie
- Prestataire de paiement
- Google (fiche du restaurant, avis)

*Pour* : Gérant. *Sur* : PC. *Phase* : 3.

#### Packs pays

Les règles de chaque pays, choisies une fois.

- Taux de TVA selon le produit et le lieu de consommation
- Mentions obligatoires sur les tickets et les factures
- Conformité de la caisse
- Facture électronique

*Pour* : Gérant. *Sur* : PC. *Phase* : 1.

#### Abonnement

L'abonnement du restaurant à Feedy.

- Choisir les apps qu'on utilise
- Factures de Feedy
- Moyen de paiement

*Pour* : Gérant. *Sur* : PC. *Phase* : 2.

#### Import

Arriver dans Feedy sans tout ressaisir.

- La carte reprise depuis un PDF ou une photo
- Les données de l'ancienne caisse : produits, clients, historique
- Vérification avant de valider
- Reprise du fichier clients

*Pour* : Gérant. *Sur* : PC. *Phase* : 1. *A besoin de* : Carte.

## Les moteurs communs

Ce ne sont pas des apps : on ne les voit pas, mais toutes les apps s'appuient dessus. C'est ce qui évite la ressaisie.

| Moteur | Rôle |
| --- | --- |
| Catalogue | Les plats, leurs options et leurs prix. Utilisé par la carte, la commande, la caisse, le site. |
| Commande | Une seule sorte de commande, qu'elle vienne du serveur, du client à table, du site ou du comptoir. |
| Addition et paiement | Le partage, les remises, les pourboires, les moyens de paiement. |
| Stock | Chaque plat est lié à ses ingrédients. Chaque vente les retire du stock ; un ingrédient en rupture rend indisponibles tous les plats qui en contiennent. |
| Fiscal | La TVA, la numérotation et l'archivage, réglés par le pack du pays. |
| Créneaux | Les plages horaires : réservations, retraits, horaires du personnel. |
| Clients | Une fiche unique par personne, quel que soit le canal. |
| Notifications | E-mails, SMS et alertes dans le logiciel. |

## Qui utilise quoi

| Personne | Apps |
| --- | --- |
| Gérant | Service, Plan de salle, Caisse, Réservations, Commande en ligne, Site du restaurant, Avis, Fidélité et cartes cadeaux, Fiches techniques, Hygiène, Carte, Stocks, Achats, Planning, Pointage, Équipe, Paie, Clients, Campagnes, Événements, Chiffres, Comptabilité, Factures, Dépenses, Établissements, Utilisateurs et droits, Matériel, Connexions, Packs pays, Abonnement, Plateformes de livraison, Livraison, Soirées à thème, Tâches et consignes, Annonces, Brief du jour, Prévisions, Analyse de la carte, Contrôle, Groupe, Anti-gaspillage, Marques virtuelles, Hôtels, Import |
| Salle | Service, Plan de salle, Prise de commande, Addition, Caisse, Réservations, Commande en ligne, Planning, Pointage, Clients, Plateformes de livraison, Livraison, File d'attente, Écran du passe, Tâches et consignes, Annonces, Hôtels |
| Cuisine | Écran cuisine, Fiches techniques, Mise en place, Hygiène, Stocks, Pointage, Écran du passe, Tâches et consignes, Annonces, Anti-gaspillage |
| Client du restaurant | Carte QR, Commande à table, Paiement à table, Réservations, Commande en ligne, Site du restaurant, Avis, Fidélité et cartes cadeaux, File d'attente, Écran commande prête, Soirées à thème, Borne de commande, Hôtels |
| Comptable | Paie, Comptabilité, Factures |

## Questions ouvertes

- Les noms des apps et leur découpage : à ajuster.
- Ce qui manque, et ce qui est en trop.
- L'ordre des phases : la phase 1 suppose que Feedy s'ajoute d'abord à une caisse existante.
- Le menu du logiciel : une entrée par app, ou une entrée par famille ?
