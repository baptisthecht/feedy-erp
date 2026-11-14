# Les écrans de Feedy

> On avance un écran à la fois. Chaque écran est dessiné avec le design system (`design/system/`), montré avec ses états, puis validé par Baptist avant de passer au suivant.
> Maquettes : `design/ecrans/`. Structure des apps : `docs/STRUCTURE.md`.

États : **à faire**, **proposé** (dessiné, en attente d'avis), **validé**.

Les écrans téléphone sont validés dans l'ensemble. **Les écrans PC, tablette et cuisine de la phase 1 sont validés eux aussi** (14 nov. 2026, « tout m'a l'air bon »), avec une demande : lier les plats à leurs ingrédients (ajouté à l'écran 14). Baptist garde « 2 ou 3 ajustements » pour le moment où il testera le tout, une fois tous les écrans faits.

## Où en est le code

Les écrans de la phase 1 sont codés et branchés sur le vrai serveur (14 nov. 2026) : `apps/staff` pour l'équipe, `apps/public` pour les clients. Ils suivent les maquettes ci-dessous ; les écarts sont listés dans `docs/DECISIONS.md`. Baptist ne les a pas encore vus.

## Phase 1 : la commande à table

L'ordre suit le parcours : le client d'abord, puis la salle, la cuisine, et enfin ce que le gérant prépare en amont.

| N° | Écran | App | Pour | Appareil | État |
| --- | --- | --- | --- | --- | --- |
| 1 | La carte | Carte QR | Client | Téléphone | **validé** (14 nov. 2026) |
| 1 bis | Les compléments de la carte : filtres, recherche, langue | Carte QR | Client | Téléphone | **validé** (14 nov. 2026) |
| 2 | La fiche d'un plat | Carte QR | Client | Téléphone | **validé** (14 nov. 2026) |
| 3 | Ma commande (le panier de la table) | Commande à table | Client | Téléphone | **validé** (14 nov. 2026) |
| 4 | Commande envoyée et suivi | Commande à table | Client | Téléphone | **validé** (14 nov. 2026) |
| 5 | L'addition et son partage | Paiement à table | Client | Téléphone | **validé** (14 nov. 2026) |
| 6 | Le paiement | Paiement à table | Client | Téléphone | **validé** (14 nov. 2026) |
| 7 | Le reçu | Paiement à table | Client | Téléphone | **validé** (14 nov. 2026) |
| 8 | Le service en cours | Service | Salle, gérant | PC, téléphone | téléphone : **validé** (14 nov. 2026) ; PC : **validé** (14 nov. 2026) |
| 9 | Le plan de salle | Plan de salle | Salle, gérant | PC, tablette | **validé** (14 nov. 2026) |
| 10 | La prise de commande | Prise de commande | Salle | Tablette, téléphone | téléphone : **validé** (14 nov. 2026) ; tablette : **validé** (14 nov. 2026) |
| 11 | L'addition côté salle | Addition | Salle | Tablette, téléphone | téléphone : **validé** (14 nov. 2026) ; tablette : **validé** (14 nov. 2026) |
| 12 | Les bons en cuisine | Écran cuisine | Cuisine | Écran | **validé** (14 nov. 2026) |
| 13 | La liste des plats | Carte | Gérant | PC | **validé** (14 nov. 2026) |
| 14 | La fiche d'un plat à modifier | Carte | Gérant | PC | **validé** (14 nov. 2026) |
| 15 | L'import de la carte | Import | Gérant | PC | **validé** (14 nov. 2026) |
| 16 | L'établissement | Établissements | Gérant | PC | **validé** (14 nov. 2026) |
| 17 | L'équipe et ses droits | Utilisateurs et droits | Gérant | PC | **validé** (14 nov. 2026) |
| 18 | Le matériel | Matériel | Gérant | PC | **validé** (14 nov. 2026) |
| 19 | Le pays et ses règles | Packs pays | Gérant | PC | **validé** (14 nov. 2026) |
| 20 | La connexion | (socle) | Tous | Tous | téléphone : **validé** (14 nov. 2026) ; PC : **validé** (14 nov. 2026) |
| 21 | Un ingrédient en rupture : alerte à l'équipe, réactivation avec un message, message sur la carte | Carte, Service, Carte QR | Équipe, client | Téléphone | **proposé** (14 nov. 2026) |

## Réglages du restaurant relevés en dessinant

Ce que chaque restaurant pourra activer ou non. À reprendre dans l'écran des réglages.

- **Commande à table** : afficher le temps estimé de préparation ; afficher le suivi plat par plat (décidé le 14 nov. 2026, écran 4).
- **Paiement à table** : **le pourboire choisi d'avance est réglé par le restaurateur** (aucun, ou un des pourcentages ; décidé le 14 nov. 2026, écran 6). Proposés, à confirmer : proposer ou non un pourboire et à quels pourcentages ; moyens de paiement acceptés ; partage d'office des articles « pour la table ».
- **Carte QR** (décidé le 14 nov. 2026, écran 21) : un plat indisponible est **masqué ou affiché en gris, au choix du restaurateur**.
- **Service** (proposé, à confirmer) : montrer ou non l'encaissé du jour aux serveurs.
- **Addition** (proposé, à confirmer) : liste des raisons de remise ; qui a le droit d'en accorder.
- **Cuisine** (proposé, à confirmer, écran 12) : le temps visé pour sortir un bon, au-delà duquel il passe « en retard » ; les postes (chaud, froid, bar…) et ce que chaque écran affiche.
- **Carte** (proposé, à confirmer, écran 14) : trois prix par plat (sur place, à emporter, en livraison) ; le poste de cuisine de chaque plat.
- **Apparence** (écran 16) : une teinte pour les clients, une teinte pour l'équipe, parmi les douze ; le logo, ou à défaut les initiales.
- **Droits** (proposé, à confirmer, écran 17) : réglés par rôle (gérant, responsable de salle, serveur, cuisine, comptable), pas personne par personne.

Ces réglages sont rassemblés dans les écrans 16 (établissement) et 17 (équipe et droits).

## Artefacts à ouvrir sur téléphone

Chaque écran côté client est aussi publié en artefact privé : l'écran remplit le téléphone, avec un bandeau en haut pour changer d'état.
Ils sont générés par `artefact()` dans `design/ecrans/_outil.py` (dossier `design/ecrans/artefacts/`). Pour mettre à jour : relancer le script de l'écran, puis republier le même `index.html`.

| Écran | Pour | Lien |
| --- | --- | --- |
| 1. La carte | Client | https://claude.ai/artifact/JfwEfkPBLJga8VKBjwhDxh |
| 1 bis. Filtres, recherche, langue | Client | https://claude.ai/artifact/6jh76uKiBA2ouRvXo6he46 |
| 2. La fiche d'un plat | Client | https://claude.ai/artifact/EpiFGcK65UpHm3QMmaT4Tw |
| 3. Ma commande | Client | https://claude.ai/artifact/755Ayf8okg45t5Xw51TwcS |
| 4. Commande envoyée et suivi | Client | https://claude.ai/artifact/MXRLp132b7TvsXVzm6YwCK |
| 5. L'addition et son partage | Client | https://claude.ai/artifact/4Ldozg3VVtekSyfdZHTmxW |
| 6. Le paiement | Client | https://claude.ai/artifact/DkEUNb8ueFkSTke3R3AUS8 |
| 7. Le reçu | Client | https://claude.ai/artifact/AsXwNfPUWaaWC1jDrfMk2F |
| 8. Le service en cours | Salle | https://claude.ai/artifact/1UXGZQvtRqpP38q82KBuPo |
| 10. La prise de commande | Salle | https://claude.ai/artifact/QshLMAanUEFSjvP3Gfr5Hq |
| 11. L'addition côté salle | Salle | https://claude.ai/artifact/5oeReGAuF6jBwiJaDEqZYB |
| 20. La connexion | Équipe | https://claude.ai/artifact/EDU4DWV9U1YzxsVujm5j2w |
| 21. Un ingrédient en rupture, côté équipe | Équipe | https://claude.ai/artifact/9TNTNPmFL1SN44YBm1t1vN |
| 21. Le message de remplacement sur la carte | Client | https://claude.ai/artifact/XsptCc79jnVufDh9dYAFpU |

## Artefacts des grands écrans (PC, tablette, cuisine)

L'écran est dessiné à sa largeur réelle (1280 px, ou 1024 px pour la tablette) et réduit pour tenir dans la fenêtre. Sur téléphone, le tourner à l'horizontale.
Ils sont générés par `artefact_large()` dans `design/ecrans/_outil.py`.

| Écran | Appareil | Lien |
| --- | --- | --- |
| 8. Le service en cours | PC | https://claude.ai/artifact/8bgTSAkap7y2sY6dpLzSBF |
| 9. Le plan de salle | PC | https://claude.ai/artifact/JvNVRqDRx7xN4kQRgm8AMU |
| 10. La prise de commande | Tablette | https://claude.ai/artifact/8s6Lpn9t224GUW3p5ZiPvK |
| 11. L'addition côté salle | Tablette | https://claude.ai/artifact/3QCQZDgTY2gKXQvj434RT4 |
| 12. Les bons en cuisine | Écran de cuisine | https://claude.ai/artifact/AU6hyymdz4a8HDnJZpRk1e |
| 13. La liste des plats | PC | https://claude.ai/artifact/3z5v7gEFwWuanJa89ZfLas |
| 14. La fiche d'un plat à modifier | PC | https://claude.ai/artifact/GKW1Ceq7QaHM5Qj5CfmKRX |
| 15. L'import de la carte | PC | https://claude.ai/artifact/Vwi5bZAfhbyd9G8NvudVrT |
| 16. L'établissement | PC | https://claude.ai/artifact/5yei4LgCDNihvzMxgcysP2 |
| 17. L'équipe et ses droits | PC | https://claude.ai/artifact/Kt7xSUo6L8ni8uh3azkYSP |
| 18. Le matériel | PC | https://claude.ai/artifact/2BfSeJSRACVF5csKBHTcjC |
| 19. Le pays et ses règles | PC | https://claude.ai/artifact/F6CE7Fwb1bno3WX4rhV4MZ |
| 20. La connexion | PC | https://claude.ai/artifact/HATShBqywnbq43vjs6NT8E |

## Phases 2 et 3

À lister quand la phase 1 sera dessinée.
