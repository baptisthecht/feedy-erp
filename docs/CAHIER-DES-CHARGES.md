# Cahier des charges de Feedy

> Version 1 du 14 novembre 2026. Rédigé d'après la structure validée (`docs/STRUCTURE.md`), les décisions (`docs/DECISIONS.md`) et les 20 écrans de la phase 1 (`docs/ECRANS.md`).
> Fichier généré par `docs/outils/cahier.py` : c'est là qu'on le modifie. Les apps et leurs fonctions de base viennent de `docs/outils/structure.py`.

**55 apps**, **9 familles**, **8 moteurs**, 3 phases. 501 fonctions, 183 règles de gestion, 67 critères de réception.

## Sommaire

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

**Phase 1, la commande à table.** Le client commande et paie à table, la cuisine reçoit le bon. Feedy s'ajoute à la caisse existante. 14 apps : Service (`A01`), Plan de salle (`A02`), Prise de commande (`A03`), Addition (`A04`), Carte QR (`A08`), Commande à table (`A09`), Paiement à table (`A10`), Écran cuisine (`A19`), Carte (`A24`), Établissements (`A49`), Utilisateurs et droits (`A50`), Matériel (`A51`), Packs pays (`A53`), Import (`A55`).

**Phase 2, tout le restaurant.** Feedy remplace la caisse et gère le restaurant entier. 24 apps : Caisse (`A05`), Plateformes de livraison (`A06`), Réservations (`A11`), Commande en ligne (`A12`), Avis (`A14`), File d'attente (`A16`), Écran commande prête (`A17`), Fiches techniques (`A20`), Écran du passe (`A23`), Stocks (`A25`), Achats (`A26`), Planning (`A27`), Pointage (`A28`), Équipe (`A29`), Tâches et consignes (`A31`), Annonces (`A32`), Clients (`A33`), Chiffres (`A36`), Comptabilité (`A37`), Factures (`A38`), Brief du jour (`A40`), Analyse de la carte (`A42`), Contrôle (`A43`), Abonnement (`A54`).

**Phase 3, aller plus loin.** Les apps qui font la différence une fois le reste en place. 17 apps : Livraison (`A07`), Site du restaurant (`A13`), Fidélité et cartes cadeaux (`A15`), Soirées à thème (`A18`), Mise en place (`A21`), Hygiène (`A22`), Paie (`A30`), Campagnes (`A34`), Événements (`A35`), Dépenses (`A39`), Prévisions (`A41`), Groupe (`A44`), Anti-gaspillage (`A45`), Borne de commande (`A46`), Marques virtuelles (`A47`), Hôtels (`A48`), Connexions (`A52`).

Les 20 écrans de la phase 1 sont dessinés et validés (annexe B). Une app n'est activable que si les apps dont elle a besoin le sont.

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

#### M1. Catalogue

Les plats, leurs options et leurs prix. Utilisé par la carte, la commande, la caisse, le site.

- `M1-1` Articles (plats, boissons), catégories, cartes et leurs horaires.
- `M1-2` Groupes d'options : obligatoires ou facultatifs, nombre de choix minimum et maximum, supplément de prix.
- `M1-3` Menus et formules composés d'articles.
- `M1-4` Un prix par canal : sur place, à emporter, livraison, plateforme.
- `M1-5` Ingrédients liés à chaque plat, indispensables ou facultatifs. Chaque ingrédient porte ses allergènes.
- `M1-6` Allergènes d'un plat calculés d'après ses ingrédients.
- `M1-7` Photos, descriptions, traductions.
- `M1-8` États : en vente, masqué, épuisé aujourd'hui, indisponible faute d'ingrédient.
- `M1-9` Historique des prix et des changements.

#### M2. Commande

Une seule sorte de commande, qu'elle vienne du serveur, du client à table, du site ou du comptoir.

- `M2-1` Un seul modèle de commande. Le canal est un paramètre : serveur, client à table, comptoir, à emporter, livraison, plateforme, borne, chambre.
- `M2-2` Des lignes avec options, note, couvert et service (entrées, plats, desserts).
- `M2-3` États d'une ligne : à envoyer, envoyée, en préparation, prête, servie, annulée.
- `M2-4` Envoi en cuisine par vagues, répartition par poste.
- `M2-5` Chaque action a un auteur et une heure.
- `M2-6` Une commande saisie hors connexion n'est enregistrée qu'une fois.
- `M2-7` Chaque changement publie un événement que les autres apps écoutent.

#### M3. Addition et paiement

Le partage, les remises, les pourboires, les moyens de paiement.

- `M3-1` L'addition d'une table réunit ses commandes.
- `M3-2` Partage : parts égales, par personne, par plat, montant libre.
- `M3-3` Remises et offerts, avec raison et droit.
- `M3-4` Pourboire, à part des ventes.
- `M3-5` Acomptes, cartes cadeaux, titres-restaurant, paiement mixte et en plusieurs fois.
- `M3-6` Remboursement.
- `M3-7` Le total payé ne dépasse jamais le total dû.
- `M3-8` Paiement en ligne par Stripe : Feedy ne garde aucun numéro de carte. Le moteur est écrit pour qu'on puisse ajouter d'autres prestataires (contrats bancaires des restaurants, version 2).
- `M3-9` Reçu et facture.

#### M4. Stock

Chaque plat est lié à ses ingrédients. Chaque vente les retire du stock ; un ingrédient en rupture rend indisponibles tous les plats qui en contiennent.

- `M4-1` Ingrédients, unités, lieux de stockage.
- `M4-2` Recette : quantité de chaque ingrédient par plat et par option.
- `M4-3` Chaque vente retire les ingrédients ; une annulation les remet.
- `M4-4` Un ingrédient en rupture désactive tous les plats qui en contiennent, sur tous les canaux, prévient l'équipe, et les remet au retour.
- `M4-5` Un plat désactivé peut être réactivé avec un message et un ingrédient de remplacement.
- `M4-6` La rupture se déclare à la main (dès la phase 1) ou vient du stock à zéro (phase 2).
- `M4-7` Mouvements : réception, vente, perte, inventaire, transfert, chacun daté et signé.
- `M4-8` Valeur du stock.

#### M5. Fiscal

La TVA, la numérotation et l'archivage, réglés par le pack du pays.

- `M5-1` TVA selon le produit et le lieu de consommation.
- `M5-2` Numérotation continue des tickets et des factures.
- `M5-3` Données d'encaissement inaltérables, archivées pendant la durée légale.
- `M5-4` Clôtures de journée et de période.
- `M5-5` Mentions obligatoires.
- `M5-6` Tout est réglé par les données du pack pays ; les modules de conformité (boîte noire belge, certification française, facture électronique) se branchent sur des points prévus.

#### M6. Créneaux

Les plages horaires : réservations, retraits, horaires du personnel.

- `M6-1` Plages horaires, capacité, durée.
- `M6-2` Exceptions : fermetures, jours fériés, soirées.
- `M6-3` Fuseaux horaires.
- `M6-4` Un seul moteur pour les réservations, les retraits, les livraisons, la disponibilité de la carte et les horaires du personnel.

#### M7. Clients

Une fiche unique par personne, quel que soit le canal.

- `M7-1` Une fiche par personne, retrouvée par l'e-mail ou le téléphone.
- `M7-2` Fusion des doublons.
- `M7-3` Consentements par canal, datés.
- `M7-4` Historique sur tous les canaux.
- `M7-5` Allergies et préférences.
- `M7-6` Export et effacement à la demande, durée de conservation limitée.

#### M8. Notifications

E-mails, SMS et alertes dans le logiciel.

- `M8-1` Canaux : e-mail, SMS, alerte dans le logiciel, notification sur le téléphone.
- `M8-2` Modèles par langue, aux couleurs du restaurant ; l'expéditeur affiché est le restaurant.
- `M8-3` Préférences de chaque personne.
- `M8-4` Journal des envois et de leur résultat.
- `M8-5` Coût des SMS suivi.

## 8. Les apps, une par une

### Salle et service

Ce que l'équipe de salle utilise pendant le service.

#### A01. Service

La vue d'ensemble du service en cours.

*Pour* : Gérant, Salle. *Sur* : PC, Tablette, Téléphone. *Phase* : 1.

**Fonctions**

- `A01-F1` Tables à traiter, en cours et libres
- `A01-F2` Chiffres du service : couverts, encaissé, attente des plats
- `A01-F3` Alertes : retards, ruptures, additions demandées
- `A01-F4` Réservations et commandes en ligne à venir
- `A01-F5` Voir « mes tables » ou toutes les tables, selon les droits du serveur
- `A01-F6` Appels des clients et retours « Tout se passe bien ? » affichés comme des alertes à traiter
- `A01-F7` Ouvrir une table d'un geste pour passer à la prise de commande ou à l'addition
- `A01-F8` Sur PC, trois colonnes (à traiter, en cours, libres) ; sur téléphone, une liste triée par urgence

**Règles de gestion**

- `A01-R1` Une table est « à traiter » dès qu'une action attend quelqu'un : plats prêts à servir, addition demandée, appel d'un client, commande d'un client à valider.
- `A01-R2` Une alerte disparaît seule quand sa cause disparaît. Aucune n'est à fermer à la main.
- `A01-R3` Les chiffres et les états se mettent à jour sans recharger l'écran.
- `A01-R4` L'encaissé du jour n'est montré qu'aux rôles qui en ont le droit.

**Réglages du restaurant**

- Montrer ou non l'encaissé du jour aux serveurs
- Délai au-delà duquel un plat est « en retard »

**Terminé quand**

- `A01-C1` Une commande envoyée par un client apparaît sur l'écran de service en moins d'une demi-seconde.
- `A01-C2` Un serveur sans le droit « voir l'encaissé » ne voit ce chiffre sur aucun appareil.

#### A02. Plan de salle

Le dessin de la salle et l'état de chaque table.

*Pour* : Gérant, Salle. *Sur* : PC, Tablette. *Phase* : 1. *Sert à* : Réservations (`A11`), File d'attente (`A16`).

**Fonctions**

- `A02-F1` Zones (salle, terrasse, étage) et tables à placer soi-même
- `A02-F2` État de chaque table en couleur et en mots
- `A02-F3` Regrouper ou séparer des tables
- `A02-F4` Attribuer une table à un serveur
- `A02-F5` Mode « modifier le plan » séparé du mode « service », pour ne rien déplacer par erreur
- `A02-F6` Formes de tables (ronde, carrée, rectangulaire, comptoir) et nombre de places
- `A02-F7` Voir sur chaque table : couverts, temps écoulé, montant, serveur
- `A02-F8` Changer un groupe de table en cours de repas, sans perdre la commande
- `A02-F9` Plusieurs plans selon le moment (hiver sans terrasse, soirée privée)

**Règles de gestion**

- `A02-R1` Les états d'une table : libre, réservée, occupée, plats en attente, addition demandée, à débarrasser. Chaque état a un mot et une couleur, jamais la couleur seule.
- `A02-R2` Regrouper des tables réunit leurs commandes sur une seule addition ; les séparer demande de dire où va chaque ligne.
- `A02-R3` Une table supprimée du plan part à la Corbeille si elle a un historique ; ses anciennes commandes restent lisibles.
- `A02-R4` Chaque table a un code QR qui lui est propre et qui survit à un déplacement sur le plan.

**Réglages du restaurant**

- Zones, tables, capacité de chaque table, serveur par zone

**Terminé quand**

- `A02-C1` Le gérant dessine une salle de 15 tables en moins de 10 minutes.
- `A02-C2` Déplacer un groupe de la table 4 à la table 9 garde la commande, les envois en cuisine et les paiements déjà faits.

#### A03. Prise de commande

Le serveur prend la commande à la table.

*Pour* : Salle. *Sur* : Tablette, Téléphone. *Phase* : 1. *A besoin de* : Carte (`A24`). *Sert à* : Addition (`A04`), Écran cuisine (`A19`).

**Fonctions**

- `A03-F1` Choisir les plats, les options et les cuissons
- `A03-F2` Notes et allergies pour la cuisine
- `A03-F3` Envoyer en cuisine par service (entrées, plats, desserts)
- `A03-F4` Modifier ou annuler une ligne
- `A03-F5` Fonctionne sans connexion, puis se resynchronise
- `A03-F6` Recherche d'un plat par son nom
- `A03-F7` Indiquer pour quel couvert est chaque plat, pour servir sans demander et pour partager l'addition
- `A03-F8` Les plats concernés par une allergie déclarée à la table sont signalés avant l'ajout
- `A03-F9` Voir ce qui est déjà envoyé, ce qui reste à envoyer, et l'état de chaque plat
- `A03-F10` « Faire suivre » : demander à la cuisine de lancer le service suivant
- `A03-F11` Reprendre une commande passée par les clients depuis leur téléphone, la compléter ou la corriger
- `A03-F12` Plats épuisés grisés, avec le nombre restant quand la cuisine l'a indiqué

**Règles de gestion**

- `A03-R1` Une ligne non envoyée se modifie librement. Une ligne envoyée ne s'annule qu'avec une raison, et selon les droits du rôle.
- `A03-R2` Un choix obligatoire (cuisson, accompagnement) doit être fait avant l'ajout.
- `A03-R3` Sans connexion, la commande est gardée sur l'appareil et envoyée dès le retour du réseau, une seule fois. L'écran dit clairement ce qui n'est pas encore parti.
- `A03-R4` Deux serveurs peuvent travailler sur la même table sans s'écraser.
- `A03-R5` Un plat lié à un ingrédient en rupture ne peut pas être ajouté.

**Réglages du restaurant**

- Services (entrées, plats, desserts) et envoi d'un bloc ou service par service
- Notes de cuisine toutes faites (sans sel, sauce à part)

**Terminé quand**

- `A03-C1` Prendre une commande de 4 couverts (entrées, plats, boissons) demande moins de 60 secondes à un serveur formé.
- `A03-C2` Une commande saisie sans réseau arrive en cuisine au retour du réseau, sans doublon.

#### A04. Addition

Préparer l'addition et la partager.

*Pour* : Salle. *Sur* : Tablette, Téléphone, PC. *Phase* : 1. *A besoin de* : Prise de commande (`A03`). *Sert à* : Caisse (`A05`), Livraison (`A07`), Paiement à table (`A10`), Fidélité et cartes cadeaux (`A15`), Hôtels (`A48`).

**Fonctions**

- `A04-F1` Diviser en parts égales, par personne ou par plat
- `A04-F2` Remises, offerts, pourboires
- `A04-F3` Acomptes et titres-restaurant
- `A04-F4` Ticket imprimé ou envoyé par e-mail
- `A04-F5` Voir ce qui a déjà été payé par téléphone, et ce qui reste
- `A04-F6` Payer en plusieurs fois, avec des moyens différents
- `A04-F7` Remise en pourcentage ou en montant, sur une ligne ou sur toute l'addition, avec une raison
- `A04-F8` Offrir un plat (il reste sur le ticket à zéro, avec la raison)
- `A04-F9` Rouvrir une addition réglée par erreur, selon les droits
- `A04-F10` Libérer la table quand tout est réglé

**Règles de gestion**

- `A04-R1` Le total payé ne peut jamais dépasser le total dû, pourboire à part.
- `A04-R2` En parts égales, l'écart d'arrondi va sur la dernière part.
- `A04-R3` Une remise ou un offert demande le droit correspondant, et laisse une trace (qui, quand, pourquoi).
- `A04-R4` En phase 1, Feedy s'ajoute à la caisse existante : le serveur « marque payé à la caisse », et l'encaissement fiscal reste dans la caisse. À partir de la phase 2, l'app Caisse encaisse elle-même.
- `A04-R5` Un acompte versé à la réservation vient en déduction, et se voit sur l'addition.

**Réglages du restaurant**

- Raisons de remise proposées
- Qui peut accorder une remise, offrir, rouvrir une addition
- Pourboire : proposé ou non, pourcentages, choix fait d'avance

**Terminé quand**

- `A04-C1` Une addition de 88,50 € partagée en trois donne trois parts dont la somme fait exactement 88,50 €.
- `A04-C2` Un paiement fait par un client sur son téléphone apparaît sur l'addition du serveur en moins d'une demi-seconde.

#### A05. Caisse

Encaisser et rester en règle avec le fisc.

*Pour* : Gérant, Salle. *Sur* : Tablette, PC. *Phase* : 2. *A besoin de* : Addition (`A04`), Packs pays (`A53`). *Sert à* : Comptabilité (`A37`).

**Fonctions**

- `A05-F1` Carte bancaire, espèces, titres-restaurant, paiement mixte
- `A05-F2` Vente au comptoir, sans table
- `A05-F3` Fond de caisse, clôture de journée, ticket Z
- `A05-F4` Conformité fiscale du pays (NF525 en France, boîte noire en Belgique)
- `A05-F5` Tiroir-caisse, imprimante et terminal de paiement
- `A05-F6` Ouvrir et fermer une session de caisse par personne ou par poste
- `A05-F7` Remboursement et annulation d'un ticket, avec un ticket d'annulation
- `A05-F8` Rendu de monnaie calculé, comptage du tiroir à la clôture, écart signalé
- `A05-F9` Duplicata d'un ticket, marqué comme tel
- `A05-F10` Rapports X (en cours de journée) et Z (clôture)
- `A05-F11` Fonctionne sans connexion, puis se resynchronise
- `A05-F12` Reprise de l'activité si la tablette tombe en panne : une autre tablette retrouve les tables ouvertes

**Règles de gestion**

- `A05-R1` Chaque encaissement produit un ticket numéroté sans trou, inaltérable, archivé selon la durée légale du pays.
- `A05-R2` Rien de ce qui est encaissé ne se supprime : on annule par une écriture inverse.
- `A05-R3` Les exigences fiscales viennent du pack du pays. La caisse ne s'active dans un pays que si son module de conformité est en place et certifié.
- `A05-R4` La TVA de chaque ligne dépend du produit et du lieu de consommation (sur place, à emporter).
- `A05-R5` Les titres-restaurant ne rendent pas la monnaie et ne paient que ce que la loi du pays autorise.

**Réglages du restaurant**

- Moyens de paiement acceptés, fond de caisse, heure de clôture
- Textes du ticket (en-tête, pied)

**Terminé quand**

- `A05-C1` Un contrôle fiscal peut obtenir l'export exigé par le pays sans intervention de Feedy.
- `A05-C2` Une coupure d'internet de 30 minutes en plein service n'empêche ni d'encaisser ni d'imprimer.

**À trancher**

- La certification de la caisse (NF525, boîte noire belge) est le chantier le plus long et le plus cher du projet : à planifier très tôt, avec un organisme certificateur.

#### A06. Plateformes de livraison

Les commandes Uber Eats, Deliveroo et autres arrivent dans Feedy.

*Pour* : Gérant, Salle. *Sur* : Tablette, PC. *Phase* : 2. *A besoin de* : Carte (`A24`), Écran cuisine (`A19`). *Sert à* : Marques virtuelles (`A47`).

**Fonctions**

- `A06-F1` Une seule tablette au lieu d'une par plateforme
- `A06-F2` La carte et les ruptures envoyées à toutes les plateformes
- `A06-F3` Les commandes partent en cuisine comme les autres
- `A06-F4` Chiffres par plateforme, commissions comprises
- `A06-F5` Accepter ou refuser une commande, avec un délai de préparation
- `A06-F6` Mettre une plateforme en pause quand la cuisine est débordée
- `A06-F7` Prix et carte propres à chaque plateforme
- `A06-F8` Rapprochement des versements des plateformes avec les commandes

**Règles de gestion**

- `A06-R1` Une commande de plateforme devient une commande Feedy comme une autre : même écran de cuisine, mêmes chiffres, même stock.
- `A06-R2` Un plat épuisé ou un ingrédient en rupture retire le plat de toutes les plateformes, et l'y remet au retour.
- `A06-R3` Si une plateforme ne répond plus, Feedy le dit et continue de fonctionner pour le reste.

**Réglages du restaurant**

- Plateformes reliées, délai de préparation par défaut, acceptation automatique ou non

**Terminé quand**

- `A06-C1` Un plat marqué épuisé disparaît des plateformes reliées en moins d'une minute.

**À trancher**

- Chaque plateforme impose un contrat et une validation technique : à lancer dès le début de la phase 2.

#### A07. Livraison

Pour les restaurants qui livrent eux-mêmes.

*Pour* : Gérant, Salle. *Sur* : Téléphone, PC. *Phase* : 3. *A besoin de* : Commande en ligne (`A12`), Équipe (`A29`), Addition (`A04`).

**Fonctions**

- `A07-F1` Attribuer les commandes aux livreurs
- `A07-F2` Tournées et suivi sur une carte
- `A07-F3` Le client voit où en est sa commande
- `A07-F4` Preuve de remise
- `A07-F5` Appli du livreur sur téléphone : ses courses, l'itinéraire, l'appel au client
- `A07-F6` Regrouper plusieurs commandes dans une tournée
- `A07-F7` Heure d'arrivée estimée, envoyée au client
- `A07-F8` Encaissement à la livraison quand la commande n'est pas payée en ligne

**Règles de gestion**

- `A07-R1` Une commande n'est attribuée qu'à un livreur présent au planning.
- `A07-R2` La preuve de remise est une photo, une signature ou un code donné au client.

**Réglages du restaurant**

- Zones, frais, nombre de commandes par tournée

**Terminé quand**

- `A07-C1` Le client reçoit un lien de suivi dès que le livreur part.

### Côté clients

Ce que voient les clients du restaurant, sur leur téléphone ou sur le web. La marque affichée est celle du restaurant.

#### A08. Carte QR

La carte du restaurant sur le téléphone du client, en scannant un code.

*Pour* : Client du restaurant. *Sur* : Téléphone. *Phase* : 1. *A besoin de* : Carte (`A24`). *Sert à* : Commande à table (`A09`).

**Fonctions**

- `A08-F1` Un code par table
- `A08-F2` Photos, descriptions, allergènes calculés d'après les ingrédients
- `A08-F3` Plusieurs langues
- `A08-F4` Plats épuisés ou désactivés : masqués ou grisés tout seuls, au choix du restaurateur
- `A08-F5` Filtres par allergie et par régime (végétarien, sans gluten, halal)
- `A08-F6` Aux couleurs du restaurant
- `A08-F7` S'ouvre dans le navigateur, sans appli à installer ni compte à créer
- `A08-F8` Recherche d'un plat
- `A08-F9` Fiche d'un plat : grande photo, description, allergènes, options
- `A08-F10` Plat du jour et suggestions mis en avant
- `A08-F11` Carte consultable seule, pour les restaurants qui ne veulent pas de commande à table
- `A08-F12` Codes QR à imprimer, fournis prêts à poser

**Règles de gestion**

- `A08-R1` Le code d'une table ouvre la carte de ce restaurant, pour cette table.
- `A08-R2` La langue suit celle du téléphone ; le client peut en changer.
- `A08-R3` Les 14 allergènes réglementaires sont affichés pour chaque plat, calculés d'après ses ingrédients ; un plat sans ingrédients renseignés le dit.
- `A08-R4` Le message écrit par le restaurant lors d'un remplacement d'ingrédient s'affiche sur le plat.
- `A08-R5` Un plat épuisé, hors horaire ou lié à un ingrédient en rupture n'est pas commandable. Selon le réglage du restaurant, il est masqué ou affiché en gris avec le mot « Indisponible ».
- `A08-R6` La page porte la marque du restaurant. Feedy n'apparaît que par « Propulsé par feedy ».

**Réglages du restaurant**

- Teinte et logo du restaurant, langues proposées, afficher ou non les prix, les photos
- Plats indisponibles (épuisés, ou désactivés par une rupture) : masqués ou affichés en gris, au choix du restaurant

**Terminé quand**

- `A08-C1` La carte s'affiche en moins de 2 secondes sur un téléphone en 4G.
- `A08-C2` Un changement de prix fait par le gérant est visible des clients sans réimprimer les codes.

#### A09. Commande à table

Le client commande depuis son téléphone, sans attendre le serveur.

*Pour* : Client du restaurant. *Sur* : Téléphone. *Phase* : 1. *A besoin de* : Carte QR (`A08`), Écran cuisine (`A19`). *Sert à* : Hôtels (`A48`).

**Fonctions**

- `A09-F1` Panier commun à toute la table
- `A09-F2` Options, cuissons, remarques
- `A09-F3` Recommander un verre ou un dessert en cours de repas
- `A09-F4` Appeler le serveur
- `A09-F5` « Tout se passe bien ? » : un retour discret pendant le repas, pour rattraper un problème avant l'avis en ligne
- `A09-F6` Suivi de la commande après l'envoi ; le restaurant choisit s'il affiche le temps estimé et le suivi plat par plat
- `A09-F7` Chaque convive ajoute ses plats depuis son téléphone ; tous voient le même panier
- `A09-F8` Confirmation avant l'envoi en cuisine
- `A09-F9` Un plat devenu indisponible entre-temps est signalé avant l'envoi
- `A09-F10` Prénom facultatif de chaque convive, pour le partage de l'addition

**Règles de gestion**

- `A09-R1` Tous les téléphones d'une table voient le même panier, à jour sans recharger.
- `A09-R2` Une commande envoyée ne se modifie plus côté client : il faut appeler le serveur.
- `A09-R3` La session d'une table se ferme quand la table est libérée : le code ne permet pas de commander sur l'addition des clients suivants.
- `A09-R4` Un client ne peut commander que s'il est sur place : contrôle par le code de la table et par l'état de la table.

**Réglages du restaurant**

- Les commandes des clients partent directement en cuisine, ou passent par la validation d'un serveur
- Afficher ou non le temps estimé de préparation
- Afficher ou non le suivi plat par plat
- Activer ou non « appeler le serveur » et « Tout se passe bien ? »

**Terminé quand**

- `A09-C1` Deux convives qui ajoutent un plat au même moment retrouvent tous les deux leur plat dans le panier.
- `A09-C2` Après la libération de la table, l'ancien lien n'affiche plus l'ancienne commande.

#### A10. Paiement à table

Le client paie depuis son téléphone et partage l'addition.

*Pour* : Client du restaurant. *Sur* : Téléphone. *Phase* : 1. *A besoin de* : Addition (`A04`).

**Fonctions**

- `A10-F1` Payer sa part, un montant ou toute l'addition
- `A10-F2` Pourboire : le restaurateur règle les pourcentages proposés et celui qui est choisi d'avance
- `A10-F3` Reçu par e-mail
- `A10-F4` Note de frais : une facture avec TVA envoyée d'un geste au client professionnel
- `A10-F5` Apple Pay, Google Pay, carte bancaire
- `A10-F6` Quatre façons de payer : toute l'addition, mes plats, une part égale, un montant libre
- `A10-F7` Chacun voit en direct ce que les autres ont déjà payé
- `A10-F8` Reçu à l'écran, et par e-mail si le client le demande
- `A10-F9` Demander l'addition papier ou un serveur à la place

**Règles de gestion**

- `A10-R1` Le paiement passe par Stripe. Feedy ne voit ni ne garde aucun numéro de carte.
- `A10-R2` Le restaurant ouvre son compte de paiement depuis Feedy ; l'argent arrive sur son compte en banque, pas chez Feedy.
- `A10-R3` Deux personnes ne peuvent pas payer deux fois la même part : ce qui est en cours de paiement est réservé quelques minutes.
- `A10-R4` Le pourboire va à l'équipe, à part du chiffre d'affaires, et apparaît séparément sur le reçu.
- `A10-R5` Un paiement refusé ne change rien à l'addition, et dit quoi faire.
- `A10-R6` Quand tout est payé, la salle est prévenue et la table peut être libérée.

**Réglages du restaurant**

- Pourcentages de pourboire proposés et choix fait d'avance (aucun, ou l'un d'eux)
- Moyens de paiement acceptés
- Partage d'office des articles « pour la table » (bouteille, eau)

**Terminé quand**

- `A10-C1` Trois convives paient chacun leur part depuis leur téléphone, et l'addition tombe à zéro sans intervention du serveur.
- `A10-C2` Une facture avec TVA arrive par e-mail en moins d'une minute après la demande.

#### A11. Réservations

Réserver une table en ligne, et gérer le carnet côté restaurant.

*Pour* : Client du restaurant, Gérant, Salle. *Sur* : Site public, Téléphone, PC, Tablette. *Phase* : 2. *A besoin de* : Plan de salle (`A02`). *Sert à* : Événements (`A35`).

**Fonctions**

- `A11-F1` Page de réservation et bouton à poser sur un site
- `A11-F2` Créneaux, capacité, durée d'un repas
- `A11-F3` Confirmation et rappel par e-mail ou SMS
- `A11-F4` Acompte ou empreinte de carte contre les absences
- `A11-F5` Liste d'attente
- `A11-F6` Précommande : choisir son menu à l'avance, pratique pour les groupes
- `A11-F7` Carnet du jour et attribution des tables
- `A11-F8` Réservation prise par téléphone et saisie par l'équipe, dans le même carnet
- `A11-F9` Modifier ou annuler par un lien, sans compte
- `A11-F10` Demandes particulières : chaise haute, allergie, anniversaire, terrasse
- `A11-F11` Marquer « arrivé », « absent », « annulé »
- `A11-F12` Réserver depuis la fiche Google du restaurant
- `A11-F13` Proposer un autre créneau quand celui demandé est plein

**Règles de gestion**

- `A11-R1` Un créneau n'est proposé que s'il reste une table de la bonne taille pendant toute la durée du repas.
- `A11-R2` Une réservation crée ou retrouve la fiche du client, sans doublon.
- `A11-R3` L'acompte ou l'empreinte de carte suit une politique d'annulation affichée avant de réserver.
- `A11-R4` Un client absent plusieurs fois est signalé à l'équipe.
- `A11-R5` La précommande d'un groupe devient une commande le jour venu, sans ressaisie.

**Réglages du restaurant**

- Créneaux, durée d'un repas selon le nombre de couverts, délai minimum, taille maximale d'un groupe en ligne
- Acompte : à partir de combien de couverts, quel montant, quels jours
- Rappels : par e-mail ou SMS, combien de temps avant

**Terminé quand**

- `A11-C1` Un client réserve en moins d'une minute, sans créer de compte.
- `A11-C2` Deux clients ne peuvent pas obtenir la même table au même moment.

#### A12. Commande en ligne

Commander à emporter ou en livraison.

*Pour* : Client du restaurant, Gérant, Salle. *Sur* : Site public, Téléphone, PC, Tablette. *Phase* : 2. *A besoin de* : Carte (`A24`), Écran cuisine (`A19`). *Sert à* : Livraison (`A07`), Marques virtuelles (`A47`).

**Fonctions**

- `A12-F1` Retrait sur place ou livraison
- `A12-F2` Créneaux et délais de préparation
- `A12-F3` Zones et frais de livraison
- `A12-F4` Paiement en ligne
- `A12-F5` Suivi de la commande pour le client
- `A12-F6` Accepter, refuser ou mettre en pause côté restaurant
- `A12-F7` Page de commande aux couleurs du restaurant, et bouton à poser sur un site
- `A12-F8` Commander pour plus tard
- `A12-F9` Nombre de commandes limité par créneau, pour ne pas noyer la cuisine
- `A12-F10` Minimum de commande, code promo
- `A12-F11` Prévenir le client à chaque étape (acceptée, en préparation, prête, partie)

**Règles de gestion**

- `A12-R1` Une commande en ligne est une commande Feedy comme une autre : même cuisine, mêmes chiffres, même stock.
- `A12-R2` Les prix sont ceux du canal (à emporter, livraison) et la TVA celle du lieu de consommation.
- `A12-R3` Une commande refusée est remboursée sans action du client.
- `A12-R4` La carte en ligne suit les horaires, les plats épuisés et les ruptures d'ingrédients.

**Réglages du restaurant**

- Retrait, livraison, ou les deux ; horaires ; délai de préparation ; zones et frais

**Terminé quand**

- `A12-C1` Une commande payée en ligne apparaît en cuisine sans aucune saisie de l'équipe.

#### A13. Site du restaurant

Un site vitrine prêt à l'emploi.

*Pour* : Client du restaurant, Gérant. *Sur* : Site public. *Phase* : 3. *A besoin de* : Carte (`A24`).

**Fonctions**

- `A13-F1` Présentation, horaires, plan d'accès
- `A13-F2` La carte, toujours à jour
- `A13-F3` Boutons Réserver et Commander
- `A13-F4` Nom de domaine du restaurant
- `A13-F5` Modèles de pages aux couleurs du restaurant, à remplir sans technique
- `A13-F6` Photos, histoire du lieu, équipe
- `A13-F7` Bien référencé : titres, descriptions, données lues par Google (horaires, carte, adresse)
- `A13-F8` Plusieurs langues
- `A13-F9` Annonces : fermeture, soirée à thème, nouveau menu

**Règles de gestion**

- `A13-R1` Les horaires, la carte et les fermetures viennent de Feedy : on ne les saisit pas deux fois.
- `A13-R2` Le site est rapide et lisible sur téléphone d'abord.
- `A13-R3` Bandeau de cookies seulement s'il y a des cookies qui le demandent.

**Réglages du restaurant**

- Nom de domaine, pages affichées, teinte, logo

**Terminé quand**

- `A13-C1` Un changement d'horaire dans Feedy se voit sur le site dans la minute.

#### A14. Avis

Demander un avis après la visite et y répondre.

*Pour* : Client du restaurant, Gérant. *Sur* : Téléphone, PC. *Phase* : 2. *A besoin de* : Clients (`A33`).

**Fonctions**

- `A14-F1` E-mail ou SMS le lendemain
- `A14-F2` Note et commentaire privés
- `A14-F3` Invitation à publier sur Google quand l'avis est bon
- `A14-F4` Répondre aux avis depuis Feedy
- `A14-F5` Tableau des avis : note moyenne, évolution, sujets qui reviennent
- `A14-F6` Relier un avis à la visite : table, serveur, plats commandés
- `A14-F7` Alerte au gérant quand un avis est mauvais
- `A14-F8` Modèles de réponse à adapter

**Règles de gestion**

- `A14-R1` La demande d'avis ne part qu'aux clients qui ont donné leur accord.
- `A14-R2` Tous les clients, satisfaits ou non, se voient proposer de publier leur avis : on ne filtre pas les avis publics.
- `A14-R3` Une seule demande par visite ; aucune si le client a déjà répondu pendant le repas.

**Réglages du restaurant**

- Délai avant l'envoi, canal (e-mail, SMS), texte du message

**Terminé quand**

- `A14-C1` Un avis laissé par un client est relié à sa visite sans action de l'équipe.

**À trancher**

- L'invitation à publier sur Google « quand l'avis est bon » (prévue dans la structure) est interdite par les règles de Google et risquée en droit de la consommation. Proposition : inviter tout le monde. À trancher.

#### A15. Fidélité et cartes cadeaux

Récompenser les habitués et vendre des bons.

*Pour* : Client du restaurant, Gérant. *Sur* : Téléphone, PC. *Phase* : 3. *A besoin de* : Clients (`A33`), Addition (`A04`).

**Fonctions**

- `A15-F1` Points ou tampons
- `A15-F2` Récompenses
- `A15-F3` Cartes cadeaux à offrir
- `A15-F4` Solde utilisable en caisse et en ligne
- `A15-F5` Carte de fidélité sans appli : retrouvée par le numéro de téléphone ou l'e-mail
- `A15-F6` Gagner des points sur place, à emporter et en ligne
- `A15-F7` Carte cadeau achetée en ligne, envoyée par e-mail, à imprimer ou à offrir
- `A15-F8` Solde et historique visibles par le client

**Règles de gestion**

- `A15-R1` Une carte cadeau est un paiement d'avance : elle a une date limite, un solde, et se suit en comptabilité à part des ventes.
- `A15-R2` Les points ne se gagnent que sur ce qui est payé, pas sur les offerts ni les remises.
- `A15-R3` Une récompense utilisée laisse une trace sur l'addition.

**Réglages du restaurant**

- Règle de gain (points par euro, ou tampons par visite), récompenses, durée de validité

**Terminé quand**

- `A15-C1` Un client utilise sa carte cadeau en partie, et le solde restant est juste.

#### A16. File d'attente

Accueillir sans réservation, sans faire attendre debout.

*Pour* : Client du restaurant, Salle. *Sur* : Téléphone, Tablette. *Phase* : 2. *A besoin de* : Plan de salle (`A02`).

**Fonctions**

- `A16-F1` Le client s'inscrit en arrivant, ou en scannant un code
- `A16-F2` Temps d'attente estimé
- `A16-F3` SMS quand la table est prête
- `A16-F4` Liste du jour côté salle
- `A16-F5` Le client suit sa place dans la file depuis son téléphone
- `A16-F6` Il peut annuler sa place
- `A16-F7` Proposer la première table libre de la bonne taille

**Règles de gestion**

- `A16-R1` Le temps d'attente estimé vient du rythme réel des tables, pas d'un chiffre fixe.
- `A16-R2` Un client prévenu qui ne se présente pas dans le délai laisse sa place au suivant.

**Réglages du restaurant**

- Délai pour se présenter, taille maximale d'un groupe

**Terminé quand**

- `A16-C1` Le client reçoit son SMS dès qu'une table de la bonne taille est libérée.

#### A17. Écran commande prête

Les numéros des commandes à emporter, en préparation et prêtes.

*Pour* : Client du restaurant. *Sur* : Écran. *Phase* : 2. *A besoin de* : Écran cuisine (`A19`).

**Fonctions**

- `A17-F1` Mise à jour toute seule depuis la cuisine
- `A17-F2` Aux couleurs du restaurant
- `A17-F3` Annonce sonore possible
- `A17-F4` Deux colonnes : en préparation, prêtes
- `A17-F5` Une commande retirée disparaît de l'écran

**Règles de gestion**

- `A17-R1` L'écran n'affiche que des numéros ou des prénoms, jamais le détail d'une commande.
- `A17-R2` Lisible à plusieurs mètres.

**Réglages du restaurant**

- Afficher le numéro ou le prénom, son à l'appel

**Terminé quand**

- `A17-C1` Une commande marquée prête en cuisine s'affiche en moins d'une demi-seconde.

#### A18. Soirées à thème

Vendre des places à l'avance.

*Pour* : Client du restaurant, Gérant. *Sur* : Site public, Téléphone, PC. *Phase* : 3. *A besoin de* : Clients (`A33`).

**Fonctions**

- `A18-F1` Saint-Valentin, réveillon, dégustation, concert
- `A18-F2` Menu unique et nombre de places limité
- `A18-F3` Paiement à la réservation
- `A18-F4` Liste des participants
- `A18-F5` Page de la soirée à partager
- `A18-F6` Options à la réservation : accord mets et vins, menu végétarien
- `A18-F7` Billet avec un code, à montrer à l'arrivée
- `A18-F8` Remboursement ou report selon la règle annoncée

**Règles de gestion**

- `A18-R1` Les places vendues ne dépassent jamais le nombre de places.
- `A18-R2` Les places d'une soirée bloquent les tables correspondantes dans les réservations.

**Réglages du restaurant**

- Date, menu, prix, nombre de places, date limite de vente

**Terminé quand**

- `A18-C1` La dernière place ne peut pas être vendue deux fois.

### Cuisine

Ce qui se passe derrière le passe.

#### A19. Écran cuisine

Les bons de commande à l'écran, à la place du papier.

*Pour* : Cuisine. *Sur* : Écran, Tablette. *Phase* : 1. *A besoin de* : Prise de commande (`A03`). *Sert à* : Plateformes de livraison (`A06`), Commande à table (`A09`), Commande en ligne (`A12`), Écran commande prête (`A17`), Écran du passe (`A23`), Borne de commande (`A46`).

**Fonctions**

- `A19-F1` Bons par ordre d'arrivée, avec le temps écoulé
- `A19-F2` Étapes : à faire, en cours, prêt
- `A19-F3` Postes séparés (chaud, froid, bar, pâtisserie)
- `A19-F4` Allergies bien visibles
- `A19-F5` Commandes sur place, à emporter et en livraison au même endroit
- `A19-F6` Prévenir la salle quand c'est prêt
- `A19-F7` Un bon regroupe les plats d'une table pour un poste ; les options et les notes sont écrites en clair
- `A19-F8` Bon modifié ou annulé : le changement est mis en évidence
- `A19-F9` Rappel : retrouver un bon parti par erreur
- `A19-F10` Vue « à produire » : le total de chaque plat en attente, tous bons confondus
- `A19-F11` Marquer un plat épuisé depuis la cuisine, ou dire combien il en reste
- `A19-F12` Marquer un ingrédient en rupture depuis la cuisine : tous les plats qui en contiennent sont désactivés et l'équipe est prévenue
- `A19-F13` Son à l'arrivée d'un bon
- `A19-F14` Impression d'un bon papier en secours, ou en plus de l'écran

**Règles de gestion**

- `A19-R1` Thème sombre, gros caractères, lisible à 2 ou 3 mètres, utilisable avec des doigts mouillés ou gantés.
- `A19-R2` Un bon change de couleur et de mot quand il dépasse le temps visé.
- `A19-R3` Une allergie est écrite en toutes lettres en haut du bon, jamais seulement en couleur.
- `A19-R4` Si l'écran perd la connexion, il le dit en grand ; les bons partent sur l'imprimante de secours si elle existe.
- `A19-R5` Chaque changement d'état est horodaté : il sert au suivi du client, aux alertes de la salle et aux chiffres.

**Réglages du restaurant**

- Postes et plats de chaque poste, temps visé pour un bon, ce que chaque écran affiche

**Terminé quand**

- `A19-C1` Un bon envoyé par un serveur s'affiche en cuisine en moins d'une demi-seconde.
- `A19-C2` Marquer un bon « prêt » prévient la salle et met à jour le suivi du client.

#### A20. Fiches techniques

La recette de chaque plat, avec son coût.

*Pour* : Gérant, Cuisine. *Sur* : PC, Tablette. *Phase* : 2. *A besoin de* : Carte (`A24`), Stocks (`A25`). *Sert à* : Mise en place (`A21`), Stocks (`A25`).

**Fonctions**

- `A20-F1` Ingrédients et quantités
- `A20-F2` Coût de revient et marge du plat
- `A20-F3` Étapes et photos de dressage
- `A20-F4` Sous-recettes (une sauce, un fond) utilisées dans plusieurs plats
- `A20-F5` Rendement et pertes à la préparation
- `A20-F6` Coût mis à jour quand le prix d'un ingrédient change
- `A20-F7` Prix de vente conseillé pour une marge visée
- `A20-F8` Fiche à imprimer ou à afficher au poste

**Règles de gestion**

- `A20-R1` La fiche technique complète le lien plat-ingrédients créé dans la Carte : elle y ajoute les quantités.
- `A20-R2` Le coût d'un plat est la somme de ses ingrédients au dernier prix d'achat (méthode à confirmer avec un comptable).
- `A20-R3` Les allergènes d'un plat viennent de ses ingrédients (voir la Carte) ; la fiche technique n'y ajoute rien.
- `A20-R4` Les options d'un plat (supplément, accompagnement) ont leurs propres ingrédients.

**Réglages du restaurant**

- Marge visée par catégorie

**Terminé quand**

- `A20-C1` Changer le prix d'achat du bœuf met à jour le coût et la marge de tous les plats qui en contiennent.

#### A21. Mise en place

Ce qu'il faut préparer avant le service.

*Pour* : Cuisine. *Sur* : Tablette. *Phase* : 3. *A besoin de* : Fiches techniques (`A20`).

**Fonctions**

- `A21-F1` Liste de préparation selon les réservations et les ventes habituelles
- `A21-F2` Cocher ce qui est fait
- `A21-F3` Étiquettes avec date limite
- `A21-F4` Quantités à préparer calculées d'après les fiches techniques
- `A21-F5` Répartition par poste et par personne
- `A21-F6` Ce qui reste de la veille est déduit

**Règles de gestion**

- `A21-R1` La liste s'appuie sur les réservations, les prévisions et les ventes des mêmes jours.
- `A21-R2` Une étiquette porte le produit, la date de préparation, la date limite et qui l'a préparé.

**Réglages du restaurant**

- Durée de conservation de chaque préparation

**Terminé quand**

- `A21-C1` La liste du matin est prête à l'ouverture, sans action du gérant.

#### A22. Hygiène

Les relevés obligatoires, sans classeur.

*Pour* : Gérant, Cuisine. *Sur* : Tablette, PC. *Phase* : 3.

**Fonctions**

- `A22-F1` Températures des frigos
- `A22-F2` Plan de nettoyage
- `A22-F3` Traçabilité des produits reçus
- `A22-F4` Historique à montrer en cas de contrôle
- `A22-F5` Relevés à faire rappelés à l'heure dite
- `A22-F6` Photo et commentaire quand un relevé est hors norme, et action corrective à noter
- `A22-F7` Sondes de température reliées, quand le restaurant en a
- `A22-F8` Huiles de friture, refroidissement, remise en température
- `A22-F9` Export en PDF pour l'inspection

**Règles de gestion**

- `A22-R1` Un relevé fait ne se modifie plus : on ajoute une correction, datée et signée.
- `A22-R2` Les relevés obligatoires et leurs seuils dépendent du pays (pack pays).
- `A22-R3` L'historique est gardé pendant la durée légale.

**Réglages du restaurant**

- Appareils à relever, seuils, fréquence, plan de nettoyage

**Terminé quand**

- `A22-C1` Un contrôleur obtient l'historique de trois mois en moins d'une minute.

#### A23. Écran du passe

Faire partir ensemble les plats d'une même table.

*Pour* : Cuisine, Salle. *Sur* : Écran. *Phase* : 2. *A besoin de* : Écran cuisine (`A19`).

**Fonctions**

- `A23-F1` Vue par table, tous postes confondus
- `A23-F2` Ce qui est prêt et ce qui manque encore
- `A23-F3` Signal à la salle quand la table peut partir
- `A23-F4` Ordre de départ des tables
- `A23-F5` Plat manquant mis en évidence, avec son poste

**Règles de gestion**

- `A23-R1` Une table n'est « prête à partir » que lorsque tous les plats du même service sont prêts.
- `A23-R2` Le signal à la salle arrive sur l'écran de service et sur le téléphone du serveur de la table.

**Réglages du restaurant**

- Activer ou non le passe (inutile dans une petite cuisine à un seul poste)

**Terminé quand**

- `A23-C1` Quand le dernier plat d'une table est prêt, la salle est prévenue en moins d'une demi-seconde.

### Carte, stocks et achats

Ce qu'on vend, ce qu'on a, ce qu'on commande.

#### A24. Carte

Tout ce que le restaurant vend, au même endroit.

*Pour* : Gérant. *Sur* : PC, Tablette. *Phase* : 1. *Sert à* : Prise de commande (`A03`), Plateformes de livraison (`A06`), Carte QR (`A08`), Commande en ligne (`A12`), Site du restaurant (`A13`), Fiches techniques (`A20`), Analyse de la carte (`A42`), Borne de commande (`A46`), Import (`A55`).

**Fonctions**

- `A24-F1` Plats, boissons, catégories
- `A24-F2` Options, suppléments, cuissons
- `A24-F3` Menus et formules
- `A24-F4` Prix selon le canal (sur place, à emporter, livraison)
- `A24-F5` Disponibilité selon l'heure et le jour
- `A24-F6` Photos, descriptions, traductions
- `A24-F7` Ingrédients de chaque plat, avec leurs allergènes : ceux du plat se calculent tout seuls
- `A24-F8` Un ingrédient en rupture désactive tous les plats qui en contiennent, et toute l'équipe est prévenue
- `A24-F9` Réactiver un plat avec un message affiché sur la carte (« le cheddar est remplacé par de l'emmental aujourd'hui »)
- `A24-F10` Marquer un plat ou un ingrédient épuisé d'un geste
- `A24-F11` Ordre des catégories et des plats, à glisser
- `A24-F12` Dupliquer un plat ; modifier plusieurs plats d'un coup (prix, catégorie, disponibilité)
- `A24-F13` Plusieurs cartes : midi, soir, brunch, saison, carte des vins
- `A24-F14` Poste de cuisine de chaque plat
- `A24-F15` Liste des ingrédients du restaurant, avec leurs allergènes et leur état : disponible ou en rupture
- `A24-F16` Réactiver un plat désactivé par une rupture, avec un message pour les clients
- `A24-F17` Voir, pour un ingrédient, tous les plats qui en contiennent
- `A24-F18` Programmer un changement de carte à une date
- `A24-F19` Historique des prix
- `A24-F20` Plats masqués, en vente, épuisés aujourd'hui

**Règles de gestion**

- `A24-R1` Chaque plat est lié à ses ingrédients. Un ingrédient en rupture désactive d'office tous les plats qui en contiennent, sur tous les canaux ; ils reviennent tout seuls au retour de l'ingrédient.
- `A24-R2` À chaque rupture, toute l'équipe reçoit un message : « Cheddar en rupture. Désactivés : burger classique, croque-monsieur. »
- `A24-R3` Un plat désactivé par une rupture peut être réactivé à la main, en écrivant un message qui s'affiche sur la carte des clients et à la prise de commande : « Le cheddar est remplacé par de l'emmental aujourd'hui. » Le message disparaît au retour de l'ingrédient.
- `A24-R4` Les allergènes sont portés par les ingrédients. Ceux d'un plat se calculent tout seuls d'après ses ingrédients et ceux de ses options ; on ne les saisit pas plat par plat.
- `A24-R5` Quand un plat est réactivé avec un ingrédient de remplacement, on choisit cet ingrédient dans la liste : les allergènes du plat sont recalculés pour la durée du remplacement. Un message seul, sans ingrédient choisi, affiche un avertissement : les allergènes peuvent avoir changé.
- `A24-R6` En phase 1, la rupture d'un ingrédient se déclare à la main (gérant ou cuisine). À partir de la phase 2, elle vient aussi du stock quand il tombe à zéro.
- `A24-R7` Un ingrédient peut être indispensable ou facultatif dans un plat : seul un ingrédient indispensable rend le plat indisponible. Un ingrédient facultatif retire seulement l'option concernée.
- `A24-R8` « Épuisé aujourd'hui » se remet à zéro à l'ouverture suivante.
- `A24-R9` Un plat ne se supprime pas s'il a été vendu : il part à la Corbeille et reste dans l'historique.
- `A24-R10` La TVA d'un plat vient du pack pays, d'après sa famille (plat, boisson sans alcool, boisson alcoolisée) ; le gérant peut la corriger plat par plat.
- `A24-R11` Un changement de carte est visible partout (carte QR, prise de commande, site, plateformes) sans autre action.

**Réglages du restaurant**

- Catégories, cartes et leurs horaires, langues, canaux de vente actifs

**Terminé quand**

- `A24-C1` Marquer « pain à burger » en rupture rend tous les burgers indisponibles sur la carte des clients, la prise de commande et les plateformes, en moins de 5 secondes.
- `A24-C2` Un plat créé avec un nom et un prix est vendable ; tout le reste est facultatif.

#### A25. Stocks

Savoir ce qu'il reste, sans compter tous les jours.

*Pour* : Gérant, Cuisine. *Sur* : PC, Tablette. *Phase* : 2. *A besoin de* : Fiches techniques (`A20`). *Sert à* : Fiches techniques (`A20`), Achats (`A26`), Anti-gaspillage (`A45`).

**Fonctions**

- `A25-F1` Le stock baisse tout seul à chaque vente
- `A25-F2` Un ingrédient à zéro rend indisponibles tous les plats qui en contiennent, partout (carte, commande, plateformes)
- `A25-F3` Inventaire
- `A25-F4` Pertes et casse
- `A25-F5` Alertes de stock bas
- `A25-F6` Valeur du stock
- `A25-F7` Unités d'achat et unités de recette (une caisse de 6 bouteilles, un kilo, une portion)
- `A25-F8` Plusieurs lieux de stockage (réserve, frigo, bar)
- `A25-F9` Inventaire sur tablette, lieu par lieu, à plusieurs
- `A25-F10` Écart entre le stock compté et le stock attendu
- `A25-F11` Seuil d'alerte par ingrédient, et quantité à recommander
- `A25-F12` Dates limites et lots
- `A25-F13` Historique de chaque mouvement

**Règles de gestion**

- `A25-R1` Chaque vente retire du stock les ingrédients de la recette, options comprises. Une annulation les remet.
- `A25-R2` Un ingrédient à zéro passe « en rupture » : tous les plats qui en contiennent sont désactivés partout, l'équipe est prévenue, et ils reviennent à la réception d'une livraison ou après un inventaire.
- `A25-R3` Le stock peut être faux : la cuisine garde toujours la main pour déclarer une rupture ou remettre un produit, sans attendre un inventaire.
- `A25-R4` Les mouvements : réception, vente, perte, casse, repas du personnel, transfert, correction d'inventaire. Chacun a un auteur et une date.
- `A25-R5` La valeur du stock suit une méthode à choisir avec un comptable (coût moyen pondéré proposé).

**Réglages du restaurant**

- Ingrédients suivis de près ou non (inutile de compter le sel), seuils, lieux de stockage

**Terminé quand**

- `A25-C1` Vendre le dernier pain à burger rend tous les burgers indisponibles sans action de l'équipe.
- `A25-C2` Après un inventaire, l'écart en quantité et en valeur est donné par produit.

#### A26. Achats

Commander chez les fournisseurs et suivre les livraisons.

*Pour* : Gérant. *Sur* : PC. *Phase* : 2. *A besoin de* : Stocks (`A25`).

**Fonctions**

- `A26-F1` Fournisseurs et leurs prix
- `A26-F2` Commandes proposées selon le stock et les ventes
- `A26-F3` Réception et écarts
- `A26-F4` Factures des fournisseurs
- `A26-F5` Catalogue par fournisseur : références, conditionnements, prix, jours de livraison, minimum de commande
- `A26-F6` Commande envoyée par e-mail au fournisseur, ou à passer par téléphone avec la liste sous les yeux
- `A26-F7` Comparer le prix d'un même produit chez plusieurs fournisseurs
- `A26-F8` Photo du bon de livraison, lue pour pré-remplir la réception
- `A26-F9` Alerte quand un prix augmente

**Règles de gestion**

- `A26-R1` Une réception entre en stock et met à jour le prix d'achat, donc le coût des plats.
- `A26-R2` Un écart entre la commande, la livraison et la facture est signalé.
- `A26-R3` Une proposition de commande tient compte du stock, des seuils, des réservations et des prévisions.

**Réglages du restaurant**

- Fournisseurs, jours de commande, personnes autorisées à commander

**Terminé quand**

- `A26-C1` Une livraison reçue remet en vente les plats qui étaient indisponibles faute d'ingrédient.

### Équipe

Les personnes, leurs horaires et leur paie.

#### A27. Planning

Les horaires de la semaine.

*Pour* : Gérant, Salle. *Sur* : PC, Téléphone. *Phase* : 2. *A besoin de* : Équipe (`A29`). *Sert à* : Pointage (`A28`).

**Fonctions**

- `A27-F1` Créer le planning par poste
- `A27-F2` Chaque employé voit ses horaires sur son téléphone
- `A27-F3` Échanges et remplacements
- `A27-F4` Coût du personnel comparé au chiffre d'affaires prévu
- `A27-F5` Modèles de semaine à réutiliser
- `A27-F6` Disponibilités et souhaits des employés
- `A27-F7` Alertes : repos insuffisant, trop d'heures, poste non couvert
- `A27-F8` Publier le planning : chacun est prévenu, et prévenu de chaque changement
- `A27-F9` Besoin en personnel proposé d'après les réservations et les prévisions

**Règles de gestion**

- `A27-R1` Les règles de durée de travail et de repos viennent du pack pays ; une alerte prévient sans bloquer.
- `A27-R2` Un échange entre deux employés doit être validé par le gérant.
- `A27-R3` Le coût du planning se calcule avec le taux de chaque contrat.

**Réglages du restaurant**

- Postes, horaires d'ouverture, part visée du coût du personnel dans le chiffre d'affaires

**Terminé quand**

- `A27-C1` Un employé voit son planning de la semaine sur son téléphone dès la publication.

#### A28. Pointage

Les heures réellement faites.

*Pour* : Gérant, Salle, Cuisine. *Sur* : Tablette, Téléphone. *Phase* : 2. *A besoin de* : Planning (`A27`). *Sert à* : Paie (`A30`).

**Fonctions**

- `A28-F1` Pointer à l'arrivée et au départ
- `A28-F2` Écarts avec le planning
- `A28-F3` Heures supplémentaires
- `A28-F4` Feuilles d'heures
- `A28-F5` Pointer sur la tablette du restaurant avec son code personnel
- `A28-F6` Pointer sur son téléphone, seulement sur place
- `A28-F7` Pauses
- `A28-F8` Oubli de pointage : correction demandée par l'employé, validée par le gérant
- `A28-F9` Validation des heures en fin de semaine

**Règles de gestion**

- `A28-R1` Une heure pointée ne se modifie qu'avec une trace : qui, quand, pourquoi.
- `A28-R2` Les obligations d'enregistrement du temps de travail dépendent du pays (pack pays).

**Réglages du restaurant**

- Tolérance de retard, arrondi des heures, pointage sur téléphone autorisé ou non

**Terminé quand**

- `A28-C1` Les heures validées du mois partent en paie sans ressaisie.

#### A29. Équipe

Les fiches des employés.

*Pour* : Gérant. *Sur* : PC. *Phase* : 2. *Sert à* : Livraison (`A07`), Planning (`A27`), Tâches et consignes (`A31`), Annonces (`A32`).

**Fonctions**

- `A29-F1` Coordonnées, poste, contrat
- `A29-F2` Documents
- `A29-F3` Congés et absences
- `A29-F4` Répartition des pourboires
- `A29-F5` Compétences et postes que chacun peut tenir
- `A29-F6` Demande de congé faite par l'employé, validée par le gérant
- `A29-F7` Alerte avant la fin d'un contrat ou d'une période d'essai
- `A29-F8` Arrivée d'un employé : documents à fournir, accès à créer

**Règles de gestion**

- `A29-R1` Les données du personnel ne sont visibles que du gérant et de la personne concernée.
- `A29-R2` La répartition des pourboires suit une règle choisie par le restaurant, et chacun voit sa part.
- `A29-R3` Le départ d'un employé coupe ses accès le jour même ; son historique reste.

**Réglages du restaurant**

- Règle de répartition des pourboires (parts égales, selon les heures, selon le poste)

**Terminé quand**

- `A29-C1` Un employé qui quitte le restaurant ne peut plus se connecter dès sa date de départ.

#### A30. Paie

Préparer la paie sans ressaisie.

*Pour* : Gérant, Comptable. *Sur* : PC. *Phase* : 3. *A besoin de* : Pointage (`A28`).

**Fonctions**

- `A30-F1` Heures et variables du mois
- `A30-F2` Export vers le logiciel de paie ou le secrétariat social
- `A30-F3` Récapitulatif par employé : heures normales, supplémentaires, de nuit, jours fériés, absences, repas, pourboires
- `A30-F4` Contrôle avant l'envoi : anomalies signalées
- `A30-F5` Mois clôturé : plus de modification sans réouverture

**Règles de gestion**

- `A30-R1` Feedy prépare les éléments de paie, il ne calcule pas les fiches de paie : c'est le rôle du logiciel de paie ou du secrétariat social.
- `A30-R2` Les formats d'export dépendent du pays et du prestataire.

**Réglages du restaurant**

- Prestataire de paie, format d'export

**Terminé quand**

- `A30-C1` L'export du mois est accepté sans retouche par le prestataire.

#### A31. Tâches et consignes

Ce qu'il faut faire, et ce qu'il faut savoir.

*Pour* : Gérant, Salle, Cuisine. *Sur* : Tablette, Téléphone. *Phase* : 2. *A besoin de* : Équipe (`A29`).

**Fonctions**

- `A31-F1` Listes d'ouverture et de fermeture à cocher
- `A31-F2` Tâches à une personne ou à un poste
- `A31-F3` Cahier de transmission entre l'équipe du midi et celle du soir
- `A31-F4` Historique : qui a fait quoi
- `A31-F5` Tâches qui reviennent : chaque jour, chaque semaine, chaque mois
- `A31-F6` Photo comme preuve
- `A31-F7` Tâche en retard signalée au responsable
- `A31-F8` Modèles de listes : ouverture, fermeture, nettoyage

**Règles de gestion**

- `A31-R1` Une tâche cochée garde le nom de la personne et l'heure.
- `A31-R2` Le cahier de transmission se lit à la prise de poste, avant le reste.

**Réglages du restaurant**

- Listes, horaires, personnes ou postes concernés

**Terminé quand**

- `A31-C1` Le gérant voit à distance si la fermeture a été faite, et par qui.

#### A32. Annonces

Ce que toute l'équipe doit voir en début de service.

*Pour* : Gérant, Salle, Cuisine. *Sur* : Téléphone, Tablette. *Phase* : 2. *A besoin de* : Équipe (`A29`).

**Fonctions**

- `A32-F1` Plat du jour, ruptures, consignes
- `A32-F2` Affichées à la prise de poste
- `A32-F3` Accusé de lecture
- `A32-F4` Annonce à toute l'équipe, à la salle ou à la cuisine
- `A32-F5` Annonce programmée, avec date de fin
- `A32-F6` Les ruptures (« Cheddar en rupture, burger classique désactivé »), les remplacements et le plat du jour s'y ajoutent tout seuls, depuis la Carte

**Règles de gestion**

- `A32-R1` Une annonce importante doit être lue avant de commencer à travailler.
- `A32-R2` Le gérant voit qui a lu, et qui non.

**Réglages du restaurant**

- Annonces obligatoires ou non

**Terminé quand**

- `A32-C1` Un serveur qui prend son poste voit les ruptures du jour avant sa première commande.

### Clients et marketing

Connaître ses clients et les faire revenir.

#### A33. Clients

Le fichier des clients du restaurant.

*Pour* : Gérant, Salle. *Sur* : PC, Tablette. *Phase* : 2. *Sert à* : Avis (`A14`), Fidélité et cartes cadeaux (`A15`), Soirées à thème (`A18`), Campagnes (`A34`), Événements (`A35`).

**Fonctions**

- `A33-F1` Une fiche par client, créée toute seule à la réservation ou à la commande
- `A33-F2` Historique des visites et des dépenses
- `A33-F3` Préférences et allergies
- `A33-F4` Consentements (RGPD)
- `A33-F5` Recherche par nom, téléphone, e-mail
- `A33-F6` Fusion de deux fiches en double
- `A33-F7` Étiquettes : habitué, client à soigner, professionnel
- `A33-F8` Notes de l'équipe
- `A33-F9` La fiche s'affiche à l'arrivée d'un client qui a réservé
- `A33-F10` Export et suppression des données d'un client, à sa demande

**Règles de gestion**

- `A33-R1` Une seule fiche par personne, quel que soit le canal : réservation, commande, paiement, avis, fidélité.
- `A33-R2` Rien n'est envoyé à un client sans son accord, donné par canal (e-mail, SMS) et gardé avec sa date.
- `A33-R3` Une allergie notée sur la fiche est rappelée à la réservation et à la prise de commande.
- `A33-R4` Les données sont gardées pendant une durée limitée, puis effacées ou rendues anonymes.
- `A33-R5` Un client à table qui ne donne aucune coordonnée reste anonyme.

**Réglages du restaurant**

- Durée de conservation, champs demandés à la réservation

**Terminé quand**

- `A33-C1` Un client qui réserve puis commande en ligne avec le même e-mail n'a qu'une fiche.

#### A34. Campagnes

Écrire à ses clients.

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Clients (`A33`).

**Fonctions**

- `A34-F1` E-mails et SMS
- `A34-F2` Groupes de clients (habitués, perdus de vue, anniversaires)
- `A34-F3` Offres et codes promo
- `A34-F4` Résultats : ouvertures, réservations obtenues
- `A34-F5` Modèles de messages aux couleurs du restaurant
- `A34-F6` Envoi programmé, ou automatique (anniversaire, client perdu de vue depuis trois mois)
- `A34-F7` Lien de désinscription dans chaque message
- `A34-F8` Coût des SMS affiché avant l'envoi

**Règles de gestion**

- `A34-R1` Un message ne part qu'aux clients qui ont accepté ce canal.
- `A34-R2` Un client qui se désinscrit ne reçoit plus rien, tout de suite.
- `A34-R3` Le résultat d'une campagne se mesure en réservations et en chiffre d'affaires obtenus, pas seulement en ouvertures.

**Réglages du restaurant**

- Nom et adresse de l'expéditeur, fréquence maximale par client

**Terminé quand**

- `A34-C1` Une campagne « anniversaire » part seule, sans action du gérant, aux clients concernés et consentants.

#### A35. Événements

Les groupes, les privatisations et le traiteur.

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Clients (`A33`), Réservations (`A11`).

**Fonctions**

- `A35-F1` Demandes et devis
- `A35-F2` Menus de groupe
- `A35-F3` Acomptes
- `A35-F4` Suivi jusqu'au jour J
- `A35-F5` Formulaire de demande sur le site
- `A35-F6` Devis à partir de la carte et des menus de groupe, envoyé et accepté en ligne
- `A35-F7` Privatisation : la salle est bloquée dans les réservations
- `A35-F8` Traiteur : livraison, matériel, personnel
- `A35-F9` Liste de ce qu'il reste à faire avant le jour J
- `A35-F10` Facture finale, acomptes déduits

**Règles de gestion**

- `A35-R1` Un devis accepté bloque la date et la salle.
- `A35-R2` Le menu d'un événement alimente la mise en place et les achats.

**Réglages du restaurant**

- Conditions d'acompte et d'annulation, menus de groupe

**Terminé quand**

- `A35-C1` Un devis accepté et son acompte apparaissent dans le carnet de réservations et dans les chiffres.

### Gestion et finance

Piloter le restaurant et tenir ses comptes.

#### A36. Chiffres

Comprendre comment va le restaurant.

*Pour* : Gérant. *Sur* : PC, Téléphone. *Phase* : 2. *Sert à* : Dépenses (`A39`), Brief du jour (`A40`), Prévisions (`A41`), Analyse de la carte (`A42`), Groupe (`A44`).

**Fonctions**

- `A36-F1` Chiffre d'affaires par jour, service, canal, serveur
- `A36-F2` Plats les plus vendus et les plus rentables
- `A36-F3` Ticket moyen, couverts, taux de remplissage
- `A36-F4` Coût des matières et du personnel
- `A36-F5` Comparaison avec la semaine ou l'année précédente
- `A36-F6` Choisir la période, et comparer deux périodes
- `A36-F7` Par heure, par zone, par catégorie, par moyen de paiement
- `A36-F8` Remises, offerts, annulations
- `A36-F9` Temps d'attente moyen, durée d'occupation des tables
- `A36-F10` Pourboires
- `A36-F11` Export en tableur et en PDF
- `A36-F12` Tableau de bord sur téléphone, pour le gérant qui n'est pas sur place

**Règles de gestion**

- `A36-R1` Les chiffres viennent des mêmes données que la caisse : un chiffre est le même partout.
- `A36-R2` Chaque chiffre s'explique : on peut descendre jusqu'aux additions qui le composent.
- `A36-R3` Les montants sont donnés hors taxes et toutes taxes, sans ambiguïté.
- `A36-R4` Chaque rôle ne voit que les chiffres auxquels il a droit.

**Réglages du restaurant**

- Objectifs (chiffre du jour, ticket moyen), services (midi, soir)

**Terminé quand**

- `A36-C1` Le chiffre du jour dans Chiffres est égal, au centime, au total des tickets de la caisse.

#### A37. Comptabilité

Les écritures prêtes pour le comptable.

*Pour* : Gérant, Comptable. *Sur* : PC. *Phase* : 2. *A besoin de* : Caisse (`A05`), Packs pays (`A53`).

**Fonctions**

- `A37-F1` Journal des ventes et TVA par taux
- `A37-F2` Export vers le logiciel comptable
- `A37-F3` Rapprochement des encaissements
- `A37-F4` Accès réservé au comptable
- `A37-F5` Plan de comptes adaptable, et comptes par famille de produits
- `A37-F6` Ventilation par moyen de paiement
- `A37-F7` Pourboires, cartes cadeaux, acomptes suivis à part des ventes
- `A37-F8` Clôture mensuelle : la période ne bouge plus
- `A37-F9` Le comptable se connecte avec son propre compte, en lecture seule

**Règles de gestion**

- `A37-R1` Feedy n'est pas un logiciel de comptabilité : il prépare et exporte les écritures de vente.
- `A37-R2` Une période clôturée ne se modifie plus.
- `A37-R3` Les formats d'export dépendent du pays et du logiciel du comptable (FEC en France ; formats belges à préciser).

**Réglages du restaurant**

- Logiciel du comptable, comptes, fréquence d'envoi

**Terminé quand**

- `A37-C1` Le comptable importe le mois dans son logiciel sans rien retaper.

#### A38. Factures

Les factures des clients professionnels.

*Pour* : Gérant, Comptable. *Sur* : PC. *Phase* : 2. *A besoin de* : Packs pays (`A53`).

**Fonctions**

- `A38-F1` Facture à partir d'une addition
- `A38-F2` Facture électronique obligatoire (Peppol en Belgique, Factur-X en France)
- `A38-F3` Suivi des paiements
- `A38-F4` Coordonnées des clients professionnels retrouvées par leur numéro de TVA
- `A38-F5` Facture pour un événement, un devis, une carte cadeau
- `A38-F6` Avoir (note de crédit)
- `A38-F7` Relances
- `A38-F8` Facture demandée par le client depuis son téléphone à la fin du repas

**Règles de gestion**

- `A38-R1` La numérotation est continue et sans trou ; une facture émise ne se modifie pas, elle se corrige par un avoir.
- `A38-R2` Le format et le canal d'envoi obligatoires viennent du pack pays.
- `A38-R3` Une facture reprend le détail de la TVA par taux de l'addition d'origine.

**Réglages du restaurant**

- Mentions légales, conditions de paiement

**Terminé quand**

- `A38-C1` Une facture émise en Belgique à une entreprise part par le réseau Peppol et son accusé est gardé.

#### A39. Dépenses

Ce qui sort, pour voir la marge réelle.

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Chiffres (`A36`).

**Fonctions**

- `A39-F1` Charges fixes et variables
- `A39-F2` Résultat du mois
- `A39-F3` Prévision de trésorerie
- `A39-F4` Factures de fournisseurs reprises des Achats, sans ressaisie
- `A39-F5` Charges qui reviennent : loyer, énergie, assurances, abonnements
- `A39-F6` Photo d'un justificatif
- `A39-F7` Seuil de rentabilité du mois

**Règles de gestion**

- `A39-R1` Le résultat du mois = ventes - matières - personnel - autres charges, avec le détail de chaque ligne.
- `A39-R2` C'est un outil de pilotage, pas la comptabilité officielle.

**Réglages du restaurant**

- Catégories de charges

**Terminé quand**

- `A39-C1` Le gérant voit à la mi-mois s'il est au-dessus ou en dessous de son seuil de rentabilité.

#### A40. Brief du jour

Le matin, ce qui attend le restaurant. Le soir, le bilan.

*Pour* : Gérant. *Sur* : PC, Téléphone. *Phase* : 2. *A besoin de* : Chiffres (`A36`).

**Fonctions**

- `A40-F1` Réservations, absences, produits à commander
- `A40-F2` Bilan du service : chiffre, couverts, incidents
- `A40-F3` Par e-mail ou dans Feedy
- `A40-F4` Ce qui sort de l'ordinaire est mis en avant
- `A40-F5` Météo du jour
- `A40-F6` Anniversaires et clients habitués attendus
- `A40-F7` Comparaison avec le même jour de la semaine précédente
- `A40-F8` Choisir ce qu'on reçoit, et à quelle heure

**Règles de gestion**

- `A40-R1` Le brief est court : ce qui est normal n'y figure pas.
- `A40-R2` Chaque ligne mène à l'écran qui permet d'agir.

**Réglages du restaurant**

- Heure d'envoi, canal, destinataires

**Terminé quand**

- `A40-C1` Le brief du matin se lit en moins d'une minute.

#### A41. Prévisions

L'affluence attendue dans les jours qui viennent.

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Chiffres (`A36`).

**Fonctions**

- `A41-F1` D'après l'historique, la météo, les jours fériés et les vacances
- `A41-F2` Couverts et chiffre d'affaires prévus
- `A41-F3` Sert au planning et aux achats
- `A41-F4` Événements locaux ajoutés à la main : match, marché, concert
- `A41-F5` Fourchette plutôt qu'un chiffre unique
- `A41-F6` Comparaison de la prévision avec ce qui s'est passé

**Règles de gestion**

- `A41-R1` Une prévision n'est affichée que si l'historique est suffisant ; sinon Feedy le dit.
- `A41-R2` La prévision est donnée avec son niveau de confiance.

**Réglages du restaurant**

- Événements locaux

**Terminé quand**

- `A41-C1` Après trois mois d'historique, la prévision de couverts est donnée pour les sept jours à venir.

#### A42. Analyse de la carte

Quels plats garder, pousser, revoir ou retirer.

*Pour* : Gérant. *Sur* : PC. *Phase* : 2. *A besoin de* : Chiffres (`A36`), Carte (`A24`).

**Fonctions**

- `A42-F1` Chaque plat classé selon ses ventes et sa marge
- `A42-F2` Plats qui se vendent mais ne rapportent rien
- `A42-F3` Effet d'un changement de prix
- `A42-F4` Évolution d'un mois sur l'autre
- `A42-F5` Quatre groupes : à garder, à pousser, à revoir, à retirer
- `A42-F6` Plats souvent commandés ensemble
- `A42-F7` Plats souvent annulés ou renvoyés
- `A42-F8` Suggestions concrètes : monter un prix, changer une place sur la carte

**Règles de gestion**

- `A42-R1` Le classement croise la quantité vendue et la marge par plat.
- `A42-R2` Un plat sans fiche technique est classé sur ses ventes seules, et le dit.

**Réglages du restaurant**

- Période d'analyse

**Terminé quand**

- `A42-C1` Chaque plat de la carte est rangé dans un des quatre groupes, avec la raison.

#### A43. Contrôle

Repérer ce qui sort de l'ordinaire en caisse.

*Pour* : Gérant. *Sur* : PC, Téléphone. *Phase* : 2. *A besoin de* : Utilisateurs et droits (`A50`).

**Fonctions**

- `A43-F1` Annulations, remises et offerts, par serveur
- `A43-F2` Écarts de caisse
- `A43-F3` Alertes quand un seuil est dépassé
- `A43-F4` Détail de chaque action, avec l'heure et l'auteur
- `A43-F5` Tiroir ouvert sans vente
- `A43-F6` Additions rouvertes, tickets annulés après impression
- `A43-F7` Tables ouvertes longtemps sans commande
- `A43-F8` Comparaison entre serveurs et avec la moyenne
- `A43-F9` Rapport hebdomadaire au gérant

**Règles de gestion**

- `A43-R1` Le journal ne se modifie pas et ne s'efface pas, même par le gérant.
- `A43-R2` Une alerte signale un écart, elle n'accuse personne.
- `A43-R3` L'équipe est informée de l'existence de ce suivi (obligation à vérifier selon le pays).

**Réglages du restaurant**

- Seuils d'alerte

**Terminé quand**

- `A43-C1` Une annulation après encaissement apparaît dans le journal avec son auteur, son heure et sa raison.

#### A44. Groupe

Piloter plusieurs restaurants ensemble.

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Établissements (`A49`), Chiffres (`A36`).

**Fonctions**

- `A44-F1` Comparer les établissements
- `A44-F2` Une carte commune, avec des différences par restaurant
- `A44-F3` Transferts de stock de l'un à l'autre
- `A44-F4` Chiffres consolidés
- `A44-F5` Rôles au niveau du groupe : directeur, responsable de région
- `A44-F6` Prix différents selon le restaurant
- `A44-F7` Un changement de carte poussé à plusieurs restaurants d'un coup
- `A44-F8` Fournisseurs et commandes communs
- `A44-F9` Employés partagés entre restaurants

**Règles de gestion**

- `A44-R1` Chaque restaurant garde sa caisse et sa conformité fiscale propres, selon son pays.
- `A44-R2` Un utilisateur ne voit que les restaurants auxquels il a accès.

**Réglages du restaurant**

- Ce qui est commun et ce qui est propre à chaque restaurant

**Terminé quand**

- `A44-C1` Le directeur compare le chiffre et la marge de ses restaurants sur une même page.

#### A45. Anti-gaspillage

Voir ce qui part à la poubelle, et ce que ça coûte.

*Pour* : Gérant, Cuisine. *Sur* : PC, Tablette. *Phase* : 3. *A besoin de* : Stocks (`A25`).

**Fonctions**

- `A45-F1` Pertes et invendus par produit
- `A45-F2` Coût par semaine
- `A45-F3` Produits proches de leur date limite
- `A45-F4` Pistes pour réduire : quantités, plat du jour
- `A45-F5` Saisie rapide d'une perte : produit, quantité, raison
- `A45-F6` Raisons : périmé, trop préparé, erreur, retour de salle, casse
- `A45-F7` Part des pertes dans les achats
- `A45-F8` Vendre les invendus à prix réduit en fin de service

**Règles de gestion**

- `A45-R1` Une perte saisie sort du stock.
- `A45-R2` Les produits proches de leur date limite sont proposés pour le plat du jour.

**Réglages du restaurant**

- Raisons de perte

**Terminé quand**

- `A45-C1` Le gérant connaît chaque semaine le coût de ses pertes, par produit et par raison.

### Autres métiers

Pour ouvrir Feedy à d'autres formes de restauration.

#### A46. Borne de commande

Le client commande et paie debout, sur une borne.

*Pour* : Client du restaurant. *Sur* : Borne. *Phase* : 3. *A besoin de* : Carte (`A24`), Écran cuisine (`A19`).

**Fonctions**

- `A46-F1` Pour la restauration rapide
- `A46-F2` Carte en grand, photos, suggestions
- `A46-F3` Paiement par carte
- `A46-F4` Numéro de commande à retirer
- `A46-F5` Sur place ou à emporter, demandé au début
- `A46-F6` Plusieurs langues
- `A46-F7` Mode accessible : commandes placées en bas de l'écran, gros caractères
- `A46-F8` Ticket imprimé avec le numéro
- `A46-F9` Retour à l'accueil après une minute sans action

**Règles de gestion**

- `A46-R1` Une borne en panne ou sans réseau le dit et renvoie au comptoir.
- `A46-R2` La borne ne montre que ce qui est disponible.
- `A46-R3` Le paiement passe par un terminal fixé à la borne.

**Réglages du restaurant**

- Suggestions, langues, délai d'inactivité

**Terminé quand**

- `A46-C1` Un client commande et paie un menu en moins de 90 secondes.

#### A47. Marques virtuelles

Plusieurs enseignes de livraison sur une seule cuisine.

*Pour* : Gérant. *Sur* : PC. *Phase* : 3. *A besoin de* : Commande en ligne (`A12`), Plateformes de livraison (`A06`).

**Fonctions**

- `A47-F1` Une carte et un nom par enseigne
- `A47-F2` Tout arrive sur le même écran de cuisine
- `A47-F3` Chiffres par enseigne
- `A47-F4` Horaires propres à chaque enseigne
- `A47-F5` Le bon de cuisine porte le nom de l'enseigne
- `A47-F6` Emballage et consignes par enseigne

**Règles de gestion**

- `A47-R1` Les enseignes partagent le même stock et la même cuisine.
- `A47-R2` La comptabilité reste celle du restaurant ; les chiffres sont ventilés par enseigne.

**Réglages du restaurant**

- Enseignes, cartes, plateformes de chaque enseigne

**Terminé quand**

- `A47-C1` Une rupture d'ingrédient retire les plats concernés de toutes les enseignes.

#### A48. Hôtels

Le restaurant d'un hôtel.

*Pour* : Client du restaurant, Gérant, Salle. *Sur* : Téléphone, Tablette, PC. *Phase* : 3. *A besoin de* : Commande à table (`A09`), Addition (`A04`).

**Fonctions**

- `A48-F1` Commande depuis la chambre
- `A48-F2` Addition portée sur la chambre
- `A48-F3` Petit-déjeuner compris ou en supplément
- `A48-F4` Code QR dans la chambre
- `A48-F5` Livraison en chambre ou repas au restaurant
- `A48-F6` Liaison avec le logiciel de l'hôtel pour porter l'addition sur la chambre
- `A48-F7` Demi-pension et pension complète

**Règles de gestion**

- `A48-R1` Une addition n'est portée sur une chambre qu'après vérification de la chambre et du nom.
- `A48-R2` Les repas compris dans le séjour se suivent à part des ventes.

**Réglages du restaurant**

- Logiciel de l'hôtel relié, formules de séjour

**Terminé quand**

- `A48-C1` Une addition portée sur la chambre apparaît sur la note de l'hôtel.

**À trancher**

- Les logiciels d'hôtel à relier sont à choisir.

### Réglages

Ce qu'on configure une fois, et le socle commun à toutes les apps.

#### A49. Établissements

Le ou les restaurants du compte.

*Pour* : Gérant. *Sur* : PC. *Phase* : 1. *Sert à* : Groupe (`A44`).

**Fonctions**

- `A49-F1` Coordonnées, horaires, fermetures
- `A49-F2` Plusieurs établissements sous un même compte
- `A49-F3` Logo et couleurs du restaurant pour les pages côté clients
- `A49-F4` Langue, monnaie, pays
- `A49-F5` Type d'établissement : restaurant, bar, restauration rapide, traiteur
- `A49-F6` Fuseau horaire
- `A49-F7` Jours fériés et fermetures exceptionnelles
- `A49-F8` Teinte du logiciel pour l'équipe (douze teintes), et thème clair ou sombre
- `A49-F9` Aperçu en direct de ce que voient les clients
- `A49-F10` Numéro d'entreprise et de TVA

**Règles de gestion**

- `A49-R1` Le pays de l'établissement fixe ses règles (pack pays) ; il ne se change plus une fois des ventes enregistrées.
- `A49-R2` Les horaires servent partout : carte, réservations, commande en ligne, site, planning.
- `A49-R3` Les données de deux comptes sont totalement séparées.

**Réglages du restaurant**

- Tout cet écran est un réglage

**Terminé quand**

- `A49-C1` Créer un établissement et le rendre utilisable (carte importée, tables, équipe) prend moins d'une heure.

#### A50. Utilisateurs et droits

Qui peut faire quoi.

*Pour* : Gérant. *Sur* : PC. *Phase* : 1. *Sert à* : Contrôle (`A43`).

**Fonctions**

- `A50-F1` Comptes de l'équipe
- `A50-F2` Rôles : gérant, responsable, serveur, cuisine, comptable
- `A50-F3` Code personnel pour se connecter vite sur une tablette partagée
- `A50-F4` Journal des actions sensibles (annulations, remises)
- `A50-F5` Invitation par e-mail
- `A50-F6` Connexion par e-mail et mot de passe, et double vérification pour le gérant
- `A50-F7` Verrouillage automatique d'une tablette partagée
- `A50-F8` Droits réglés par rôle, chaque droit écrit en une phrase
- `A50-F9` Créer un rôle sur mesure
- `A50-F10` Mot de passe oublié, appareil perdu : couper l'accès à distance
- `A50-F11` Une personne peut travailler dans plusieurs établissements

**Règles de gestion**

- `A50-R1` Les droits se règlent par rôle, pas personne par personne.
- `A50-R2` Le code personnel identifie l'auteur de chaque action sur une tablette partagée.
- `A50-R3` Le journal des actions sensibles ne se modifie pas.
- `A50-R4` Le comptable a un accès en lecture seule.
- `A50-R5` Il reste toujours au moins un gérant par compte.

**Réglages du restaurant**

- Rôles, droits de chaque rôle, délai de verrouillage

**Terminé quand**

- `A50-C1` Un serveur ne peut ni voir l'encaissé ni accorder une remise si son rôle ne le permet pas, sur aucun appareil.

#### A51. Matériel

Les appareils branchés à Feedy.

*Pour* : Gérant. *Sur* : PC. *Phase* : 1.

**Fonctions**

- `A51-F1` Imprimantes de tickets et de cuisine
- `A51-F2` Terminaux de paiement
- `A51-F3` Écrans de cuisine et tablettes
- `A51-F4` Tiroirs-caisse
- `A51-F5` Recherche des appareils sur le réseau du restaurant
- `A51-F6` Nom donné par le gérant à chaque appareil
- `A51-F7` Bouton « tester » : imprimer un essai
- `A51-F8` État de chaque appareil : en ligne, hors ligne, hors connexion, avec ce qu'il faut vérifier
- `A51-F9` Dire quoi s'imprime où : tickets, bons de cuisine, bons du bar
- `A51-F10` Imprimante de secours
- `A51-F11` Codes QR des tables à imprimer
- `A51-F12` Lecteur de codes-barres, balance (phase 2 et après)

**Règles de gestion**

- `A51-R1` Une panne dit ce qui se passe en attendant, et quoi vérifier.
- `A51-R2` Feedy fonctionne dans un navigateur : le matériel compatible est une liste publiée et testée.
- `A51-R3` Un appareil inconnu ne se connecte pas au compte sans l'accord du gérant.

**Réglages du restaurant**

- Appareils et rôle de chacun

**Terminé quand**

- `A51-C1` Ajouter une imprimante réseau et imprimer un essai prend moins de 5 minutes.

**À trancher**

- Liste du matériel compatible à établir (imprimantes, terminaux de paiement, écrans de cuisine).

#### A52. Connexions

Les services extérieurs reliés à Feedy.

*Pour* : Gérant. *Sur* : PC. *Phase* : 3.

**Fonctions**

- `A52-F1` Plateformes de livraison (Uber Eats, Deliveroo)
- `A52-F2` Logiciels de comptabilité et de paie
- `A52-F3` Prestataire de paiement
- `A52-F4` Google (fiche du restaurant, avis)
- `A52-F5` Caisses existantes, pour la phase 1
- `A52-F6` Stripe pour les paiements ; les contrats bancaires des restaurants en version 2
- `A52-F7` Accès pour des développeurs : interface de programmation documentée et messages automatiques à chaque événement (commande, paiement, rupture)
- `A52-F8` État de chaque connexion, et dernière synchronisation
- `A52-F9` Couper une connexion

**Règles de gestion**

- `A52-R1` Chaque connexion demande l'accord du gérant et dit quelles données elle lit ou écrit.
- `A52-R2` Une connexion en panne ne bloque pas le reste de Feedy.

**Réglages du restaurant**

- Services reliés

**Terminé quand**

- `A52-C1` Le gérant voit d'un coup d'œil quelles connexions fonctionnent.

**À trancher**

- Quelles caisses relier en premier (phase 1) : dépend du marché de lancement et des restaurants pilotes.

#### A53. Packs pays

Les règles de chaque pays, choisies une fois.

*Pour* : Gérant. *Sur* : PC. *Phase* : 1. *Sert à* : Caisse (`A05`), Comptabilité (`A37`), Factures (`A38`).

**Fonctions**

- `A53-F1` Taux de TVA selon le produit et le lieu de consommation
- `A53-F2` Mentions obligatoires sur les tickets et les factures
- `A53-F3` Conformité de la caisse
- `A53-F4` Facture électronique
- `A53-F5` Belgique d'abord, France ensuite ; un nouveau pays s'ajoute par des données, sans réécrire le logiciel
- `A53-F6` Formats : dates, nombres, adresses, numéros d'entreprise
- `A53-F7` Jours fériés
- `A53-F8` Règles du travail utilisées par le planning et le pointage
- `A53-F9` Allergènes et mentions obligatoires sur la carte
- `A53-F10` Écran d'explication pour le gérant : ce que le pays demande, et ce que Feedy applique

**Règles de gestion**

- `A53-R1` Belgique : TVA 12 % (repas sur place), 6 % (à emporter), 21 % (boissons) ; caisse avec boîte noire ; facture électronique entre entreprises par Peppol. À faire valider.
- `A53-R2` France : TVA 10 %, 5,5 %, 20 % ; logiciel de caisse certifié (NF525) ; facture électronique (Factur-X) selon le calendrier de la réforme. À faire valider.
- `A53-R3` Un changement de taux par la loi s'applique à une date, sans toucher aux ventes passées.
- `A53-R4` Feedy applique les règles, il ne conseille pas : l'écran renvoie au comptable.

**Réglages du restaurant**

- Pays de l'établissement

**Terminé quand**

- `A53-C1` Le même restaurant, créé en Belgique ou en France, applique les bons taux sans aucun réglage du gérant.

**À trancher**

- Tous les taux, seuils et dates sont à faire valider par un comptable ou un juriste de chaque pays avant tout usage réel.

#### A54. Abonnement

L'abonnement du restaurant à Feedy.

*Pour* : Gérant. *Sur* : PC. *Phase* : 2.

**Fonctions**

- `A54-F1` Choisir les apps qu'on utilise
- `A54-F2` Factures de Feedy
- `A54-F3` Moyen de paiement
- `A54-F4` Période d'essai
- `A54-F5` Deux façons de s'abonner : un forfait qui regroupe des apps, ou des apps choisies une à une
- `A54-F6` Passer d'un forfait au choix à la carte, et l'inverse
- `A54-F7` Activer ou couper une app ; les apps dont elle a besoin sont proposées avec
- `A54-F8` Changer de formule, résilier, sans appeler personne
- `A54-F9` Récupérer toutes ses données en partant
- `A54-F10` Facturation par établissement

**Règles de gestion**

- `A54-R1` Couper une app ne supprime pas ses données.
- `A54-R2` Un impayé laisse un délai avant toute coupure, et ne bloque jamais l'encaissement en plein service.
- `A54-R3` Les factures de Feedy respectent elles aussi la facture électronique.

**Réglages du restaurant**

- Apps actives, moyen de paiement

**Terminé quand**

- `A54-C1` Le gérant active une app et peut s'en servir tout de suite.

**À trancher**

- Les forfaits (lesquels, à quel prix) et le prix de chaque app restent à fixer. Une commission sur les paiements n'est pas retenue pour l'instant.

#### A55. Import

Arriver dans Feedy sans tout ressaisir.

*Pour* : Gérant. *Sur* : PC. *Phase* : 1. *A besoin de* : Carte (`A24`).

**Fonctions**

- `A55-F1` La carte reprise depuis un PDF ou une photo
- `A55-F2` Les données de l'ancienne caisse : produits, clients, historique
- `A55-F3` Vérification avant de valider
- `A55-F4` Reprise du fichier clients
- `A55-F5` Lecture d'un PDF, d'une photo ou d'un tableur : plats, catégories, prix, descriptions
- `A55-F6` Ce qui est incertain est signalé, ligne par ligne
- `A55-F7` Reprise depuis l'adresse d'une carte en ligne
- `A55-F8` Reprise des ingrédients et des fournisseurs (phase 2)
- `A55-F9` Annuler un import

**Règles de gestion**

- `A55-R1` Rien n'est ajouté à la carte avant que le gérant ait vérifié.
- `A55-R2` Les plats importés ne sont pas en vente tant qu'ils n'ont pas été relus.
- `A55-R3` Après l'import, Feedy dit ce qu'il reste à compléter : ingrédients (donc allergènes), photos, traductions.
- `A55-R4` Le fichier clients n'est repris qu'avec les consentements d'origine.

**Terminé quand**

- `A55-C1` Une carte de 30 plats en PDF est importée et vérifiée en moins de 15 minutes.

## 9. Ce que Feedy ne fait pas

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

- **La phase 1 et la caisse existante** : quelles caisses relier, et que fait Feedy quand la caisse du restaurant ne peut pas être reliée (ressaisie à la main, ou rien).
- **Applis à installer** : pour la tablette de caisse, l'écran de cuisine ou le téléphone de l'équipe, ou tout dans le navigateur.
- **La certification de la caisse** (phase 2) : calendrier, budget, organisme.
- **Le menu du logiciel** : une entrée par app, ou une entrée par famille.
- **Le ton** (`docs/TON.md`) : choisi avant le passage au design de Moni, jamais reconfirmé.
- **Le tableau** (`fd-table`), les champs et l'interrupteur : utilisés dans les écrans validés, mais jamais validés comme briques.
- **L'équipe, le budget et le calendrier** : rien n'est fixé ; ce document ne donne donc aucune date.
- **Les restaurants pilotes** : qui teste la phase 1, et à partir de quand.
- **Caisse** (`A05`) : La certification de la caisse (NF525, boîte noire belge) est le chantier le plus long et le plus cher du projet : à planifier très tôt, avec un organisme certificateur.
- **Plateformes de livraison** (`A06`) : Chaque plateforme impose un contrat et une validation technique : à lancer dès le début de la phase 2.
- **Avis** (`A14`) : L'invitation à publier sur Google « quand l'avis est bon » (prévue dans la structure) est interdite par les règles de Google et risquée en droit de la consommation. Proposition : inviter tout le monde. À trancher.
- **Hôtels** (`A48`) : Les logiciels d'hôtel à relier sont à choisir.
- **Matériel** (`A51`) : Liste du matériel compatible à établir (imprimantes, terminaux de paiement, écrans de cuisine).
- **Connexions** (`A52`) : Quelles caisses relier en premier (phase 1) : dépend du marché de lancement et des restaurants pilotes.
- **Packs pays** (`A53`) : Tous les taux, seuils et dates sont à faire valider par un comptable ou un juriste de chaque pays avant tout usage réel.
- **Abonnement** (`A54`) : Les forfaits (lesquels, à quel prix) et le prix de chaque app restent à fixer. Une commission sur les paiements n'est pas retenue pour l'instant.

## 11. Annexes

### A. Toutes les apps

| N° | App | Famille | Phase | Pour | Sur | A besoin de |
| --- | --- | --- | --- | --- | --- | --- |
| `A01` | Service | Salle et service | 1 | Gérant, Salle | PC, Tablette, Téléphone | rien |
| `A02` | Plan de salle | Salle et service | 1 | Gérant, Salle | PC, Tablette | rien |
| `A03` | Prise de commande | Salle et service | 1 | Salle | Tablette, Téléphone | Carte |
| `A04` | Addition | Salle et service | 1 | Salle | Tablette, Téléphone, PC | Prise de commande |
| `A05` | Caisse | Salle et service | 2 | Gérant, Salle | Tablette, PC | Addition, Packs pays |
| `A06` | Plateformes de livraison | Salle et service | 2 | Gérant, Salle | Tablette, PC | Carte, Écran cuisine |
| `A07` | Livraison | Salle et service | 3 | Gérant, Salle | Téléphone, PC | Commande en ligne, Équipe, Addition |
| `A08` | Carte QR | Côté clients | 1 | Client du restaurant | Téléphone | Carte |
| `A09` | Commande à table | Côté clients | 1 | Client du restaurant | Téléphone | Carte QR, Écran cuisine |
| `A10` | Paiement à table | Côté clients | 1 | Client du restaurant | Téléphone | Addition |
| `A11` | Réservations | Côté clients | 2 | Client du restaurant, Gérant, Salle | Site public, Téléphone, PC, Tablette | Plan de salle |
| `A12` | Commande en ligne | Côté clients | 2 | Client du restaurant, Gérant, Salle | Site public, Téléphone, PC, Tablette | Carte, Écran cuisine |
| `A13` | Site du restaurant | Côté clients | 3 | Client du restaurant, Gérant | Site public | Carte |
| `A14` | Avis | Côté clients | 2 | Client du restaurant, Gérant | Téléphone, PC | Clients |
| `A15` | Fidélité et cartes cadeaux | Côté clients | 3 | Client du restaurant, Gérant | Téléphone, PC | Clients, Addition |
| `A16` | File d'attente | Côté clients | 2 | Client du restaurant, Salle | Téléphone, Tablette | Plan de salle |
| `A17` | Écran commande prête | Côté clients | 2 | Client du restaurant | Écran | Écran cuisine |
| `A18` | Soirées à thème | Côté clients | 3 | Client du restaurant, Gérant | Site public, Téléphone, PC | Clients |
| `A19` | Écran cuisine | Cuisine | 1 | Cuisine | Écran, Tablette | Prise de commande |
| `A20` | Fiches techniques | Cuisine | 2 | Gérant, Cuisine | PC, Tablette | Carte, Stocks |
| `A21` | Mise en place | Cuisine | 3 | Cuisine | Tablette | Fiches techniques |
| `A22` | Hygiène | Cuisine | 3 | Gérant, Cuisine | Tablette, PC | rien |
| `A23` | Écran du passe | Cuisine | 2 | Cuisine, Salle | Écran | Écran cuisine |
| `A24` | Carte | Carte, stocks et achats | 1 | Gérant | PC, Tablette | rien |
| `A25` | Stocks | Carte, stocks et achats | 2 | Gérant, Cuisine | PC, Tablette | Fiches techniques |
| `A26` | Achats | Carte, stocks et achats | 2 | Gérant | PC | Stocks |
| `A27` | Planning | Équipe | 2 | Gérant, Salle | PC, Téléphone | Équipe |
| `A28` | Pointage | Équipe | 2 | Gérant, Salle, Cuisine | Tablette, Téléphone | Planning |
| `A29` | Équipe | Équipe | 2 | Gérant | PC | rien |
| `A30` | Paie | Équipe | 3 | Gérant, Comptable | PC | Pointage |
| `A31` | Tâches et consignes | Équipe | 2 | Gérant, Salle, Cuisine | Tablette, Téléphone | Équipe |
| `A32` | Annonces | Équipe | 2 | Gérant, Salle, Cuisine | Téléphone, Tablette | Équipe |
| `A33` | Clients | Clients et marketing | 2 | Gérant, Salle | PC, Tablette | rien |
| `A34` | Campagnes | Clients et marketing | 3 | Gérant | PC | Clients |
| `A35` | Événements | Clients et marketing | 3 | Gérant | PC | Clients, Réservations |
| `A36` | Chiffres | Gestion et finance | 2 | Gérant | PC, Téléphone | rien |
| `A37` | Comptabilité | Gestion et finance | 2 | Gérant, Comptable | PC | Caisse, Packs pays |
| `A38` | Factures | Gestion et finance | 2 | Gérant, Comptable | PC | Packs pays |
| `A39` | Dépenses | Gestion et finance | 3 | Gérant | PC | Chiffres |
| `A40` | Brief du jour | Gestion et finance | 2 | Gérant | PC, Téléphone | Chiffres |
| `A41` | Prévisions | Gestion et finance | 3 | Gérant | PC | Chiffres |
| `A42` | Analyse de la carte | Gestion et finance | 2 | Gérant | PC | Chiffres, Carte |
| `A43` | Contrôle | Gestion et finance | 2 | Gérant | PC, Téléphone | Utilisateurs et droits |
| `A44` | Groupe | Gestion et finance | 3 | Gérant | PC | Établissements, Chiffres |
| `A45` | Anti-gaspillage | Gestion et finance | 3 | Gérant, Cuisine | PC, Tablette | Stocks |
| `A46` | Borne de commande | Autres métiers | 3 | Client du restaurant | Borne | Carte, Écran cuisine |
| `A47` | Marques virtuelles | Autres métiers | 3 | Gérant | PC | Commande en ligne, Plateformes de livraison |
| `A48` | Hôtels | Autres métiers | 3 | Client du restaurant, Gérant, Salle | Téléphone, Tablette, PC | Commande à table, Addition |
| `A49` | Établissements | Réglages | 1 | Gérant | PC | rien |
| `A50` | Utilisateurs et droits | Réglages | 1 | Gérant | PC | rien |
| `A51` | Matériel | Réglages | 1 | Gérant | PC | rien |
| `A52` | Connexions | Réglages | 3 | Gérant | PC | rien |
| `A53` | Packs pays | Réglages | 1 | Gérant | PC | rien |
| `A54` | Abonnement | Réglages | 2 | Gérant | PC | rien |
| `A55` | Import | Réglages | 1 | Gérant | PC | Carte |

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
