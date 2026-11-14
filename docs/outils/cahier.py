"""Cahier des charges de Feedy.
Les apps, leurs fonctions de base, leurs phases et leurs dépendances viennent de structure.py (la source).
Ce fichier y ajoute, app par app, les fonctions complémentaires, les règles de gestion, les réglages et les critères.
Usage : python3 docs/outils/cahier.py   (depuis la racine du projet). Écrit docs/CAHIER-DES-CHARGES.md."""
import os, runpy, re

ICI = os.path.dirname(os.path.abspath(__file__))
S = runpy.run_path(os.path.join(ICI, "structure.py"))
FAMILLES, APPS, MOTEURS, QUI, OU = S["FAMILLES"], S["APPS"], S["MOTEURS"], S["QUI"], S["OU"]
root = os.path.dirname(os.path.dirname(ICI))

# Par app :  + fonction complémentaire   ! règle de gestion   ~ réglage du restaurant   > terminé quand   ? question ouverte
DETAIL = r"""
== Service
+ Voir « mes tables » ou toutes les tables, selon les droits du serveur
+ Appels des clients et retours « Tout se passe bien ? » affichés comme des alertes à traiter
+ Ouvrir une table d'un geste pour passer à la prise de commande ou à l'addition
+ Sur PC, trois colonnes (à traiter, en cours, libres) ; sur téléphone, une liste triée par urgence
! Une table est « à traiter » dès qu'une action attend quelqu'un : plats prêts à servir, addition demandée, appel d'un client, commande d'un client à valider.
! Une alerte disparaît seule quand sa cause disparaît. Aucune n'est à fermer à la main.
! Les chiffres et les états se mettent à jour sans recharger l'écran.
! L'encaissé du jour n'est montré qu'aux rôles qui en ont le droit.
~ Montrer ou non l'encaissé du jour aux serveurs
~ Délai au-delà duquel un plat est « en retard »
> Une commande envoyée par un client apparaît sur l'écran de service en moins d'une demi-seconde.
> Un serveur sans le droit « voir l'encaissé » ne voit ce chiffre sur aucun appareil.

== Plan de salle
+ Mode « modifier le plan » séparé du mode « service », pour ne rien déplacer par erreur
+ Formes de tables (ronde, carrée, rectangulaire, comptoir) et nombre de places
+ Voir sur chaque table : couverts, temps écoulé, montant, serveur
+ Changer un groupe de table en cours de repas, sans perdre la commande
+ Plusieurs plans selon le moment (hiver sans terrasse, soirée privée)
! Les états d'une table : libre, réservée, occupée, plats en attente, addition demandée, à débarrasser. Chaque état a un mot et une couleur, jamais la couleur seule.
! Regrouper des tables réunit leurs commandes sur une seule addition ; les séparer demande de dire où va chaque ligne.
! Une table supprimée du plan part à la Corbeille si elle a un historique ; ses anciennes commandes restent lisibles.
! Chaque table a un code QR qui lui est propre et qui survit à un déplacement sur le plan.
~ Zones, tables, capacité de chaque table, serveur par zone
> Le gérant dessine une salle de 15 tables en moins de 10 minutes.
> Déplacer un groupe de la table 4 à la table 9 garde la commande, les envois en cuisine et les paiements déjà faits.

== Prise de commande
+ Recherche d'un plat par son nom
+ Indiquer pour quel couvert est chaque plat, pour servir sans demander et pour partager l'addition
+ Les plats concernés par une allergie déclarée à la table sont signalés avant l'ajout
+ Voir ce qui est déjà envoyé, ce qui reste à envoyer, et l'état de chaque plat
+ « Faire suivre » : demander à la cuisine de lancer le service suivant
+ Reprendre une commande passée par les clients depuis leur téléphone, la compléter ou la corriger
+ Plats épuisés grisés, avec le nombre restant quand la cuisine l'a indiqué
! Une ligne non envoyée se modifie librement. Une ligne envoyée ne s'annule qu'avec une raison, et selon les droits du rôle.
! Un choix obligatoire (cuisson, accompagnement) doit être fait avant l'ajout.
! Sans connexion, la commande est gardée sur l'appareil et envoyée dès le retour du réseau, une seule fois. L'écran dit clairement ce qui n'est pas encore parti.
! Deux serveurs peuvent travailler sur la même table sans s'écraser.
! Un plat lié à un ingrédient en rupture ne peut pas être ajouté.
~ Services (entrées, plats, desserts) et envoi d'un bloc ou service par service
~ Notes de cuisine toutes faites (sans sel, sauce à part)
> Prendre une commande de 4 couverts (entrées, plats, boissons) demande moins de 60 secondes à un serveur formé.
> Une commande saisie sans réseau arrive en cuisine au retour du réseau, sans doublon.

== Addition
+ Voir ce qui a déjà été payé par téléphone, et ce qui reste
+ Payer en plusieurs fois, avec des moyens différents
+ Remise en pourcentage ou en montant, sur une ligne ou sur toute l'addition, avec une raison
+ Offrir un plat (il reste sur le ticket à zéro, avec la raison)
+ Rouvrir une addition réglée par erreur, selon les droits
+ Libérer la table quand tout est réglé
! Le total payé ne peut jamais dépasser le total dû, pourboire à part.
! En parts égales, l'écart d'arrondi va sur la dernière part.
! Une remise ou un offert demande le droit correspondant, et laisse une trace (qui, quand, pourquoi).
! En phase 1, Feedy s'ajoute à la caisse existante : le serveur « marque payé à la caisse », et l'encaissement fiscal reste dans la caisse. À partir de la phase 2, l'app Caisse encaisse elle-même.
! Un acompte versé à la réservation vient en déduction, et se voit sur l'addition.
~ Raisons de remise proposées
~ Qui peut accorder une remise, offrir, rouvrir une addition
~ Pourboire : proposé ou non, pourcentages, choix fait d'avance
> Une addition de 88,50 € partagée en trois donne trois parts dont la somme fait exactement 88,50 €.
> Un paiement fait par un client sur son téléphone apparaît sur l'addition du serveur en moins d'une demi-seconde.

== Caisse
+ Ouvrir et fermer une session de caisse par personne ou par poste
+ Remboursement et annulation d'un ticket, avec un ticket d'annulation
+ Rendu de monnaie calculé, comptage du tiroir à la clôture, écart signalé
+ Duplicata d'un ticket, marqué comme tel
+ Rapports X (en cours de journée) et Z (clôture)
+ Fonctionne sans connexion, puis se resynchronise
+ Reprise de l'activité si la tablette tombe en panne : une autre tablette retrouve les tables ouvertes
! Chaque encaissement produit un ticket numéroté sans trou, inaltérable, archivé selon la durée légale du pays.
! Rien de ce qui est encaissé ne se supprime : on annule par une écriture inverse.
! Les exigences fiscales viennent du pack du pays. La caisse ne s'active dans un pays que si son module de conformité est en place et certifié.
! La TVA de chaque ligne dépend du produit et du lieu de consommation (sur place, à emporter).
! Les titres-restaurant ne rendent pas la monnaie et ne paient que ce que la loi du pays autorise.
~ Moyens de paiement acceptés, fond de caisse, heure de clôture
~ Textes du ticket (en-tête, pied)
> Un contrôle fiscal peut obtenir l'export exigé par le pays sans intervention de Feedy.
> Une coupure d'internet de 30 minutes en plein service n'empêche ni d'encaisser ni d'imprimer.
? La certification de la caisse (NF525, boîte noire belge) est le chantier le plus long et le plus cher du projet : à planifier très tôt, avec un organisme certificateur.

== Plateformes de livraison
+ Accepter ou refuser une commande, avec un délai de préparation
+ Mettre une plateforme en pause quand la cuisine est débordée
+ Prix et carte propres à chaque plateforme
+ Rapprochement des versements des plateformes avec les commandes
! Une commande de plateforme devient une commande Feedy comme une autre : même écran de cuisine, mêmes chiffres, même stock.
! Un plat épuisé ou un ingrédient en rupture retire le plat de toutes les plateformes, et l'y remet au retour.
! Si une plateforme ne répond plus, Feedy le dit et continue de fonctionner pour le reste.
~ Plateformes reliées, délai de préparation par défaut, acceptation automatique ou non
> Un plat marqué épuisé disparaît des plateformes reliées en moins d'une minute.
? Chaque plateforme impose un contrat et une validation technique : à lancer dès le début de la phase 2.

== Livraison
+ Appli du livreur sur téléphone : ses courses, l'itinéraire, l'appel au client
+ Regrouper plusieurs commandes dans une tournée
+ Heure d'arrivée estimée, envoyée au client
+ Encaissement à la livraison quand la commande n'est pas payée en ligne
! Une commande n'est attribuée qu'à un livreur présent au planning.
! La preuve de remise est une photo, une signature ou un code donné au client.
~ Zones, frais, nombre de commandes par tournée
> Le client reçoit un lien de suivi dès que le livreur part.

== Carte QR
+ S'ouvre dans le navigateur, sans appli à installer ni compte à créer
+ Recherche d'un plat
+ Fiche d'un plat : grande photo, description, allergènes, options
+ Plat du jour et suggestions mis en avant
+ Carte consultable seule, pour les restaurants qui ne veulent pas de commande à table
+ Codes QR à imprimer, fournis prêts à poser
! Le code d'une table ouvre la carte de ce restaurant, pour cette table.
! La langue suit celle du téléphone ; le client peut en changer.
! Les 14 allergènes réglementaires sont affichés pour chaque plat, calculés d'après ses ingrédients ; un plat sans ingrédients renseignés le dit.
! Le message écrit par le restaurant lors d'un remplacement d'ingrédient s'affiche sur le plat.
! Un plat épuisé, hors horaire ou lié à un ingrédient en rupture n'est pas commandable. Selon le réglage du restaurant, il est masqué ou affiché en gris avec le mot « Indisponible ».
! La page porte la marque du restaurant. Feedy n'apparaît que par « Propulsé par feedy ».
~ Teinte et logo du restaurant, langues proposées, afficher ou non les prix, les photos
~ Plats indisponibles (épuisés, ou désactivés par une rupture) : masqués ou affichés en gris, au choix du restaurant
> La carte s'affiche en moins de 2 secondes sur un téléphone en 4G.
> Un changement de prix fait par le gérant est visible des clients sans réimprimer les codes.

== Commande à table
+ Chaque convive ajoute ses plats depuis son téléphone ; tous voient le même panier
+ Confirmation avant l'envoi en cuisine
+ Un plat devenu indisponible entre-temps est signalé avant l'envoi
+ Prénom facultatif de chaque convive, pour le partage de l'addition
! Tous les téléphones d'une table voient le même panier, à jour sans recharger.
! Une commande envoyée ne se modifie plus côté client : il faut appeler le serveur.
! La session d'une table se ferme quand la table est libérée : le code ne permet pas de commander sur l'addition des clients suivants.
! Un client ne peut commander que s'il est sur place : contrôle par le code de la table et par l'état de la table.
~ Les commandes des clients partent directement en cuisine, ou passent par la validation d'un serveur
~ Afficher ou non le temps estimé de préparation
~ Afficher ou non le suivi plat par plat
~ Activer ou non « appeler le serveur » et « Tout se passe bien ? »
> Deux convives qui ajoutent un plat au même moment retrouvent tous les deux leur plat dans le panier.
> Après la libération de la table, l'ancien lien n'affiche plus l'ancienne commande.

== Paiement à table
+ Quatre façons de payer : toute l'addition, mes plats, une part égale, un montant libre
+ Chacun voit en direct ce que les autres ont déjà payé
+ Reçu à l'écran, et par e-mail si le client le demande
+ Demander l'addition papier ou un serveur à la place
! Le paiement passe par Stripe. Feedy ne voit ni ne garde aucun numéro de carte.
! Le restaurant ouvre son compte de paiement depuis Feedy ; l'argent arrive sur son compte en banque, pas chez Feedy.
! Deux personnes ne peuvent pas payer deux fois la même part : ce qui est en cours de paiement est réservé quelques minutes.
! Le pourboire va à l'équipe, à part du chiffre d'affaires, et apparaît séparément sur le reçu.
! Un paiement refusé ne change rien à l'addition, et dit quoi faire.
! Quand tout est payé, la salle est prévenue et la table peut être libérée.
~ Pourcentages de pourboire proposés et choix fait d'avance (aucun, ou l'un d'eux)
~ Moyens de paiement acceptés
~ Partage d'office des articles « pour la table » (bouteille, eau)
> Trois convives paient chacun leur part depuis leur téléphone, et l'addition tombe à zéro sans intervention du serveur.
> Une facture avec TVA arrive par e-mail en moins d'une minute après la demande.

== Réservations
+ Réservation prise par téléphone et saisie par l'équipe, dans le même carnet
+ Modifier ou annuler par un lien, sans compte
+ Demandes particulières : chaise haute, allergie, anniversaire, terrasse
+ Marquer « arrivé », « absent », « annulé »
+ Réserver depuis la fiche Google du restaurant
+ Proposer un autre créneau quand celui demandé est plein
! Un créneau n'est proposé que s'il reste une table de la bonne taille pendant toute la durée du repas.
! Une réservation crée ou retrouve la fiche du client, sans doublon.
! L'acompte ou l'empreinte de carte suit une politique d'annulation affichée avant de réserver.
! Un client absent plusieurs fois est signalé à l'équipe.
! La précommande d'un groupe devient une commande le jour venu, sans ressaisie.
~ Créneaux, durée d'un repas selon le nombre de couverts, délai minimum, taille maximale d'un groupe en ligne
~ Acompte : à partir de combien de couverts, quel montant, quels jours
~ Rappels : par e-mail ou SMS, combien de temps avant
> Un client réserve en moins d'une minute, sans créer de compte.
> Deux clients ne peuvent pas obtenir la même table au même moment.

== Commande en ligne
+ Page de commande aux couleurs du restaurant, et bouton à poser sur un site
+ Commander pour plus tard
+ Nombre de commandes limité par créneau, pour ne pas noyer la cuisine
+ Minimum de commande, code promo
+ Prévenir le client à chaque étape (acceptée, en préparation, prête, partie)
! Une commande en ligne est une commande Feedy comme une autre : même cuisine, mêmes chiffres, même stock.
! Les prix sont ceux du canal (à emporter, livraison) et la TVA celle du lieu de consommation.
! Une commande refusée est remboursée sans action du client.
! La carte en ligne suit les horaires, les plats épuisés et les ruptures d'ingrédients.
~ Retrait, livraison, ou les deux ; horaires ; délai de préparation ; zones et frais
> Une commande payée en ligne apparaît en cuisine sans aucune saisie de l'équipe.

== Site du restaurant
+ Modèles de pages aux couleurs du restaurant, à remplir sans technique
+ Photos, histoire du lieu, équipe
+ Bien référencé : titres, descriptions, données lues par Google (horaires, carte, adresse)
+ Plusieurs langues
+ Annonces : fermeture, soirée à thème, nouveau menu
! Les horaires, la carte et les fermetures viennent de Feedy : on ne les saisit pas deux fois.
! Le site est rapide et lisible sur téléphone d'abord.
! Bandeau de cookies seulement s'il y a des cookies qui le demandent.
~ Nom de domaine, pages affichées, teinte, logo
> Un changement d'horaire dans Feedy se voit sur le site dans la minute.

== Avis
+ Tableau des avis : note moyenne, évolution, sujets qui reviennent
+ Relier un avis à la visite : table, serveur, plats commandés
+ Alerte au gérant quand un avis est mauvais
+ Modèles de réponse à adapter
! La demande d'avis ne part qu'aux clients qui ont donné leur accord.
! Tous les clients, satisfaits ou non, se voient proposer de publier leur avis : on ne filtre pas les avis publics.
! Une seule demande par visite ; aucune si le client a déjà répondu pendant le repas.
~ Délai avant l'envoi, canal (e-mail, SMS), texte du message
> Un avis laissé par un client est relié à sa visite sans action de l'équipe.
? L'invitation à publier sur Google « quand l'avis est bon » (prévue dans la structure) est interdite par les règles de Google et risquée en droit de la consommation. Proposition : inviter tout le monde. À trancher.

== Fidélité et cartes cadeaux
+ Carte de fidélité sans appli : retrouvée par le numéro de téléphone ou l'e-mail
+ Gagner des points sur place, à emporter et en ligne
+ Carte cadeau achetée en ligne, envoyée par e-mail, à imprimer ou à offrir
+ Solde et historique visibles par le client
! Une carte cadeau est un paiement d'avance : elle a une date limite, un solde, et se suit en comptabilité à part des ventes.
! Les points ne se gagnent que sur ce qui est payé, pas sur les offerts ni les remises.
! Une récompense utilisée laisse une trace sur l'addition.
~ Règle de gain (points par euro, ou tampons par visite), récompenses, durée de validité
> Un client utilise sa carte cadeau en partie, et le solde restant est juste.

== File d'attente
+ Le client suit sa place dans la file depuis son téléphone
+ Il peut annuler sa place
+ Proposer la première table libre de la bonne taille
! Le temps d'attente estimé vient du rythme réel des tables, pas d'un chiffre fixe.
! Un client prévenu qui ne se présente pas dans le délai laisse sa place au suivant.
~ Délai pour se présenter, taille maximale d'un groupe
> Le client reçoit son SMS dès qu'une table de la bonne taille est libérée.

== Écran commande prête
+ Deux colonnes : en préparation, prêtes
+ Une commande retirée disparaît de l'écran
! L'écran n'affiche que des numéros ou des prénoms, jamais le détail d'une commande.
! Lisible à plusieurs mètres.
~ Afficher le numéro ou le prénom, son à l'appel
> Une commande marquée prête en cuisine s'affiche en moins d'une demi-seconde.

== Soirées à thème
+ Page de la soirée à partager
+ Options à la réservation : accord mets et vins, menu végétarien
+ Billet avec un code, à montrer à l'arrivée
+ Remboursement ou report selon la règle annoncée
! Les places vendues ne dépassent jamais le nombre de places.
! Les places d'une soirée bloquent les tables correspondantes dans les réservations.
~ Date, menu, prix, nombre de places, date limite de vente
> La dernière place ne peut pas être vendue deux fois.

== Écran cuisine
+ Un bon regroupe les plats d'une table pour un poste ; les options et les notes sont écrites en clair
+ Bon modifié ou annulé : le changement est mis en évidence
+ Rappel : retrouver un bon parti par erreur
+ Vue « à produire » : le total de chaque plat en attente, tous bons confondus
+ Marquer un plat épuisé depuis la cuisine, ou dire combien il en reste
+ Marquer un ingrédient en rupture depuis la cuisine : tous les plats qui en contiennent sont désactivés et l'équipe est prévenue
+ Son à l'arrivée d'un bon
+ Impression d'un bon papier en secours, ou en plus de l'écran
! Thème sombre, gros caractères, lisible à 2 ou 3 mètres, utilisable avec des doigts mouillés ou gantés.
! Un bon change de couleur et de mot quand il dépasse le temps visé.
! Une allergie est écrite en toutes lettres en haut du bon, jamais seulement en couleur.
! Si l'écran perd la connexion, il le dit en grand ; les bons partent sur l'imprimante de secours si elle existe.
! Chaque changement d'état est horodaté : il sert au suivi du client, aux alertes de la salle et aux chiffres.
~ Postes et plats de chaque poste, temps visé pour un bon, ce que chaque écran affiche
> Un bon envoyé par un serveur s'affiche en cuisine en moins d'une demi-seconde.
> Marquer un bon « prêt » prévient la salle et met à jour le suivi du client.

== Fiches techniques
+ Sous-recettes (une sauce, un fond) utilisées dans plusieurs plats
+ Rendement et pertes à la préparation
+ Coût mis à jour quand le prix d'un ingrédient change
+ Prix de vente conseillé pour une marge visée
+ Fiche à imprimer ou à afficher au poste
! La fiche technique complète le lien plat-ingrédients créé dans la Carte : elle y ajoute les quantités.
! Le coût d'un plat est la somme de ses ingrédients au dernier prix d'achat (méthode à confirmer avec un comptable).
! Les allergènes d'un plat viennent de ses ingrédients (voir la Carte) ; la fiche technique n'y ajoute rien.
! Les options d'un plat (supplément, accompagnement) ont leurs propres ingrédients.
~ Marge visée par catégorie
> Changer le prix d'achat du bœuf met à jour le coût et la marge de tous les plats qui en contiennent.

== Mise en place
+ Quantités à préparer calculées d'après les fiches techniques
+ Répartition par poste et par personne
+ Ce qui reste de la veille est déduit
! La liste s'appuie sur les réservations, les prévisions et les ventes des mêmes jours.
! Une étiquette porte le produit, la date de préparation, la date limite et qui l'a préparé.
~ Durée de conservation de chaque préparation
> La liste du matin est prête à l'ouverture, sans action du gérant.

== Hygiène
+ Relevés à faire rappelés à l'heure dite
+ Photo et commentaire quand un relevé est hors norme, et action corrective à noter
+ Sondes de température reliées, quand le restaurant en a
+ Huiles de friture, refroidissement, remise en température
+ Export en PDF pour l'inspection
! Un relevé fait ne se modifie plus : on ajoute une correction, datée et signée.
! Les relevés obligatoires et leurs seuils dépendent du pays (pack pays).
! L'historique est gardé pendant la durée légale.
~ Appareils à relever, seuils, fréquence, plan de nettoyage
> Un contrôleur obtient l'historique de trois mois en moins d'une minute.

== Écran du passe
+ Ordre de départ des tables
+ Plat manquant mis en évidence, avec son poste
! Une table n'est « prête à partir » que lorsque tous les plats du même service sont prêts.
! Le signal à la salle arrive sur l'écran de service et sur le téléphone du serveur de la table.
~ Activer ou non le passe (inutile dans une petite cuisine à un seul poste)
> Quand le dernier plat d'une table est prêt, la salle est prévenue en moins d'une demi-seconde.

== Carte
+ Ordre des catégories et des plats, à glisser
+ Dupliquer un plat ; modifier plusieurs plats d'un coup (prix, catégorie, disponibilité)
+ Plusieurs cartes : midi, soir, brunch, saison, carte des vins
+ Poste de cuisine de chaque plat
+ Liste des ingrédients du restaurant, avec leurs allergènes et leur état : disponible ou en rupture
+ Réactiver un plat désactivé par une rupture, avec un message pour les clients
+ Voir, pour un ingrédient, tous les plats qui en contiennent
+ Programmer un changement de carte à une date
+ Historique des prix
+ Plats masqués, en vente, épuisés aujourd'hui
! Chaque plat est lié à ses ingrédients. Un ingrédient en rupture désactive d'office tous les plats qui en contiennent, sur tous les canaux ; ils reviennent tout seuls au retour de l'ingrédient.
! À chaque rupture, toute l'équipe reçoit un message : « Cheddar en rupture. Désactivés : burger classique, croque-monsieur. »
! Un plat désactivé par une rupture peut être réactivé à la main, en écrivant un message qui s'affiche sur la carte des clients et à la prise de commande : « Le cheddar est remplacé par de l'emmental aujourd'hui. » Le message disparaît au retour de l'ingrédient.
! Les allergènes sont portés par les ingrédients. Ceux d'un plat se calculent tout seuls d'après ses ingrédients et ceux de ses options ; on ne les saisit pas plat par plat.
! Quand un plat est réactivé avec un ingrédient de remplacement, on choisit cet ingrédient dans la liste : les allergènes du plat sont recalculés pour la durée du remplacement. Un message seul, sans ingrédient choisi, affiche un avertissement : les allergènes peuvent avoir changé.
! En phase 1, la rupture d'un ingrédient se déclare à la main (gérant ou cuisine). À partir de la phase 2, elle vient aussi du stock quand il tombe à zéro.
! Un ingrédient peut être indispensable ou facultatif dans un plat : seul un ingrédient indispensable rend le plat indisponible. Un ingrédient facultatif retire seulement l'option concernée.
! « Épuisé aujourd'hui » se remet à zéro à l'ouverture suivante.
! Un plat ne se supprime pas s'il a été vendu : il part à la Corbeille et reste dans l'historique.
! La TVA d'un plat vient du pack pays, d'après sa famille (plat, boisson sans alcool, boisson alcoolisée) ; le gérant peut la corriger plat par plat.
! Un changement de carte est visible partout (carte QR, prise de commande, site, plateformes) sans autre action.
~ Catégories, cartes et leurs horaires, langues, canaux de vente actifs
> Marquer « pain à burger » en rupture rend tous les burgers indisponibles sur la carte des clients, la prise de commande et les plateformes, en moins de 5 secondes.
> Un plat créé avec un nom et un prix est vendable ; tout le reste est facultatif.

== Stocks
+ Unités d'achat et unités de recette (une caisse de 6 bouteilles, un kilo, une portion)
+ Plusieurs lieux de stockage (réserve, frigo, bar)
+ Inventaire sur tablette, lieu par lieu, à plusieurs
+ Écart entre le stock compté et le stock attendu
+ Seuil d'alerte par ingrédient, et quantité à recommander
+ Dates limites et lots
+ Historique de chaque mouvement
! Chaque vente retire du stock les ingrédients de la recette, options comprises. Une annulation les remet.
! Un ingrédient à zéro passe « en rupture » : tous les plats qui en contiennent sont désactivés partout, l'équipe est prévenue, et ils reviennent à la réception d'une livraison ou après un inventaire.
! Le stock peut être faux : la cuisine garde toujours la main pour déclarer une rupture ou remettre un produit, sans attendre un inventaire.
! Les mouvements : réception, vente, perte, casse, repas du personnel, transfert, correction d'inventaire. Chacun a un auteur et une date.
! La valeur du stock suit une méthode à choisir avec un comptable (coût moyen pondéré proposé).
~ Ingrédients suivis de près ou non (inutile de compter le sel), seuils, lieux de stockage
> Vendre le dernier pain à burger rend tous les burgers indisponibles sans action de l'équipe.
> Après un inventaire, l'écart en quantité et en valeur est donné par produit.

== Achats
+ Catalogue par fournisseur : références, conditionnements, prix, jours de livraison, minimum de commande
+ Commande envoyée par e-mail au fournisseur, ou à passer par téléphone avec la liste sous les yeux
+ Comparer le prix d'un même produit chez plusieurs fournisseurs
+ Photo du bon de livraison, lue pour pré-remplir la réception
+ Alerte quand un prix augmente
! Une réception entre en stock et met à jour le prix d'achat, donc le coût des plats.
! Un écart entre la commande, la livraison et la facture est signalé.
! Une proposition de commande tient compte du stock, des seuils, des réservations et des prévisions.
~ Fournisseurs, jours de commande, personnes autorisées à commander
> Une livraison reçue remet en vente les plats qui étaient indisponibles faute d'ingrédient.

== Planning
+ Modèles de semaine à réutiliser
+ Disponibilités et souhaits des employés
+ Alertes : repos insuffisant, trop d'heures, poste non couvert
+ Publier le planning : chacun est prévenu, et prévenu de chaque changement
+ Besoin en personnel proposé d'après les réservations et les prévisions
! Les règles de durée de travail et de repos viennent du pack pays ; une alerte prévient sans bloquer.
! Un échange entre deux employés doit être validé par le gérant.
! Le coût du planning se calcule avec le taux de chaque contrat.
~ Postes, horaires d'ouverture, part visée du coût du personnel dans le chiffre d'affaires
> Un employé voit son planning de la semaine sur son téléphone dès la publication.

== Pointage
+ Pointer sur la tablette du restaurant avec son code personnel
+ Pointer sur son téléphone, seulement sur place
+ Pauses
+ Oubli de pointage : correction demandée par l'employé, validée par le gérant
+ Validation des heures en fin de semaine
! Une heure pointée ne se modifie qu'avec une trace : qui, quand, pourquoi.
! Les obligations d'enregistrement du temps de travail dépendent du pays (pack pays).
~ Tolérance de retard, arrondi des heures, pointage sur téléphone autorisé ou non
> Les heures validées du mois partent en paie sans ressaisie.

== Équipe
+ Compétences et postes que chacun peut tenir
+ Demande de congé faite par l'employé, validée par le gérant
+ Alerte avant la fin d'un contrat ou d'une période d'essai
+ Arrivée d'un employé : documents à fournir, accès à créer
! Les données du personnel ne sont visibles que du gérant et de la personne concernée.
! La répartition des pourboires suit une règle choisie par le restaurant, et chacun voit sa part.
! Le départ d'un employé coupe ses accès le jour même ; son historique reste.
~ Règle de répartition des pourboires (parts égales, selon les heures, selon le poste)
> Un employé qui quitte le restaurant ne peut plus se connecter dès sa date de départ.

== Paie
+ Récapitulatif par employé : heures normales, supplémentaires, de nuit, jours fériés, absences, repas, pourboires
+ Contrôle avant l'envoi : anomalies signalées
+ Mois clôturé : plus de modification sans réouverture
! Feedy prépare les éléments de paie, il ne calcule pas les fiches de paie : c'est le rôle du logiciel de paie ou du secrétariat social.
! Les formats d'export dépendent du pays et du prestataire.
~ Prestataire de paie, format d'export
> L'export du mois est accepté sans retouche par le prestataire.

== Tâches et consignes
+ Tâches qui reviennent : chaque jour, chaque semaine, chaque mois
+ Photo comme preuve
+ Tâche en retard signalée au responsable
+ Modèles de listes : ouverture, fermeture, nettoyage
! Une tâche cochée garde le nom de la personne et l'heure.
! Le cahier de transmission se lit à la prise de poste, avant le reste.
~ Listes, horaires, personnes ou postes concernés
> Le gérant voit à distance si la fermeture a été faite, et par qui.

== Annonces
+ Annonce à toute l'équipe, à la salle ou à la cuisine
+ Annonce programmée, avec date de fin
+ Les ruptures (« Cheddar en rupture, burger classique désactivé »), les remplacements et le plat du jour s'y ajoutent tout seuls, depuis la Carte
! Une annonce importante doit être lue avant de commencer à travailler.
! Le gérant voit qui a lu, et qui non.
~ Annonces obligatoires ou non
> Un serveur qui prend son poste voit les ruptures du jour avant sa première commande.

== Clients
+ Recherche par nom, téléphone, e-mail
+ Fusion de deux fiches en double
+ Étiquettes : habitué, client à soigner, professionnel
+ Notes de l'équipe
+ La fiche s'affiche à l'arrivée d'un client qui a réservé
+ Export et suppression des données d'un client, à sa demande
! Une seule fiche par personne, quel que soit le canal : réservation, commande, paiement, avis, fidélité.
! Rien n'est envoyé à un client sans son accord, donné par canal (e-mail, SMS) et gardé avec sa date.
! Une allergie notée sur la fiche est rappelée à la réservation et à la prise de commande.
! Les données sont gardées pendant une durée limitée, puis effacées ou rendues anonymes.
! Un client à table qui ne donne aucune coordonnée reste anonyme.
~ Durée de conservation, champs demandés à la réservation
> Un client qui réserve puis commande en ligne avec le même e-mail n'a qu'une fiche.

== Campagnes
+ Modèles de messages aux couleurs du restaurant
+ Envoi programmé, ou automatique (anniversaire, client perdu de vue depuis trois mois)
+ Lien de désinscription dans chaque message
+ Coût des SMS affiché avant l'envoi
! Un message ne part qu'aux clients qui ont accepté ce canal.
! Un client qui se désinscrit ne reçoit plus rien, tout de suite.
! Le résultat d'une campagne se mesure en réservations et en chiffre d'affaires obtenus, pas seulement en ouvertures.
~ Nom et adresse de l'expéditeur, fréquence maximale par client
> Une campagne « anniversaire » part seule, sans action du gérant, aux clients concernés et consentants.

== Événements
+ Formulaire de demande sur le site
+ Devis à partir de la carte et des menus de groupe, envoyé et accepté en ligne
+ Privatisation : la salle est bloquée dans les réservations
+ Traiteur : livraison, matériel, personnel
+ Liste de ce qu'il reste à faire avant le jour J
+ Facture finale, acomptes déduits
! Un devis accepté bloque la date et la salle.
! Le menu d'un événement alimente la mise en place et les achats.
~ Conditions d'acompte et d'annulation, menus de groupe
> Un devis accepté et son acompte apparaissent dans le carnet de réservations et dans les chiffres.

== Chiffres
+ Choisir la période, et comparer deux périodes
+ Par heure, par zone, par catégorie, par moyen de paiement
+ Remises, offerts, annulations
+ Temps d'attente moyen, durée d'occupation des tables
+ Pourboires
+ Export en tableur et en PDF
+ Tableau de bord sur téléphone, pour le gérant qui n'est pas sur place
! Les chiffres viennent des mêmes données que la caisse : un chiffre est le même partout.
! Chaque chiffre s'explique : on peut descendre jusqu'aux additions qui le composent.
! Les montants sont donnés hors taxes et toutes taxes, sans ambiguïté.
! Chaque rôle ne voit que les chiffres auxquels il a droit.
~ Objectifs (chiffre du jour, ticket moyen), services (midi, soir)
> Le chiffre du jour dans Chiffres est égal, au centime, au total des tickets de la caisse.

== Comptabilité
+ Plan de comptes adaptable, et comptes par famille de produits
+ Ventilation par moyen de paiement
+ Pourboires, cartes cadeaux, acomptes suivis à part des ventes
+ Clôture mensuelle : la période ne bouge plus
+ Le comptable se connecte avec son propre compte, en lecture seule
! Feedy n'est pas un logiciel de comptabilité : il prépare et exporte les écritures de vente.
! Une période clôturée ne se modifie plus.
! Les formats d'export dépendent du pays et du logiciel du comptable (FEC en France ; formats belges à préciser).
~ Logiciel du comptable, comptes, fréquence d'envoi
> Le comptable importe le mois dans son logiciel sans rien retaper.

== Factures
+ Coordonnées des clients professionnels retrouvées par leur numéro de TVA
+ Facture pour un événement, un devis, une carte cadeau
+ Avoir (note de crédit)
+ Relances
+ Facture demandée par le client depuis son téléphone à la fin du repas
! La numérotation est continue et sans trou ; une facture émise ne se modifie pas, elle se corrige par un avoir.
! Le format et le canal d'envoi obligatoires viennent du pack pays.
! Une facture reprend le détail de la TVA par taux de l'addition d'origine.
~ Mentions légales, conditions de paiement
> Une facture émise en Belgique à une entreprise part par le réseau Peppol et son accusé est gardé.

== Dépenses
+ Factures de fournisseurs reprises des Achats, sans ressaisie
+ Charges qui reviennent : loyer, énergie, assurances, abonnements
+ Photo d'un justificatif
+ Seuil de rentabilité du mois
! Le résultat du mois = ventes - matières - personnel - autres charges, avec le détail de chaque ligne.
! C'est un outil de pilotage, pas la comptabilité officielle.
~ Catégories de charges
> Le gérant voit à la mi-mois s'il est au-dessus ou en dessous de son seuil de rentabilité.

== Brief du jour
+ Météo du jour
+ Anniversaires et clients habitués attendus
+ Comparaison avec le même jour de la semaine précédente
+ Choisir ce qu'on reçoit, et à quelle heure
! Le brief est court : ce qui est normal n'y figure pas.
! Chaque ligne mène à l'écran qui permet d'agir.
~ Heure d'envoi, canal, destinataires
> Le brief du matin se lit en moins d'une minute.

== Prévisions
+ Événements locaux ajoutés à la main : match, marché, concert
+ Fourchette plutôt qu'un chiffre unique
+ Comparaison de la prévision avec ce qui s'est passé
! Une prévision n'est affichée que si l'historique est suffisant ; sinon Feedy le dit.
! La prévision est donnée avec son niveau de confiance.
~ Événements locaux
> Après trois mois d'historique, la prévision de couverts est donnée pour les sept jours à venir.

== Analyse de la carte
+ Quatre groupes : à garder, à pousser, à revoir, à retirer
+ Plats souvent commandés ensemble
+ Plats souvent annulés ou renvoyés
+ Suggestions concrètes : monter un prix, changer une place sur la carte
! Le classement croise la quantité vendue et la marge par plat.
! Un plat sans fiche technique est classé sur ses ventes seules, et le dit.
~ Période d'analyse
> Chaque plat de la carte est rangé dans un des quatre groupes, avec la raison.

== Contrôle
+ Tiroir ouvert sans vente
+ Additions rouvertes, tickets annulés après impression
+ Tables ouvertes longtemps sans commande
+ Comparaison entre serveurs et avec la moyenne
+ Rapport hebdomadaire au gérant
! Le journal ne se modifie pas et ne s'efface pas, même par le gérant.
! Une alerte signale un écart, elle n'accuse personne.
! L'équipe est informée de l'existence de ce suivi (obligation à vérifier selon le pays).
~ Seuils d'alerte
> Une annulation après encaissement apparaît dans le journal avec son auteur, son heure et sa raison.

== Groupe
+ Rôles au niveau du groupe : directeur, responsable de région
+ Prix différents selon le restaurant
+ Un changement de carte poussé à plusieurs restaurants d'un coup
+ Fournisseurs et commandes communs
+ Employés partagés entre restaurants
! Chaque restaurant garde sa caisse et sa conformité fiscale propres, selon son pays.
! Un utilisateur ne voit que les restaurants auxquels il a accès.
~ Ce qui est commun et ce qui est propre à chaque restaurant
> Le directeur compare le chiffre et la marge de ses restaurants sur une même page.

== Anti-gaspillage
+ Saisie rapide d'une perte : produit, quantité, raison
+ Raisons : périmé, trop préparé, erreur, retour de salle, casse
+ Part des pertes dans les achats
+ Vendre les invendus à prix réduit en fin de service
! Une perte saisie sort du stock.
! Les produits proches de leur date limite sont proposés pour le plat du jour.
~ Raisons de perte
> Le gérant connaît chaque semaine le coût de ses pertes, par produit et par raison.

== Borne de commande
+ Sur place ou à emporter, demandé au début
+ Plusieurs langues
+ Mode accessible : commandes placées en bas de l'écran, gros caractères
+ Ticket imprimé avec le numéro
+ Retour à l'accueil après une minute sans action
! Une borne en panne ou sans réseau le dit et renvoie au comptoir.
! La borne ne montre que ce qui est disponible.
! Le paiement passe par un terminal fixé à la borne.
~ Suggestions, langues, délai d'inactivité
> Un client commande et paie un menu en moins de 90 secondes.

== Marques virtuelles
+ Horaires propres à chaque enseigne
+ Le bon de cuisine porte le nom de l'enseigne
+ Emballage et consignes par enseigne
! Les enseignes partagent le même stock et la même cuisine.
! La comptabilité reste celle du restaurant ; les chiffres sont ventilés par enseigne.
~ Enseignes, cartes, plateformes de chaque enseigne
> Une rupture d'ingrédient retire les plats concernés de toutes les enseignes.

== Hôtels
+ Code QR dans la chambre
+ Livraison en chambre ou repas au restaurant
+ Liaison avec le logiciel de l'hôtel pour porter l'addition sur la chambre
+ Demi-pension et pension complète
! Une addition n'est portée sur une chambre qu'après vérification de la chambre et du nom.
! Les repas compris dans le séjour se suivent à part des ventes.
~ Logiciel de l'hôtel relié, formules de séjour
> Une addition portée sur la chambre apparaît sur la note de l'hôtel.
? Les logiciels d'hôtel à relier sont à choisir.

== Établissements
+ Type d'établissement : restaurant, bar, restauration rapide, traiteur
+ Fuseau horaire
+ Jours fériés et fermetures exceptionnelles
+ Teinte du logiciel pour l'équipe (douze teintes), et thème clair ou sombre
+ Aperçu en direct de ce que voient les clients
+ Numéro d'entreprise et de TVA
! Le pays de l'établissement fixe ses règles (pack pays) ; il ne se change plus une fois des ventes enregistrées.
! Les horaires servent partout : carte, réservations, commande en ligne, site, planning.
! Les données de deux comptes sont totalement séparées.
~ Tout cet écran est un réglage
> Créer un établissement et le rendre utilisable (carte importée, tables, équipe) prend moins d'une heure.

== Utilisateurs et droits
+ Invitation par e-mail
+ Connexion par e-mail et mot de passe, et double vérification pour le gérant
+ Verrouillage automatique d'une tablette partagée
+ Droits réglés par rôle, chaque droit écrit en une phrase
+ Créer un rôle sur mesure
+ Mot de passe oublié, appareil perdu : couper l'accès à distance
+ Une personne peut travailler dans plusieurs établissements
! Les droits se règlent par rôle, pas personne par personne.
! Le code personnel identifie l'auteur de chaque action sur une tablette partagée.
! Le journal des actions sensibles ne se modifie pas.
! Le comptable a un accès en lecture seule.
! Il reste toujours au moins un gérant par compte.
~ Rôles, droits de chaque rôle, délai de verrouillage
> Un serveur ne peut ni voir l'encaissé ni accorder une remise si son rôle ne le permet pas, sur aucun appareil.

== Matériel
+ Recherche des appareils sur le réseau du restaurant
+ Nom donné par le gérant à chaque appareil
+ Bouton « tester » : imprimer un essai
+ État de chaque appareil : en ligne, hors ligne, hors connexion, avec ce qu'il faut vérifier
+ Dire quoi s'imprime où : tickets, bons de cuisine, bons du bar
+ Imprimante de secours
+ Codes QR des tables à imprimer
+ Lecteur de codes-barres, balance (phase 2 et après)
! Une panne dit ce qui se passe en attendant, et quoi vérifier.
! Feedy fonctionne dans un navigateur : le matériel compatible est une liste publiée et testée.
! Un appareil inconnu ne se connecte pas au compte sans l'accord du gérant.
~ Appareils et rôle de chacun
> Ajouter une imprimante réseau et imprimer un essai prend moins de 5 minutes.
? Liste du matériel compatible à établir (imprimantes, terminaux de paiement, écrans de cuisine).

== Connexions
+ Caisses existantes, pour la phase 1
+ Stripe pour les paiements ; les contrats bancaires des restaurants en version 2
+ Accès pour des développeurs : interface de programmation documentée et messages automatiques à chaque événement (commande, paiement, rupture)
+ État de chaque connexion, et dernière synchronisation
+ Couper une connexion
! Chaque connexion demande l'accord du gérant et dit quelles données elle lit ou écrit.
! Une connexion en panne ne bloque pas le reste de Feedy.
~ Services reliés
> Le gérant voit d'un coup d'œil quelles connexions fonctionnent.
? Quelles caisses relier en premier (phase 1) : dépend du marché de lancement et des restaurants pilotes.

== Packs pays
+ Belgique d'abord, France ensuite ; un nouveau pays s'ajoute par des données, sans réécrire le logiciel
+ Formats : dates, nombres, adresses, numéros d'entreprise
+ Jours fériés
+ Règles du travail utilisées par le planning et le pointage
+ Allergènes et mentions obligatoires sur la carte
+ Écran d'explication pour le gérant : ce que le pays demande, et ce que Feedy applique
! Belgique : TVA 12 % (repas sur place), 6 % (à emporter), 21 % (boissons) ; caisse avec boîte noire ; facture électronique entre entreprises par Peppol. À faire valider.
! France : TVA 10 %, 5,5 %, 20 % ; logiciel de caisse certifié (NF525) ; facture électronique (Factur-X) selon le calendrier de la réforme. À faire valider.
! Un changement de taux par la loi s'applique à une date, sans toucher aux ventes passées.
! Feedy applique les règles, il ne conseille pas : l'écran renvoie au comptable.
~ Pays de l'établissement
> Le même restaurant, créé en Belgique ou en France, applique les bons taux sans aucun réglage du gérant.
? Tous les taux, seuils et dates sont à faire valider par un comptable ou un juriste de chaque pays avant tout usage réel.

== Abonnement
+ Période d'essai
+ Deux façons de s'abonner : un forfait qui regroupe des apps, ou des apps choisies une à une
+ Passer d'un forfait au choix à la carte, et l'inverse
+ Activer ou couper une app ; les apps dont elle a besoin sont proposées avec
+ Changer de formule, résilier, sans appeler personne
+ Récupérer toutes ses données en partant
+ Facturation par établissement
! Couper une app ne supprime pas ses données.
! Un impayé laisse un délai avant toute coupure, et ne bloque jamais l'encaissement en plein service.
! Les factures de Feedy respectent elles aussi la facture électronique.
~ Apps actives, moyen de paiement
> Le gérant active une app et peut s'en servir tout de suite.
? Les forfaits (lesquels, à quel prix) et le prix de chaque app restent à fixer. Une commission sur les paiements n'est pas retenue pour l'instant.

== Import
+ Lecture d'un PDF, d'une photo ou d'un tableur : plats, catégories, prix, descriptions
+ Ce qui est incertain est signalé, ligne par ligne
+ Reprise depuis l'adresse d'une carte en ligne
+ Reprise des ingrédients et des fournisseurs (phase 2)
+ Annuler un import
! Rien n'est ajouté à la carte avant que le gérant ait vérifié.
! Les plats importés ne sont pas en vente tant qu'ils n'ont pas été relus.
! Après l'import, Feedy dit ce qu'il reste à compléter : ingrédients (donc allergènes), photos, traductions.
! Le fichier clients n'est repris qu'avec les consentements d'origine.
~ Aucun
> Une carte de 30 plats en PDF est importée et vérifiée en moins de 15 minutes.
"""

det, cur = {}, None
for l in DETAIL.strip().splitlines():
    l = l.strip()
    if not l: continue
    if l.startswith("== "):
        cur = l[3:]; det[cur] = {"+": [], "!": [], "~": [], ">": [], "?": []}
    else:
        det[cur][l[0]].append(l[2:])
noms = [a["n"] for a in APPS]
assert set(det) == set(noms), (set(det) ^ set(noms))

apps = sorted(APPS, key=lambda a: (a["f"], noms.index(a["n"])))
num = {a["n"]: f"A{i:02d}" for i, a in enumerate(apps, 1)}
sert = {n: [b["n"] for b in apps if n in b["dep"]] for n in noms}

MOT = {
 "Catalogue": ["Articles (plats, boissons), catégories, cartes et leurs horaires.", "Groupes d'options : obligatoires ou facultatifs, nombre de choix minimum et maximum, supplément de prix.", "Menus et formules composés d'articles.", "Un prix par canal : sur place, à emporter, livraison, plateforme.",
               "Ingrédients liés à chaque plat, indispensables ou facultatifs. Chaque ingrédient porte ses allergènes.", "Allergènes d'un plat calculés d'après ses ingrédients.", "Photos, descriptions, traductions.", "États : en vente, masqué, épuisé aujourd'hui, indisponible faute d'ingrédient.", "Historique des prix et des changements."],
 "Commande": ["Un seul modèle de commande. Le canal est un paramètre : serveur, client à table, comptoir, à emporter, livraison, plateforme, borne, chambre.", "Des lignes avec options, note, couvert et service (entrées, plats, desserts).",
              "États d'une ligne : à envoyer, envoyée, en préparation, prête, servie, annulée.", "Envoi en cuisine par vagues, répartition par poste.", "Chaque action a un auteur et une heure.", "Une commande saisie hors connexion n'est enregistrée qu'une fois.", "Chaque changement publie un événement que les autres apps écoutent."],
 "Addition et paiement": ["L'addition d'une table réunit ses commandes.", "Partage : parts égales, par personne, par plat, montant libre.", "Remises et offerts, avec raison et droit.", "Pourboire, à part des ventes.", "Acomptes, cartes cadeaux, titres-restaurant, paiement mixte et en plusieurs fois.",
                          "Remboursement.", "Le total payé ne dépasse jamais le total dû.", "Paiement en ligne par Stripe : Feedy ne garde aucun numéro de carte. Le moteur est écrit pour qu'on puisse ajouter d'autres prestataires (contrats bancaires des restaurants, version 2).", "Reçu et facture."],
 "Stock": ["Ingrédients, unités, lieux de stockage.", "Recette : quantité de chaque ingrédient par plat et par option.", "Chaque vente retire les ingrédients ; une annulation les remet.", "Un ingrédient en rupture désactive tous les plats qui en contiennent, sur tous les canaux, prévient l'équipe, et les remet au retour.", "Un plat désactivé peut être réactivé avec un message et un ingrédient de remplacement.",
           "La rupture se déclare à la main (dès la phase 1) ou vient du stock à zéro (phase 2).", "Mouvements : réception, vente, perte, inventaire, transfert, chacun daté et signé.", "Valeur du stock."],
 "Fiscal": ["TVA selon le produit et le lieu de consommation.", "Numérotation continue des tickets et des factures.", "Données d'encaissement inaltérables, archivées pendant la durée légale.", "Clôtures de journée et de période.", "Mentions obligatoires.",
            "Tout est réglé par les données du pack pays ; les modules de conformité (boîte noire belge, certification française, facture électronique) se branchent sur des points prévus."],
 "Créneaux": ["Plages horaires, capacité, durée.", "Exceptions : fermetures, jours fériés, soirées.", "Fuseaux horaires.", "Un seul moteur pour les réservations, les retraits, les livraisons, la disponibilité de la carte et les horaires du personnel."],
 "Clients": ["Une fiche par personne, retrouvée par l'e-mail ou le téléphone.", "Fusion des doublons.", "Consentements par canal, datés.", "Historique sur tous les canaux.", "Allergies et préférences.", "Export et effacement à la demande, durée de conservation limitée."],
 "Notifications": ["Canaux : e-mail, SMS, alerte dans le logiciel, notification sur le téléphone.", "Modèles par langue, aux couleurs du restaurant ; l'expéditeur affiché est le restaurant.", "Préférences de chaque personne.", "Journal des envois et de leur résultat.", "Coût des SMS suivi."],
}
assert set(MOT) == {m[0] for m in MOTEURS}

o = []
w = o.append
w("# Cahier des charges de Feedy\n")
w("> Version 1 du 14 novembre 2026. Rédigé d'après la structure validée (`docs/STRUCTURE.md`), les décisions (`docs/DECISIONS.md`) et les 20 écrans de la phase 1 (`docs/ECRANS.md`).")
w("> Fichier généré par `docs/outils/cahier.py` : c'est là qu'on le modifie. Les apps et leurs fonctions de base viennent de `docs/outils/structure.py`.\n")
nf = sum(len(a["t"]) + len(det[a["n"]]["+"]) for a in apps); nr = sum(len(det[n]["!"]) for n in noms); nc = sum(len(det[n][">"]) for n in noms)
w(f"**{len(apps)} apps**, **{len(FAMILLES)} familles**, **{len(MOTEURS)} moteurs**, 3 phases. {nf} fonctions, {nr} règles de gestion, {nc} critères de réception.\n")
w("""## Sommaire

1. L'objet du document
2. Le produit
3. Les personnes
4. Les appareils
5. Les trois phases
6. Les exigences communes à tout le logiciel
7. Le socle et les moteurs
8. Les apps, une par une
9. Ce que Feedy ne fait pas
10. Les hypothèses et les questions ouvertes
11. Annexes

## 1. L'objet du document

Ce document dit ce que Feedy doit faire, app par app, pour qu'on puisse le construire, le chiffrer et le recevoir. Il ne détaille pas la technique : la stack retenue est notée dans `docs/DECISIONS.md` (TypeScript, NestJS, PostgreSQL, React, Next.js, Stripe).

Comment le lire :

- Chaque app a un numéro (`A01` à `A55`). Ses fonctions sont notées `F`, ses règles de gestion `R`, ses critères de réception `C`. Exemple : `A24-R1`.
- Une **fonction** est ce que la personne peut faire. Une **règle** est ce que le logiciel garantit. Un **réglage** est ce que chaque restaurant décide. Un **critère** est ce qu'on vérifie pour dire que c'est terminé.
- Les exigences communes (partie 6) valent pour toutes les apps et ne sont pas répétées.
- Ce qui touche au droit (TVA, caisse, travail, données personnelles) est écrit de bonne foi mais **doit être validé par un comptable ou un juriste de chaque pays**.

## 2. Le produit

Feedy est le logiciel tout-en-un du restaurant : la salle, la cuisine, les clients, la carte, les stocks, l'équipe, les chiffres et les comptes, dans un seul outil.

- **Son atout** n'est pas le nombre d'apps, c'est qu'elles partagent les mêmes données. Une vente connaît sa recette, donc son stock, son coût, sa marge, et ce qu'il faut recommander. Rien n'est saisi deux fois.
- **Son modèle** est celui d'Odoo : un socle, des moteurs communs, des apps qu'on active une à une, et des packs pays qui adaptent le tout par des données.
- **Sa cible** : les restaurants avec service à table d'abord. La restauration rapide, la livraison seule et l'hôtellerie viennent ensuite (famille « Autres métiers »).
- **Deux marques** : l'équipe du restaurant voit Feedy ; les clients du restaurant voient la marque du restaurant, avec la seule mention « Propulsé par feedy ».
- **Sa promesse** : servir plus vite et mieux, sans ressaisie.

## 3. Les personnes

| Personne | Ce qu'elle fait | Dans quelles conditions |
| --- | --- | --- |
| Gérant | Règle le restaurant, suit les chiffres, décide | Au bureau sur PC, ou à distance sur téléphone |
| Responsable de salle | Dirige le service, accorde les remises | Debout, pressé, sur tablette ou téléphone |
| Serveur | Prend les commandes, encaisse | Debout, une main prise, en plein coup de feu |
| Cuisine | Lit les bons, signale ce qui est prêt et ce qui manque | Écran lu à 2 ou 3 mètres, mains mouillées, chaleur |
| Comptable | Récupère les ventes, la TVA, les factures | Sur PC, en lecture seule, quelques fois par mois |
| Client du restaurant | Lit la carte, réserve, commande, paie, donne son avis | Sur son téléphone, sans appli ni compte, ne connaît pas Feedy |
| Livreur | Livre les commandes (phase 3) | Sur téléphone, en déplacement |
| Équipe Feedy | Aide les restaurants, suit le service | Accès d'assistance, tracé, avec l'accord du gérant |

Les rôles proposés d'office sont : gérant, responsable de salle, serveur, cuisine, comptable. Chaque restaurant peut ajuster les droits de chaque rôle.

## 4. Les appareils

| Appareil | Usage | Ce que ça impose |
| --- | --- | --- |
| Téléphone du client | Carte, commande, paiement, réservation | Navigateur, sans installation, réseau mobile moyen |
| Téléphone de l'équipe | Service, prise de commande, addition, planning | Densité « confort », cibles de 44 px, une main |
| Tablette | Prise de commande, addition, caisse, cuisine | 1024 px de large, au doigt, densité « confort » |
| PC | Gestion, réglages, chiffres | 1280 px et plus, densité « dense », menu à gauche |
| Écran de cuisine | Bons de commande | Thème sombre, gros caractères, tactile |
| Écran d'affichage | Commandes prêtes | Lecture seule, à plusieurs mètres |
| Borne | Commande debout (phase 3) | Tactile, terminal de paiement |
| Site public | Réservation, commande en ligne, site du restaurant | Téléphone d'abord, bien référencé |
| Papier, e-mail, SMS | Tickets, bons, reçus, confirmations, rappels | Imprimante thermique noir et blanc ; messages au nom du restaurant |

Feedy est un logiciel web : il s'ouvre dans un navigateur, sur tous ces appareils. La question d'applis à installer est dans les questions ouvertes.

## 5. Les trois phases
""")
PH = {1: "**Phase 1, la commande à table.** Le client commande et paie à table, la cuisine reçoit le bon. Feedy s'ajoute à la caisse existante.",
      2: "**Phase 2, tout le restaurant.** Feedy remplace la caisse et gère le restaurant entier.",
      3: "**Phase 3, aller plus loin.** Les apps qui font la différence une fois le reste en place."}
for p in (1, 2, 3):
    l = [a for a in apps if a["p"] == p]
    w(f"{PH[p]} {len(l)} apps : " + ", ".join(f"{a['n']} (`{num[a['n']]}`)" for a in l) + ".\n")
w("""Les 20 écrans de la phase 1 sont dessinés et validés (annexe B). Une app n'est activable que si les apps dont elle a besoin le sont.

## 6. Les exigences communes à tout le logiciel

### 6.1 Architecture

- `G-01` Un seul logiciel et une seule base de données, découpés en modules (un monolithe modulaire). Pas de services séparés.
- `G-02` Plusieurs restaurants clients sur la même installation, avec des données totalement séparées.
- `G-03` Plusieurs établissements par compte, dès le départ.
- `G-04` Chaque app déclare dans un manifeste : les apps dont elle a besoin, ses droits, ses réglages, les événements qu'elle publie et ceux qu'elle écoute.
- `G-05` Une app n'écrit que dans ses propres données. Elle parle aux autres par des événements et des points d'extension prévus, jamais en modifiant leur code.
- `G-06` Activer ou couper une app ne casse pas les autres et ne supprime aucune donnée.
- `G-07` Un nouveau pays s'ajoute par un pack de données et, si besoin, un module de conformité. Le reste du logiciel ne change pas.
- `G-08` On construit d'abord deux ou trois apps réelles (phase 1), puis on en tire ce qui se répète. On ne construit pas le cadre à vide.

### 6.2 Données

- `G-10` Une information n'est saisie qu'une fois. Un plat, un client, une table, un employé n'existent qu'à un endroit.
- `G-11` La chaîne vente, recette, stock, coût, marge, achats fonctionne sans ressaisie.
- `G-12` On ne supprime pas définitivement d'un geste : ce qui est retiré part à la Corbeille, d'où on peut le reprendre. Ce qui a servi à une vente reste dans l'historique.
- `G-13` Le restaurant peut exporter toutes ses données dans un format courant, à tout moment.
- `G-14` Chaque montant est juste au centime. Les règles d'arrondi sont écrites et les mêmes partout.
- `G-15` Les dates et les heures suivent le fuseau de l'établissement.

### 6.3 Temps réel et hors connexion

- `G-20` Ce qui change sur un appareil se voit sur les autres en moins d'une demi-seconde, sans recharger : commande, état d'un plat, paiement, rupture.
- `G-21` La prise de commande, la caisse et l'écran de cuisine continuent de fonctionner sans internet, puis se resynchronisent sans doublon ni perte.
- `G-22` L'écran dit toujours s'il est hors connexion, et ce qui n'est pas encore envoyé.
- `G-23` Deux personnes qui agissent sur la même table ne s'écrasent pas.

### 6.4 Rapidité et disponibilité

- `G-30` Les pages des clients s'affichent en moins de 2 secondes sur un téléphone en 4G.
- `G-31` Une action de service (ajouter un plat, envoyer, marquer prêt) répond en moins de 0,3 seconde à l'écran, et un écran déjà ouvert s'affiche en moins d'une demi-seconde.
- `G-32` Le service est disponible 99,999 % du temps (moins de 6 minutes d'arrêt par an), mises à jour comprises : elles se font sans coupure.
- `G-33` Sauvegardes quotidiennes, testées, gardées dans un autre lieu. Reprise en moins de 4 heures, perte de données de moins de 15 minutes (objectifs à confirmer).
- `G-34` Un restaurant plein un samedi soir (150 couverts, 20 appareils) ne ralentit pas.

### 6.5 Sécurité

- `G-40` Chaque personne a son compte. Sur une tablette partagée, un code personnel identifie qui agit.
- `G-41` Les droits se règlent par rôle et s'appliquent partout, y compris dans les exports et les chiffres.
- `G-42` Toute action sensible (annulation, remise, offert, changement de prix, de droits, export) est tracée : qui, quand, quoi. Ce journal ne se modifie pas.
- `G-43` Les échanges et les données sont chiffrés. Les mots de passe ne sont jamais lisibles.
- `G-44` Les paiements par carte passent par Stripe, prestataire certifié. Feedy ne voit ni ne garde aucun numéro de carte. Se brancher sur le contrat que le restaurant a déjà avec sa banque est à étudier pour la version 2.
- `G-45` Double vérification à la connexion pour les gérants, et pour l'équipe Feedy.
- `G-46` L'équipe Feedy n'accède aux données d'un restaurant qu'avec son accord, et chaque accès est tracé.
- `G-47` Test de sécurité par un tiers avant l'ouverture au public, puis chaque année.

### 6.6 Données personnelles

- `G-50` Feedy respecte le règlement européen sur les données personnelles. Le restaurant est responsable des données de ses clients, Feedy est son sous-traitant, avec un contrat qui le dit.
- `G-51` Rien n'est envoyé à un client sans son accord, donné canal par canal et gardé avec sa date.
- `G-52` Un client peut obtenir ses données, les faire corriger ou effacer.
- `G-53` Les données sont hébergées dans l'Union européenne.
- `G-54` Les données sont gardées pendant une durée limitée, puis effacées ou rendues anonymes.
- `G-55` Les données du personnel ne sont visibles que du gérant et de la personne concernée.

### 6.7 Interface

- `G-60` Toute l'interface suit le système de design « Saison » : jetons de `design/system/tokens.css`, composants de `composants.css`. Aucune valeur en dur.
- `G-61` Deux densités : « confort » pour le doigt (téléphone, tablette), « dense » pour le PC.
- `G-62` Thème clair et thème sombre. Douze teintes, choisies par le restaurant : une pour l'équipe, une pour ses clients.
- `G-63` Sur PC : menu à gauche, contenu sur une feuille blanche. Pas d'écran surchargé.
- `G-64` Vert et rouge uniquement pour les statuts, orange pour l'attention, toujours avec un mot ou une icône.
- `G-65` Icônes Lucide, jamais d'emoji ni de caractère à la place d'une icône.
- `G-66` Chaque écran a ses états : vide, en chargement, en erreur, hors connexion, sans droit. Un état vide dit quoi faire ensuite.
- `G-67` Un message d'erreur dit ce qui s'est passé, ce qui est gardé, et quoi faire.
- `G-68` Les textes suivent le ton de `docs/TON.md` : vouvoiement, phrases simples, typographie française, pas de jargon.
- `G-69` Côté clients, c'est la marque du restaurant qui s'affiche. Feedy n'y met que « Propulsé par feedy ».

### 6.8 Accessibilité

- `G-70` Niveau AA des règles d'accessibilité du web (WCAG 2.1) : contrastes mesurés, focus visible, vrais contrôles, tout au clavier.
- `G-71` Cibles de 44 px au moins sur les écrans au doigt.
- `G-72` Une information n'est jamais donnée par la couleur seule.
- `G-73` Les pages des clients sont lisibles par un lecteur d'écran.

### 6.9 Langues et pays

- `G-80` Le logiciel est traduisible. Français d'abord ; néerlandais et anglais ensuite.
- `G-81` La carte du restaurant se traduit en plusieurs langues, avec une aide à la traduction à relire.
- `G-82` Monnaie, formats de date, de nombre et d'adresse suivent le pays.
- `G-83` La Belgique est le pays de lancement ; la France suit. Le socle est conçu pour les deux dès le départ.

### 6.10 Messages et matériel

- `G-90` E-mails et SMS partent au nom du restaurant, à ses couleurs, dans la langue du client.
- `G-91` Chaque envoi est tracé, avec son résultat.
- `G-92` Le matériel compatible est une liste publiée et testée : imprimantes de tickets, écrans de cuisine, terminaux de paiement, tiroirs-caisse.
- `G-93` Une panne de matériel n'arrête pas le service : il y a toujours un moyen de secours, et l'écran dit lequel.

### 6.11 Aide et mise en route

- `G-95` Un restaurant peut démarrer seul : création du compte, import de la carte, tables, équipe, en moins d'une heure.
- `G-96` L'aide est dans le logiciel, à l'endroit où on en a besoin.
- `G-97` Une assistance est joignable pendant les heures de service.

## 7. Le socle et les moteurs

Le socle n'est pas une app : on ne le voit pas, mais tout s'appuie dessus.

### 7.1 Le socle

- `S-01` Comptes et établissements.
- `S-02` Utilisateurs, rôles, droits, code personnel.
- `S-03` Registre des apps : ce qui est installé, activé, et ce dont chaque app a besoin.
- `S-04` Bus d'événements : une app publie (« commande envoyée », « plat prêt », « ingrédient en rupture », « addition réglée »), les autres écoutent.
- `S-05` Réglages, par compte et par établissement.
- `S-06` Journal des actions.
- `S-07` Fichiers : photos, documents, justificatifs.
- `S-08` Traductions.
- `S-09` Corbeille.
- `S-10` Synchronisation hors connexion.
- `S-11` Interface de programmation pour les connexions extérieures.

### 7.2 Les moteurs
""")
for i, (n, d) in enumerate(MOTEURS, 1):
    w(f"#### M{i}. {n}\n\n{d}\n")
    for j, x in enumerate(MOT[n], 1): w(f"- `M{i}-{j}` {x}")
    w("")
w("## 8. Les apps, une par une\n")
for fi, (fn, fd) in enumerate(FAMILLES):
    w(f"### {fn}\n\n{fd}\n")
    for a in [x for x in apps if x["f"] == fi]:
        n, c, d = a["n"], num[a["n"]], det[a["n"]]
        w(f"#### {c}. {n}\n\n{a['d']}\n")
        l = ["*Pour* : " + ", ".join(QUI[q] for q in a["qui"]), "*Sur* : " + ", ".join(OU[x] for x in a["ou"].split()), f"*Phase* : {a['p']}"]
        if a["dep"]: l.append("*A besoin de* : " + ", ".join(f"{x} (`{num[x]}`)" for x in a["dep"]))
        if sert[n]: l.append("*Sert à* : " + ", ".join(f"{x} (`{num[x]}`)" for x in sert[n]))
        w(". ".join(l) + ".\n")
        w("**Fonctions**\n")
        for j, x in enumerate(a["t"] + d["+"], 1): w(f"- `{c}-F{j}` {x}")
        w("\n**Règles de gestion**\n")
        for j, x in enumerate(d["!"], 1): w(f"- `{c}-R{j}` {x}")
        if d["~"] and d["~"] != ["Aucun"]:
            w("\n**Réglages du restaurant**\n")
            for x in d["~"]: w(f"- {x}")
        w("\n**Terminé quand**\n")
        for j, x in enumerate(d[">"], 1): w(f"- `{c}-C{j}` {x}")
        if d["?"]:
            w("\n**À trancher**\n")
            for x in d["?"]: w(f"- {x}")
        w("")
w("""## 9. Ce que Feedy ne fait pas

- Feedy n'est pas un logiciel de comptabilité : il prépare les écritures de vente et les exporte.
- Feedy ne calcule pas les fiches de paie : il prépare les heures et les variables.
- Feedy n'est pas une banque : les paiements passent par un prestataire certifié.
- Feedy n'est pas un conseiller fiscal ou juridique : il applique les règles du pays et renvoie au comptable.
- Feedy n'est pas une plateforme de livraison ni un annuaire de restaurants : il n'apporte pas de clients, il aide à garder ceux du restaurant.
- En phase 1, Feedy n'encaisse pas à la place de la caisse : il s'y ajoute.

## 10. Les hypothèses et les questions ouvertes

### Ce qui est décidé (14 novembre 2026)

- **Pays de lancement : la Belgique.** La France suit.
- **Prix : les deux.** Des forfaits, ou des apps choisies une à une.
- **Commande d'un client depuis son téléphone : un réglage du restaurant.** Directement en cuisine, ou après validation d'un serveur.
- **Chaque plat est lié à ses ingrédients** : une rupture désactive tous les plats concernés, toute l'équipe est prévenue, et un plat peut être réactivé avec un message affiché sur la carte.
- **Les allergènes sont portés par les ingrédients** : ceux d'un plat se calculent tout seuls.
- **Un ingrédient facultatif ne désactive pas le plat** : seule l'option concernée est retirée.
- **Plat indisponible sur la carte du client : masqué ou grisé, au choix du restaurateur.**
- **Paiement : Stripe par défaut.** Les contrats des restaurants avec leur banque sont à étudier pour la version 2.
- **Disponibilité : 99,999 %. Rapidité : une demi-seconde.**

### Ce que j'ai supposé pour écrire ce document

- La cible de départ est le restaurant indépendant avec service à table.
- Feedy est un logiciel web, sans appli à installer au départ.
- En phase 1, la rupture d'un ingrédient se déclare à la main ; les quantités arrivent avec les stocks en phase 2.
- Les droits se règlent par rôle.
- Tous les clients sont invités à publier leur avis, pas seulement les satisfaits.
- Le premier affichage d'une page de client sur un réseau mobile reste visé à 2 secondes : une demi-seconde n'est pas tenable sur une 4G moyenne. À confirmer.

### Ce qui reste à décider

""")
q = [               "**La phase 1 et la caisse existante** : quelles caisses relier, et que fait Feedy quand la caisse du restaurant ne peut pas être reliée (ressaisie à la main, ou rien).",
          "**Applis à installer** : pour la tablette de caisse, l'écran de cuisine ou le téléphone de l'équipe, ou tout dans le navigateur.",
     "**La certification de la caisse** (phase 2) : calendrier, budget, organisme.",
     "**Le menu du logiciel** : une entrée par app, ou une entrée par famille.",
     "**Le ton** (`docs/TON.md`) : choisi avant le passage au design de Moni, jamais reconfirmé.",
     "**Le tableau** (`fd-table`), les champs et l'interrupteur : utilisés dans les écrans validés, mais jamais validés comme briques.",
     "**L'équipe, le budget et le calendrier** : rien n'est fixé ; ce document ne donne donc aucune date.",
     "**Les restaurants pilotes** : qui teste la phase 1, et à partir de quand."]
for x in q: w(f"- {x}")
for a in apps:
    for x in det[a["n"]]["?"]: w(f"- **{a['n']}** (`{num[a['n']]}`) : {x}")
w("\n## 11. Annexes\n\n### A. Toutes les apps\n\n| N° | App | Famille | Phase | Pour | Sur | A besoin de |\n| --- | --- | --- | --- | --- | --- | --- |")
for a in apps:
    w(f"| `{num[a['n']]}` | {a['n']} | {FAMILLES[a['f']][0]} | {a['p']} | {', '.join(QUI[q] for q in a['qui'])} | {', '.join(OU[x] for x in a['ou'].split())} | {', '.join(a['dep']) or 'rien'} |")
w("""
### B. Les écrans de la phase 1

Les 20 écrans de la phase 1 sont dessinés et validés. Leurs maquettes et leurs liens sont dans `docs/ECRANS.md` ; elles font partie de ce cahier des charges.

| Écran | App | Appareil |
| --- | --- | --- |
| 1, 1 bis, 2 | Carte QR | Téléphone |
| 3, 4 | Commande à table | Téléphone |
| 5, 6, 7 | Paiement à table | Téléphone |
| 8 | Service | PC, téléphone |
| 9 | Plan de salle | PC, tablette |
| 10 | Prise de commande | Tablette, téléphone |
| 11 | Addition | Tablette, téléphone |
| 12 | Écran cuisine | Écran |
| 13, 14 | Carte | PC |
| 15 | Import | PC |
| 16 | Établissements | PC |
| 17 | Utilisateurs et droits | PC |
| 18 | Matériel | PC |
| 19 | Packs pays | PC |
| 20 | Connexion | Tous |
| 21 (proposé) | Carte, Service, Carte QR : un ingrédient en rupture | Téléphone |

### C. Les documents du projet

- `docs/STRUCTURE.md` : la liste des apps (source de ce document).
- `docs/DECISIONS.md` : le journal des décisions.
- `docs/ECRANS.md` : les écrans, leur état et leurs maquettes.
- `docs/TON.md` : le ton des textes.
- `design/system/` : le système de design.
""")
out = "\n".join(o)
out = re.sub(r"\n{3,}", "\n\n", out)
open(os.path.join(root, "docs", "CAHIER-DES-CHARGES.md"), "w").write(out)
print(f"{len(apps)} apps, {nf} fonctions, {nr} règles, {nc} critères, {len(out.splitlines())} lignes")
