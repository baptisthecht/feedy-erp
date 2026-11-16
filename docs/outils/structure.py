"""Structure de Feedy : la liste de tout ce que le logiciel propose, rangé en apps.
Ce fichier est la source. Il génère docs/STRUCTURE.md et design/structure.html.
Usage : python3 docs/outils/structure.py   (depuis la racine du projet)"""
import re, os, glob, html, json

# (famille, description de la famille)
FAMILLES = [
 ("Salle et service", "Ce que l'équipe de salle utilise pendant le service."),
 ("Côté clients", "Ce que voient les clients du restaurant, sur leur téléphone ou sur le web. La marque affichée est celle du restaurant."),
 ("Cuisine", "Ce qui se passe derrière le passe."),
 ("Carte, stocks et achats", "Ce qu'on vend, ce qu'on a, ce qu'on commande."),
 ("Équipe", "Les personnes, leurs horaires et leur paie."),
 ("Clients et marketing", "Connaître ses clients et les faire revenir."),
 ("Gestion et finance", "Piloter le restaurant et tenir ses comptes."),
 ("Autres métiers", "Pour ouvrir Feedy à d'autres formes de restauration."),
 ("Réglages", "Ce qu'on configure une fois, et le socle commun à toutes les apps."),
]
# Qui : G gérant, S salle, C cuisine, K client du restaurant, X comptable
# Où : pc, tablette, tel, ecran (écran de cuisine), web (site public)
# Phase : 1 le module d'accroche, 2 gérer tout le restaurant, 3 aller plus loin
APPS = [
 # ---- Salle et service
 dict(f=0, n="Service", i="layout-dashboard", p=1, qui="GS", ou="pc tablette tel", dep=[],
      d="La vue d'ensemble du service en cours.",
      t=["Tables à traiter, en cours et libres", "Chiffres du service : couverts, encaissé, attente des plats", "Alertes : retards, ruptures, additions demandées", "Réservations et commandes en ligne à venir"]),
 dict(f=0, n="Plan de salle", i="map", p=1, qui="GS", ou="pc tablette", dep=[],
      d="Le dessin de la salle et l'état de chaque table.",
      t=["Zones (salle, terrasse, étage) et tables à placer soi-même", "État de chaque table en couleur et en mots", "Regrouper ou séparer des tables", "Attribuer une table à un serveur"]),
 dict(f=0, n="Prise de commande", i="clipboard-list", p=1, qui="S", ou="tablette tel", dep=["Carte"],
      d="Le serveur prend la commande à la table.",
      t=["Choisir les plats, les options et les cuissons", "Notes et allergies pour la cuisine", "Envoyer en cuisine par service (entrées, plats, desserts)", "Modifier ou annuler une ligne", "Fonctionne sans connexion, puis se resynchronise"]),
 dict(f=0, n="Addition", i="receipt", p=1, qui="S", ou="tablette tel pc", dep=["Prise de commande"],
      d="Préparer l'addition et la partager.",
      t=["Diviser en parts égales, par personne ou par plat", "Remises, offerts, pourboires", "Acomptes et titres-restaurant", "Ticket imprimé ou envoyé par e-mail"]),
 dict(f=0, n="Caisse", i="calculator", p=2, qui="GS", ou="tablette pc", dep=["Addition", "Packs pays"],
      d="Encaisser et rester en règle avec le fisc.",
      t=["Carte bancaire, espèces, titres-restaurant, paiement mixte", "Vente au comptoir, sans table", "Fond de caisse, clôture de journée, ticket Z", "Conformité fiscale du pays (NF525 en France, boîte noire en Belgique)", "Tiroir-caisse, imprimante et terminal de paiement"]),
 # ---- Côté clients
 dict(f=1, n="Carte QR", i="qr-code", p=1, qui="K", ou="tel", dep=["Carte"],
      d="La carte du restaurant sur le téléphone du client, en scannant un code.",
      t=["Un code par table", "Photos, descriptions, allergènes calculés d'après les ingrédients", "Plusieurs langues", "Plats épuisés ou désactivés : masqués ou grisés tout seuls, au choix du restaurateur", "Filtres par allergie et par régime (végétarien, sans gluten, halal)", "Aux couleurs du restaurant"]),
 dict(f=1, n="Commande à table", i="smartphone", p=1, qui="K", ou="tel", dep=["Carte QR", "Écran cuisine"],
      d="Le client commande depuis son téléphone, sans attendre le serveur.",
      t=["Panier commun à toute la table", "Options, cuissons, remarques", "Recommander un verre ou un dessert en cours de repas", "Appeler le serveur", "« Tout se passe bien ? » : un retour discret pendant le repas, pour rattraper un problème avant l'avis en ligne", "Suivi de la commande après l'envoi ; le restaurant choisit s'il affiche le temps estimé et le suivi plat par plat"]),
 dict(f=1, n="Paiement à table", i="credit-card", p=1, qui="K", ou="tel", dep=["Addition"],
      d="Le client paie depuis son téléphone et partage l'addition.",
      t=["Payer sa part, un montant ou toute l'addition", "Pourboire : le restaurateur règle les pourcentages proposés et celui qui est choisi d'avance", "Reçu par e-mail", "Note de frais : une facture avec TVA envoyée d'un geste au client professionnel", "Apple Pay, Google Pay, carte bancaire"]),
 dict(f=1, n="Réservations", i="calendar-days", p=2, qui="KGS", ou="web tel pc tablette", dep=["Plan de salle"],
      d="Réserver une table en ligne, et gérer le carnet côté restaurant.",
      t=["Page de réservation et bouton à poser sur un site", "Créneaux, capacité, durée d'un repas", "Confirmation et rappel par e-mail ou SMS", "Acompte ou empreinte de carte contre les absences", "Liste d'attente", "Précommande : choisir son menu à l'avance, pratique pour les groupes", "Carnet du jour et attribution des tables"]),
 dict(f=1, n="Commande en ligne", i="shopping-bag", p=2, qui="KGS", ou="web tel pc tablette", dep=["Carte", "Écran cuisine"],
      d="Commander à emporter ou en livraison.",
      t=["Retrait sur place ou livraison", "Créneaux et délais de préparation", "Zones et frais de livraison", "Paiement en ligne", "Suivi de la commande pour le client", "Accepter, refuser ou mettre en pause côté restaurant"]),
 dict(f=1, n="Site du restaurant", i="globe", p=3, qui="KG", ou="web", dep=["Carte"],
      d="Un site vitrine prêt à l'emploi.",
      t=["Présentation, horaires, plan d'accès", "La carte, toujours à jour", "Boutons Réserver et Commander", "Nom de domaine du restaurant"]),
 dict(f=1, n="Avis", i="star", p=2, qui="KG", ou="tel pc", dep=["Clients"],
      d="Demander un avis après la visite et y répondre.",
      t=["E-mail ou SMS le lendemain", "Note et commentaire privés", "Invitation à publier sur Google quand l'avis est bon", "Répondre aux avis depuis Feedy"]),
 dict(f=1, n="Fidélité et cartes cadeaux", i="gift", p=3, qui="KG", ou="tel pc", dep=["Clients", "Addition"],
      d="Récompenser les habitués et vendre des bons.",
      t=["Points ou tampons", "Récompenses", "Cartes cadeaux à offrir", "Solde utilisable en caisse et en ligne"]),
 # ---- Cuisine
 dict(f=2, n="Écran cuisine", i="chef-hat", p=1, qui="C", ou="ecran tablette", dep=["Prise de commande"],
      d="Les bons de commande à l'écran, à la place du papier.",
      t=["Bons par ordre d'arrivée, avec le temps écoulé", "Étapes : à faire, en cours, prêt", "Postes séparés (chaud, froid, bar, pâtisserie)", "Allergies bien visibles", "Commandes sur place, à emporter et en livraison au même endroit", "Prévenir la salle quand c'est prêt"]),
 dict(f=2, n="Fiches techniques", i="book-open", p=2, qui="GC", ou="pc tablette", dep=["Carte", "Stocks"],
      d="La recette de chaque plat, avec son coût.",
      t=["Ingrédients et quantités", "Coût de revient et marge du plat", "Étapes et photos de dressage"]),
 dict(f=2, n="Mise en place", i="timer", p=3, qui="C", ou="tablette", dep=["Fiches techniques"],
      d="Ce qu'il faut préparer avant le service.",
      t=["Liste de préparation selon les réservations et les ventes habituelles", "Cocher ce qui est fait", "Étiquettes avec date limite"]),
 dict(f=2, n="Hygiène", i="thermometer", p=3, qui="GC", ou="tablette pc", dep=[],
      d="Les relevés obligatoires, sans classeur.",
      t=["Températures des frigos", "Plan de nettoyage", "Traçabilité des produits reçus", "Historique à montrer en cas de contrôle"]),
 # ---- Carte, stocks, achats
 dict(f=3, n="Carte", i="list", p=1, qui="G", ou="pc tablette", dep=[],
      d="Tout ce que le restaurant vend, au même endroit.",
      t=["Plats, boissons, catégories", "Options, suppléments, cuissons", "Menus et formules", "Prix selon le canal (sur place, à emporter, livraison)", "Disponibilité selon l'heure et le jour", "Photos, descriptions, traductions", "Ingrédients de chaque plat, avec leurs allergènes : ceux du plat se calculent tout seuls", "Un ingrédient en rupture désactive tous les plats qui en contiennent, et toute l'équipe est prévenue", "Réactiver un plat avec un message affiché sur la carte (« le cheddar est remplacé par de l'emmental aujourd'hui »)", "Marquer un plat ou un ingrédient épuisé d'un geste"]),
 dict(f=3, n="Stocks", i="boxes", p=2, qui="GC", ou="pc tablette", dep=["Fiches techniques"],
      d="Savoir ce qu'il reste, sans compter tous les jours.",
      t=["Le stock baisse tout seul à chaque vente", "Un ingrédient à zéro rend indisponibles tous les plats qui en contiennent, partout (carte, commande, plateformes)", "Inventaire", "Pertes et casse", "Alertes de stock bas", "Valeur du stock"]),
 dict(f=3, n="Achats", i="truck", p=2, qui="G", ou="pc", dep=["Stocks"],
      d="Commander chez les fournisseurs et suivre les livraisons.",
      t=["Fournisseurs et leurs prix", "Commandes proposées selon le stock et les ventes", "Réception et écarts", "Factures des fournisseurs"]),
 # ---- Équipe
 dict(f=4, n="Planning", i="calendar", p=2, qui="GS", ou="pc tel", dep=["Équipe"],
      d="Les horaires de la semaine.",
      t=["Créer le planning par poste", "Chaque employé voit ses horaires sur son téléphone", "Échanges et remplacements", "Coût du personnel comparé au chiffre d'affaires prévu"]),
 dict(f=4, n="Pointage", i="clock", p=2, qui="GSC", ou="tablette tel", dep=["Planning"],
      d="Les heures réellement faites.",
      t=["Pointer à l'arrivée et au départ", "Écarts avec le planning", "Heures supplémentaires", "Feuilles d'heures"]),
 dict(f=4, n="Équipe", i="users", p=2, qui="G", ou="pc", dep=[],
      d="Les fiches des employés.",
      t=["Coordonnées, poste, contrat", "Documents", "Congés et absences", "Répartition des pourboires"]),
 dict(f=4, n="Paie", i="banknote", p=3, qui="GX", ou="pc", dep=["Pointage"],
      d="Préparer la paie sans ressaisie.",
      t=["Heures et variables du mois", "Export vers le logiciel de paie ou le secrétariat social"]),
 # ---- Clients et marketing
 dict(f=5, n="Clients", i="heart", p=2, qui="GS", ou="pc tablette", dep=[],
      d="Le fichier des clients du restaurant.",
      t=["Une fiche par client, créée toute seule à la réservation ou à la commande", "Historique des visites et des dépenses", "Préférences et allergies", "Consentements (RGPD)"]),
 dict(f=5, n="Campagnes", i="megaphone", p=3, qui="G", ou="pc", dep=["Clients"],
      d="Écrire à ses clients.",
      t=["E-mails et SMS", "Groupes de clients (habitués, perdus de vue, anniversaires)", "Offres et codes promo", "Résultats : ouvertures, réservations obtenues"]),
 dict(f=5, n="Événements", i="party-popper", p=3, qui="G", ou="pc", dep=["Clients", "Réservations"],
      d="Les groupes, les privatisations et le traiteur.",
      t=["Demandes et devis", "Menus de groupe", "Acomptes", "Suivi jusqu'au jour J"]),
 # ---- Gestion et finance
 dict(f=6, n="Chiffres", i="chart-column", p=2, qui="G", ou="pc tel", dep=[],
      d="Comprendre comment va le restaurant.",
      t=["Chiffre d'affaires par jour, service, canal, serveur", "Plats les plus vendus et les plus rentables", "Ticket moyen, couverts, taux de remplissage", "Coût des matières et du personnel", "Comparaison avec la semaine ou l'année précédente"]),
 dict(f=6, n="Comptabilité", i="landmark", p=2, qui="GX", ou="pc", dep=["Caisse", "Packs pays"],
      d="Les écritures prêtes pour le comptable.",
      t=["Journal des ventes et TVA par taux", "Export vers le logiciel comptable", "Rapprochement des encaissements", "Accès réservé au comptable"]),
 dict(f=6, n="Factures", i="file-text", p=2, qui="GX", ou="pc", dep=["Packs pays"],
      d="Les factures des clients professionnels.",
      t=["Facture à partir d'une addition", "Facture électronique obligatoire (Peppol en Belgique, Factur-X en France)", "Suivi des paiements"]),
 dict(f=6, n="Dépenses", i="wallet", p=3, qui="G", ou="pc", dep=["Chiffres"],
      d="Ce qui sort, pour voir la marge réelle.",
      t=["Charges fixes et variables", "Résultat du mois", "Prévision de trésorerie"]),
 # ---- Réglages et socle
 dict(f=8, n="Établissements", i="store", p=1, qui="G", ou="pc", dep=[],
      d="Le ou les restaurants du compte.",
      t=["Coordonnées, horaires, fermetures", "Plusieurs établissements sous un même compte", "Logo et couleurs du restaurant pour les pages côté clients", "Langue, monnaie, pays"]),
 dict(f=8, n="Utilisateurs et droits", i="key-round", p=1, qui="G", ou="pc", dep=[],
      d="Qui peut faire quoi.",
      t=["Comptes de l'équipe", "Rôles : gérant, responsable, serveur, cuisine, comptable", "Code personnel pour se connecter vite sur une tablette partagée", "Journal des actions sensibles (annulations, remises)"]),
 dict(f=8, n="Matériel", i="plug", p=1, qui="G", ou="pc", dep=[],
      d="Les appareils branchés à Feedy.",
      t=["Imprimantes de tickets et de cuisine", "Terminaux de paiement", "Écrans de cuisine et tablettes", "Tiroirs-caisse"]),
 dict(f=8, n="Connexions", i="settings", p=3, qui="G", ou="pc", dep=[],
      d="Les services extérieurs reliés à Feedy.",
      t=["Plateformes de livraison (Uber Eats, Deliveroo)", "Logiciels de comptabilité et de paie", "Prestataire de paiement", "Google (fiche du restaurant, avis)"]),
 dict(f=8, n="Packs pays", i="scale", p=1, qui="G", ou="pc", dep=[],
      d="Les règles de chaque pays, choisies une fois.",
      t=["Taux de TVA selon le produit et le lieu de consommation", "Mentions obligatoires sur les tickets et les factures", "Conformité de la caisse", "Facture électronique"]),
 dict(f=8, n="Abonnement", i="badge-check", p=2, qui="G", ou="pc", dep=[],
      d="L'abonnement du restaurant à Feedy.",
      t=["Choisir les apps qu'on utilise", "Factures de Feedy", "Moyen de paiement"]),
 # ---- Ajouts du 14 nov. 2026 (validés par Baptist : « ajoute tout »)
 dict(f=0, n="Plateformes de livraison", i="bike", p=2, qui="GS", ou="tablette pc", dep=["Carte", "Écran cuisine"],
      d="Les commandes Uber Eats, Deliveroo et autres arrivent dans Feedy.",
      t=["Une seule tablette au lieu d'une par plateforme", "La carte et les ruptures envoyées à toutes les plateformes", "Les commandes partent en cuisine comme les autres", "Chiffres par plateforme, commissions comprises"]),
 dict(f=0, n="Livraison", i="navigation", p=3, qui="GS", ou="tel pc", dep=["Commande en ligne", "Équipe", "Addition"],
      d="Pour les restaurants qui livrent eux-mêmes.",
      t=["Attribuer les commandes aux livreurs", "Tournées et suivi sur une carte", "Le client voit où en est sa commande", "Preuve de remise"]),
 dict(f=1, n="File d'attente", i="hourglass", p=2, qui="KS", ou="tel tablette", dep=["Plan de salle"],
      d="Accueillir sans réservation, sans faire attendre debout.",
      t=["Le client s'inscrit en arrivant, ou en scannant un code", "Temps d'attente estimé", "SMS quand la table est prête", "Liste du jour côté salle"]),
 dict(f=1, n="Écran commande prête", i="monitor", p=2, qui="K", ou="ecran", dep=["Écran cuisine"],
      d="Les numéros des commandes à emporter, en préparation et prêtes.",
      t=["Mise à jour toute seule depuis la cuisine", "Aux couleurs du restaurant", "Annonce sonore possible"]),
 dict(f=1, n="Soirées à thème", i="ticket", p=3, qui="KG", ou="web tel pc", dep=["Clients"],
      d="Vendre des places à l'avance.",
      t=["Saint-Valentin, réveillon, dégustation, concert", "Menu unique et nombre de places limité", "Paiement à la réservation", "Liste des participants"]),
 dict(f=2, n="Écran du passe", i="layers", p=2, qui="CS", ou="ecran", dep=["Écran cuisine"],
      d="Faire partir ensemble les plats d'une même table.",
      t=["Vue par table, tous postes confondus", "Ce qui est prêt et ce qui manque encore", "Signal à la salle quand la table peut partir"]),
 dict(f=4, n="Tâches et consignes", i="list-checks", p=2, qui="GSC", ou="tablette tel", dep=["Équipe"],
      d="Ce qu'il faut faire, et ce qu'il faut savoir.",
      t=["Listes d'ouverture et de fermeture à cocher", "Tâches à une personne ou à un poste", "Cahier de transmission entre l'équipe du midi et celle du soir", "Historique : qui a fait quoi"]),
 dict(f=4, n="Annonces", i="message-square", p=2, qui="GSC", ou="tel tablette", dep=["Équipe"],
      d="Ce que toute l'équipe doit voir en début de service.",
      t=["Plat du jour, ruptures, consignes", "Affichées à la prise de poste", "Accusé de lecture"]),
 dict(f=6, n="Brief du jour", i="sunrise", p=2, qui="G", ou="pc tel", dep=["Chiffres"],
      d="Le matin, ce qui attend le restaurant. Le soir, le bilan.",
      t=["Réservations, absences, produits à commander", "Bilan du service : chiffre, couverts, incidents", "Par e-mail ou dans Feedy", "Ce qui sort de l'ordinaire est mis en avant"]),
 dict(f=6, n="Prévisions", i="trending-up", p=3, qui="G", ou="pc", dep=["Chiffres"],
      d="L'affluence attendue dans les jours qui viennent.",
      t=["D'après l'historique, la météo, les jours fériés et les vacances", "Couverts et chiffre d'affaires prévus", "Sert au planning et aux achats"]),
 dict(f=6, n="Analyse de la carte", i="chart-pie", p=2, qui="G", ou="pc", dep=["Chiffres", "Carte"],
      d="Quels plats garder, pousser, revoir ou retirer.",
      t=["Chaque plat classé selon ses ventes et sa marge", "Plats qui se vendent mais ne rapportent rien", "Effet d'un changement de prix", "Évolution d'un mois sur l'autre"]),
 dict(f=6, n="Contrôle", i="shield", p=2, qui="G", ou="pc tel", dep=["Utilisateurs et droits"],
      d="Repérer ce qui sort de l'ordinaire en caisse.",
      t=["Annulations, remises et offerts, par serveur", "Écarts de caisse", "Alertes quand un seuil est dépassé", "Détail de chaque action, avec l'heure et l'auteur"]),
 dict(f=6, n="Groupe", i="building-2", p=3, qui="G", ou="pc", dep=["Établissements", "Chiffres"],
      d="Piloter plusieurs restaurants ensemble.",
      t=["Comparer les établissements", "Une carte commune, avec des différences par restaurant", "Transferts de stock de l'un à l'autre", "Chiffres consolidés"]),
 dict(f=6, n="Anti-gaspillage", i="leaf", p=3, qui="GC", ou="pc tablette", dep=["Stocks"],
      d="Voir ce qui part à la poubelle, et ce que ça coûte.",
      t=["Pertes et invendus par produit", "Coût par semaine", "Produits proches de leur date limite", "Pistes pour réduire : quantités, plat du jour"]),
 dict(f=7, n="Borne de commande", i="tablet", p=3, qui="K", ou="borne", dep=["Carte", "Écran cuisine"],
      d="Le client commande et paie debout, sur une borne.",
      t=["Pour la restauration rapide", "Carte en grand, photos, suggestions", "Paiement par carte", "Numéro de commande à retirer"]),
 dict(f=7, n="Marques virtuelles", i="tags", p=3, qui="G", ou="pc", dep=["Commande en ligne", "Plateformes de livraison"],
      d="Plusieurs enseignes de livraison sur une seule cuisine.",
      t=["Une carte et un nom par enseigne", "Tout arrive sur le même écran de cuisine", "Chiffres par enseigne"]),
 dict(f=7, n="Hôtels", i="bed", p=3, qui="KGS", ou="tel tablette pc", dep=["Commande à table", "Addition"],
      d="Le restaurant d'un hôtel.",
      t=["Commande depuis la chambre", "Addition portée sur la chambre", "Petit-déjeuner compris ou en supplément"]),
 dict(f=8, n="Import", i="upload", p=1, qui="G", ou="pc", dep=["Carte"],
      d="Arriver dans Feedy sans tout ressaisir.",
      t=["La carte reprise depuis un PDF ou une photo", "Les données de l'ancienne caisse : produits, clients, historique", "Vérification avant de valider", "Reprise du fichier clients"]),
]
MOTEURS = [
 ("Catalogue", "Les plats, leurs options et leurs prix. Utilisé par la carte, la commande, la caisse, le site."),
 ("Commande", "Une seule sorte de commande, qu'elle vienne du serveur, du client à table, du site ou du comptoir."),
 ("Addition et paiement", "Le partage, les remises, les pourboires, les moyens de paiement."),
 ("Stock", "Chaque plat est lié à ses ingrédients. Chaque vente les retire du stock ; un ingrédient en rupture rend indisponibles tous les plats qui en contiennent."),
 ("Fiscal", "La TVA, la numérotation et l'archivage, réglés par le pack du pays."),
 ("Créneaux", "Les plages horaires : réservations, retraits, horaires du personnel."),
 ("Clients", "Une fiche unique par personne, quel que soit le canal."),
 ("Notifications", "E-mails, SMS et alertes dans le logiciel."),
]
QUI = {"G": "Gérant", "S": "Salle", "C": "Cuisine", "K": "Client du restaurant", "X": "Comptable"}
OU = {"pc": "PC", "tablette": "Tablette", "tel": "Téléphone", "ecran": "Écran", "web": "Site public", "borne": "Borne"}
PHASES = {1: "Phase 1 : la commande à table", 2: "Phase 2 : tout le restaurant", 3: "Phase 3 : aller plus loin"}

# Ce qui se vend (décidé avec Baptist le 16 nov. 2026) : les 55 apps dépendent trop les unes des autres pour être vendues une par une.
# On vend un socle, compris dans tout abonnement, et neuf apps. La même liste, par clés, est dans packages/core/src/offres.ts (c'est elle que le code lit).
SOCLE = ("Feedy Salle", "De quoi tenir un service, de la carte à l'addition. Compris dans tout abonnement.",
         ["Établissements", "Utilisateurs et droits", "Packs pays", "Abonnement", "Matériel", "Carte", "Import", "Plan de salle", "Service", "Prise de commande", "Écran cuisine", "Addition", "Clients", "Chiffres", "Équipe"])
OFFRES = [
 ("Caisse", "Encaisser au comptoir, clôturer la journée, facturer et préparer la comptabilité.", ["Caisse", "Factures", "Comptabilité"]),
 ("QR à table", "Les clients lisent la carte, commandent et paient depuis leur téléphone, à table ou depuis leur chambre.", ["Carte QR", "Commande à table", "Paiement à table", "Hôtels"]),
 ("Vente à emporter", "La commande en ligne, la livraison, la borne, les plateformes et les marques virtuelles.", ["Commande en ligne", "Écran commande prête", "Livraison", "Borne de commande", "Plateformes de livraison", "Marques virtuelles"]),
 ("Réservations", "Les réservations, la file d'attente, les soirées à billets et les événements privés.", ["Réservations", "File d'attente", "Événements", "Soirées à thème"]),
 ("Fidélisation", "La fidélité, les campagnes par e-mail et SMS, et les avis.", ["Fidélité et cartes cadeaux", "Campagnes", "Avis"]),
 ("Cuisine", "Les fiches techniques, les stocks, les achats, la mise en place, l'hygiène et l'anti-gaspillage.", ["Fiches techniques", "Stocks", "Achats", "Mise en place", "Hygiène", "Anti-gaspillage", "Écran du passe"]),
 ("Équipe", "Le planning, le pointage, les tâches, les annonces et la préparation de la paie.", ["Planning", "Pointage", "Tâches et consignes", "Annonces", "Paie"]),
 ("Pilotage", "Le brief du jour, l'analyse de la carte, le contrôle, les prévisions et les dépenses.", ["Brief du jour", "Analyse de la carte", "Contrôle", "Prévisions", "Dépenses"]),
 ("Réseau", "Plusieurs établissements, le site du restaurant et les connexions avec d'autres logiciels.", ["Groupe", "Site du restaurant", "Connexions"]),
]
FORFAITS = [("Essentiel", "Le socle seul."), ("Service", "Le socle, la Caisse, le QR à table et les Réservations."), ("Complet", "Le socle et les neuf apps.")]

root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
noms = {a["n"] for a in APPS}
for a in APPS:
    for d in a["dep"]: assert d in noms, (a["n"], d)
# chaque app est rangée une fois, et n'a besoin que du socle ou d'apps de sa propre offre
rangees = SOCLE[2] + [n for _, _, ms in OFFRES for n in ms]
assert sorted(rangees) == sorted(noms), (set(rangees) ^ noms)
offre_de = {n: o for o, _, ms in OFFRES for n in ms}
soucis = [(a["n"], d) for a in APPS for d in a["dep"] if not (d in SOCLE[2] or offre_de.get(d) == offre_de.get(a["n"]))]
assert not soucis, soucis

# ---------- docs/STRUCTURE.md
md = ["# Structure de Feedy", "",
      "> Tout ce que Feedy propose, rangé en apps. Validée par Baptist le 14 nov. 2026.",
      "> Fichier généré par `docs/outils/structure.py` : c'est là qu'on modifie la liste. Vue en page : `design/structure.html`.", "",
      f"**{len(APPS)} apps** dans **{len(FAMILLES)} familles**, sur **{len(MOTEURS)} moteurs** communs.", "",
      "## Les trois phases", "",
      "| Phase | Idée | Apps |", "| --- | --- | --- |"]
idee = {1: "Le module d'accroche : le client commande et paie à table, la cuisine reçoit le bon. Feedy s'ajoute à la caisse existante.",
        2: "Feedy remplace la caisse et gère tout le restaurant.", 3: "Les apps qui font la différence une fois le reste en place."}
for p in (1, 2, 3):
    md.append(f"| {p} | {idee[p]} | {', '.join(a['n'] for a in APPS if a['p'] == p)} |")
md += ["", "## Ce qui se vend", "",
       "Les apps ci-dessous dépendent trop les unes des autres pour être vendues une par une. On vend **un socle, compris dans tout abonnement, et neuf apps**. "
       "Une app vendue n'a besoin que du socle : elle se prend seule. Décidé avec Baptist le 16 nov. 2026 ; les prix ne sont pas fixés.", "",
       "| Ce qu'on vend | Pour quoi faire | Ce qu'elle contient |", "| --- | --- | --- |",
       f"| **{SOCLE[0]}** (le socle) | {SOCLE[1]} | {', '.join(SOCLE[2])} |"]
md += [f"| **{o}** | {d} | {', '.join(ms)} |" for o, d, ms in OFFRES]
md += ["", "Trois forfaits possibles : " + " ".join(f"**{n}** : {d}" for n, d in FORFAITS), "",
       "Dans la suite de ce document, « app » désigne chacun des 55 éléments ; dans le logiciel et pour le restaurateur, « app » désigne ce qui se vend."]
md += ["", "## Les apps", ""]
for fi, (fn, fd) in enumerate(FAMILLES):
    md += [f"### {fn}", "", fd, ""]
    for a in [a for a in APPS if a["f"] == fi]:
        md += [f"#### {a['n']}", "", a["d"], ""] + [f"- {x}" for x in a["t"]] + ["",
               f"*Pour* : {', '.join(QUI[q] for q in a['qui'])}. *Sur* : {', '.join(OU[o] for o in a['ou'].split())}. *Phase* : {a['p']}."
               + (f" *A besoin de* : {', '.join(a['dep'])}." if a["dep"] else ""), ""]
md += ["## Les moteurs communs", "", "Ce ne sont pas des apps : on ne les voit pas, mais toutes les apps s'appuient dessus. C'est ce qui évite la ressaisie.", "",
       "| Moteur | Rôle |", "| --- | --- |"] + [f"| {n} | {d} |" for n, d in MOTEURS]
md += ["", "## Qui utilise quoi", "", "| Personne | Apps |", "| --- | --- |"]
for k, v in QUI.items():
    md.append(f"| {v} | {', '.join(a['n'] for a in APPS if k in a['qui'])} |")
md += ["", "## Questions ouvertes", "",
       "- Les noms des apps et leur découpage : à ajuster.", "- Ce qui manque, et ce qui est en trop.",
       "- L'ordre des phases : la phase 1 suppose que Feedy s'ajoute d'abord à une caisse existante.",
       "- Le menu du logiciel : une entrée par app, ou une entrée par famille ?", ""]
open(os.path.join(root, "docs", "STRUCTURE.md"), "w").write("\n".join(md))

# ---------- design/structure.html
syms = []
for f in sorted(glob.glob(os.path.join(root, "design/icons/lucide/*.svg"))):
    n = os.path.basename(f)[:-4]
    inner = re.sub(r"\s+", " ", re.search(r"<svg[^>]*>(.*)</svg>", open(f).read(), re.S).group(1).strip())
    syms.append(f'  <symbol id="i-{n}" viewBox="0 0 24 24">{inner}</symbol>')
sprite = '<svg width="0" height="0" style="position:absolute" aria-hidden="true">\n' + "\n".join(syms) + "\n</svg>"
open(os.path.join(root, "design/icons/lucide-sprite.svg"), "w").write("<!-- Icônes Lucide v0.460.0, licence ISC (voir lucide/LICENSE) -->\n" + sprite + "\n")
e = html.escape
ic = lambda n: f'<svg class="fd-icon" aria-hidden="true"><use href="#i-{n}"/></svg>'
def carte(a, k):
    tags = "".join(f'<span class="fd-tag">{e(OU[o])}</span>' for o in a["ou"].split())
    dep = f'<p class="dep">A besoin de : {e(", ".join(a["dep"]))}</p>' if a["dep"] else ""
    return (f'<article class="app" data-p="{a["p"]}" data-qui="{a["qui"]}"><div class="app-h"><span class="fd-badge" data-pastel="{k % 8 + 1}" aria-hidden="true">{ic(a["i"])}</span>'
            f'<div class="app-t"><h3>{e(a["n"])}</h3><p>{e(a["d"])}</p></div><span class="fd-tag fd-tag--{"inverted" if a["p"] == 1 else "tint" if a["p"] == 2 else "neutral"}">Phase {a["p"]}</span></div>'
            f'<ul>{"".join(f"<li>{e(x)}</li>" for x in a["t"])}</ul><div class="app-f"><span class="who">{e(", ".join(QUI[q] for q in a["qui"]))}</span><span class="tags">{tags}</span></div>{dep}</article>')
sections = ""
for fi, (fn, fd) in enumerate(FAMILLES):
    apps = [a for a in APPS if a["f"] == fi]
    sections += f'<section class="fam"><div class="fd-section-header"><h2>{e(fn)}</h2><span class="fd-caption">{len(apps)} apps</span></div><p class="fam-d">{e(fd)}</p><div class="apps">{"".join(carte(a, fi) for a in apps)}</div></section>'
moteurs = "".join(f'<div class="fd-row"><span class="fd-row-main"><span class="fd-row-title">{e(n)}</span><span class="fd-row-sub" style="white-space:normal">{e(d)}</span></span></div>' for n, d in MOTEURS)
page = f'''<!doctype html>
<html lang="fr" data-theme="light" data-tint="brique" data-density="dense">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Feedy : la structure</title>
<link rel="icon" href="logo/feedy-favicon.svg">
<link rel="stylesheet" href="system/tokens.css">
<link rel="stylesheet" href="system/composants.css">
<style>
/* Habillage de cette page (pas des composants) */
html, body{{ height: 100%; }}
.in{{ max-width: 1180px; margin: 0 auto; }}
.head{{ display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }}
.head img{{ height: 26px; display: block; }}
.line{{ display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }}
.filters{{ display: flex; gap: 18px; flex-wrap: wrap; margin-top: 16px; }}
.filters > div{{ display: flex; flex-direction: column; gap: 6px; }}
.filters .fd-caption{{ color: var(--fd-tint-ink); font-weight: 700; }}
.fam{{ padding-top: 32px; display: flex; flex-direction: column; gap: 8px; }}
.fam-d{{ margin: 0 0 4px; color: var(--fd-ink-soft); max-width: 80ch; }}
.fam.is-empty{{ display: none; }}
.apps{{ display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 12px; }}
.app{{ display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: var(--fd-r-card); background: var(--fd-card); }}
.app[hidden]{{ display: none; }}
.app-h{{ display: flex; align-items: flex-start; gap: 10px; }}
.app-t{{ flex: 1; min-width: 0; }}
.app h3{{ margin: 0; font: 800 15px/1.2 var(--fd-font-title); }}
.app-t p{{ margin: 2px 0 0; color: var(--fd-ink-soft); }}
.app ul{{ margin: 0; padding-left: 18px; }}
.app li{{ margin-bottom: 2px; }}
.app-f{{ display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: auto; padding-top: 6px; }}
.app .who{{ font-size: var(--fd-caption); font-weight: 600; }}
.app .tags{{ display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }}
.app .fd-tag:not(.fd-tag--inverted):not(.fd-tag--tint){{ background: var(--fd-bg); }}
.app .dep{{ margin: 0; font-size: var(--fd-caption); color: var(--fd-ink-soft); }}
.two{{ display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; }}
@media (max-width: 800px){{ .two{{ grid-template-columns: 1fr; }} }}
</style>
</head>
<body>
{sprite}
<div class="fd-screen">
  <header class="fd-screen-top"><div class="in">
    <div class="head"><img src="logo/feedy-logo-encre.svg" alt="feedy" id="hl">
      <div class="fd-pills" role="group" aria-label="Thème"><button class="fd-pill fd-pill--tint" type="button" data-theme-set="light" aria-pressed="true">Clair</button><button class="fd-pill fd-pill--tint" type="button" data-theme-set="dark" aria-pressed="false">Sombre</button></div></div>
    <h1 class="fd-screen-title" style="margin-top:20px">La structure de Feedy</h1>
    <p style="max-width:76ch;margin:8px 0 0">Tout ce que le logiciel propose, rangé en <b>{len(APPS)} apps</b> et <b>{len(FAMILLES)} familles</b>. C'est une proposition : les noms, le découpage et l'ordre sont à ajuster avec toi. <span id="count"></span></p>
    <div class="filters">
      <div><span class="fd-caption">Phase</span><div class="fd-pills" role="group" aria-label="Phase" data-filter="p"><button class="fd-pill fd-pill--tint" type="button" data-v="" aria-pressed="true">Toutes</button><button class="fd-pill fd-pill--tint" type="button" data-v="1" aria-pressed="false">1. Commande à table</button><button class="fd-pill fd-pill--tint" type="button" data-v="2" aria-pressed="false">2. Tout le restaurant</button><button class="fd-pill fd-pill--tint" type="button" data-v="3" aria-pressed="false">3. Aller plus loin</button></div></div>
      <div><span class="fd-caption">Pour qui</span><div class="fd-pills" role="group" aria-label="Pour qui" data-filter="qui"><button class="fd-pill fd-pill--tint" type="button" data-v="" aria-pressed="true">Tout le monde</button>{"".join(f'<button class="fd-pill fd-pill--tint" type="button" data-v="{k}" aria-pressed="false">{e(v)}</button>' for k, v in QUI.items())}</div></div>
    </div>
  </div></header>
  <main class="fd-sheet"><div class="in">
    {sections}
    <section class="fam two" style="padding-bottom:40px">
      <div><div class="fd-section-header"><h2>Les moteurs communs</h2><span class="fd-caption">{len(MOTEURS)} moteurs</span></div><p class="fam-d">On ne les voit pas, mais toutes les apps s'appuient dessus. C'est ce qui évite la ressaisie.</p>{moteurs}</div>
      <div><div class="fd-section-header"><h2>Ce que je te demande</h2></div><div class="fd-card" style="margin-top:8px"><ul style="margin:0;padding-left:18px"><li>Ce qui manque, et ce qui est en trop.</li><li>Les noms et le découpage : une app à couper en deux, deux apps à fusionner ?</li><li>L'ordre des phases.</li><li>Le menu du logiciel : une entrée par app, ou une entrée par famille ?</li></ul></div></div>
    </section>
  </div></main>
</div>
<script>
const root = document.documentElement, F = {{p: '', qui: ''}};
function apply(){{
  let n = 0;
  document.querySelectorAll('.app').forEach(a => {{ const ok = (!F.p || a.dataset.p === F.p) && (!F.qui || a.dataset.qui.includes(F.qui)); a.hidden = !ok; if (ok) n++; }});
  document.querySelectorAll('.fam').forEach(f => {{ if (f.querySelector('.apps')) f.classList.toggle('is-empty', !f.querySelector('.app:not([hidden])')); }});
  document.getElementById('count').textContent = (F.p || F.qui) ? n + ' apps affichées.' : '';
}}
document.querySelectorAll('[data-filter]').forEach(g => g.addEventListener('click', ev => {{ const b = ev.target.closest('button'); if (!b) return; F[g.dataset.filter] = b.dataset.v; g.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); apply(); }}));
document.querySelectorAll('[data-theme-set]').forEach(b => b.addEventListener('click', () => {{ root.dataset.theme = b.dataset.themeSet; document.querySelectorAll('[data-theme-set]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); document.getElementById('hl').src = 'logo/feedy-logo-' + (b.dataset.themeSet === 'dark' ? 'blanc' : 'encre') + '.svg'; }}));
</script>
</body>
</html>
'''
open(os.path.join(root, "design", "structure.html"), "w").write(page)
print(len(APPS), "apps,", len(FAMILLES), "familles ; phases :", {p: sum(a["p"] == p for a in APPS) for p in (1, 2, 3)})
