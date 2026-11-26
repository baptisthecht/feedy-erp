---
name: feedy-structure
description: Feedy product structure (validated 2026-11-14) — the list of apps grouped in families and phases, where it lives and how the user wants to proceed screen by screen
metadata:
  type: project
---

Le 2026-11-14, l'utilisateur a demandé de lister tout ce que Feedy propose pour structurer les apps, **avant** de dessiner les écrans ; une fois la structure validée, on fait **chaque écran un par un**.

Structure **validée le 2026-11-14**, puis étendue le même jour (« ajoute tout ») : **55 apps dans 9 familles** (Salle et service, Côté clients, Cuisine, Carte/stocks/achats, Équipe, Clients et marketing, Gestion et finance, Autres métiers, Réglages), 8 moteurs communs, 3 phases (1 = commande à table, 14 apps ; 2 = tout le restaurant, 24 ; 3 = aller plus loin, 17).

Source : `docs/outils/structure.py` (données + générateur). Sorties : `docs/STRUCTURE.md` et `design/structure.html` (page filtrable par phase et par personne).

Écrans : liste ordonnée des 20 écrans de la phase 1 dans `docs/ECRANS.md` (états : à faire, proposé, validé). Maquettes dans `design/ecrans/` : un script `NN-nom.py` par écran qui génère `NN-nom.html` via `_outil.py`, téléphones montrés avec leurs états. Au 2026-11-14 : **tous les écrans téléphone de la phase 1 sont validés** (1, 1 bis, 2 à 8, 10, 11, 20), avec « 2 ou 3 ajustements » qu'il donnera quand il testera le tout à la fin : ne pas les lui redemander avant. Le même jour (« Oui, PC et tablette »), **tous les écrans PC, tablette et cuisine de la phase 1 ont été dessinés et publiés en artefacts** (8, 9, 10, 11, 12, 13 à 19, 20), **validés le 2026-11-14** (« tout m'a l'air bon »). Les 20 écrans de la phase 1 sont donc tous validés. Demande faite à cette occasion : **lier chaque plat à ses ingrédients**, pour que les stocks agissent sur la carte (rupture de pain à burger : tous les burgers indisponibles) ; ajouté à l'écran 14, aux apps Carte et Stocks et au moteur Stock.

**Cahier des charges** demandé le 2026-11-14 : `docs/CAHIER-DES-CHARGES.md`, généré par `docs/outils/cahier.py` à partir de `structure.py` (55 apps numérotées A01 à A55, fonctions F, règles R, critères C). Toute modification se fait dans `cahier.py`, puis on régénère. Demandes faites sur ces écrans : la photo de la fiche d'un plat se replie en petit carré à côté du titre au défilement (composant `fd-fiche`), et le pourboire choisi d'avance est un réglage du restaurateur. L'état à jour est toujours dans `docs/ECRANS.md`.

Il regarde les écrans **sur son iPhone, à distance** : chaque écran côté client doit aussi être publié en artefact (fonction `artefact()` de `design/ecrans/_outil.py`, liens dans `docs/ECRANS.md`). Le faire d'office pour tout nouvel écran, y compris les grands (`artefact_large()`).

Principe donné le 2026-11-14 : quand un choix d'écran dépend du restaurant (afficher le temps estimé, le suivi plat par plat), ce n'est pas à trancher une fois pour toutes, c'est un **réglage du restaurant**. Les noter dans `docs/ECRANS.md`, section « Réglages du restaurant relevés en dessinant ».

**Why:** il veut une vue complète du produit pour décider de l'ordre des écrans, à la manière des apps d'Odoo.
**How to apply:** toute modification de la liste se fait dans `structure.py`, puis on régénère. Ne pas dessiner d'écran tant que la structure n'est pas validée ; ensuite avancer un écran à la fois et le faire valider. Voir [[feedy-architecture]] et [[feedy-design-system]].
