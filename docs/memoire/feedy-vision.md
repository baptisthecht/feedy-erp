---
name: feedy-vision
description: "Feedy product vision — all-in-one restaurant software (\"Odoo du restaurateur\"), market, risks and go-to-market stance agreed on 2026-11-13"
metadata:
  node_type: memory
  type: project
  originSessionId: 212aa084-31a6-4c03-997b-d3466133762f
  modified: 2026-11-13T22:12:54.612Z
---

Feedy = logiciel web tout-en-un pour restaurateurs ("Odoo du restaurateur") : site de réservation, carte QR, commande à table, division d'addition, caisse, commande en ligne (livraison/emporter), écran cuisine (étapes de préparation), planning employés, stocks, finance, marketing, avis post-visite, etc.

Positionnement agréé (2026-11-13) :
- L'atout n'est pas le nombre de modules mais le modèle de données unique (vente → recette → stock → coût matière → marge → achats/planning).
- Concevoir le socle pour le tout, mais livrer d'abord un module d'accroche (ex. carte QR + commande à table + paiement/split + écran cuisine), s'intégrer aux caisses existantes avant de les remplacer.
- Caisse = module le plus dur : NF525 (FR), SCE/boîte noire FDM (BE), offline-first, matériel (imprimantes ESC/POS, TPE, KDS).
- E-invoicing : Peppol B2B obligatoire en BE depuis 01/2026 ; réforme FR 2026-2027.
- Concurrents par module : Lightspeed, Zelty, L'Addition, Tiller (caisse) ; Zenchef, TheFork (résa) ; Sunday, Obypay (QR/paiement) ; Skello, Combo (planning) ; Innovorder.
- Questions encore ouvertes : marché prioritaire (FR/BE), taille d'équipe, restaurants pilotes, cible (indépendants/chaînes/dark kitchens).

**Why:** l'utilisateur a validé cette lecture ; "le plus complet au monde" d'emblée = piège de périmètre.
**How to apply:** proposer des étapes qui renforcent le socle commun et un MVP ciblé. Architecture : voir [[feedy-architecture]]. Première phase de travail : [[feedy-design-phase]].

Décidé le 2026-11-14 (réponses de l'utilisateur sur le cahier des charges) : **pays de lancement = Belgique**, la France suit ; **prix = forfaits ou apps choisies une à une**, les deux ; la commande d'un client depuis son téléphone part directement en cuisine ou après validation, **au choix du restaurant** ; paiement : il penche pour **un seul prestataire choisi par Feedy**, pas encore confirmé ni choisi.

Décidé le 2026-11-14 (suite) : **paiement = Stripe par défaut** ; **à étudier pour la v2 : se brancher sur les contrats que les restaurants ont déjà avec leur banque** (il a demandé de le noter). Objectifs fixés par lui : **disponibilité 99,999 %, rapidité 0,5 s**. Règle produit : **les allergènes sont portés par les ingrédients** (ceux d'un plat se calculent seuls) ; un ingrédient en rupture **désactive d'office** les plats concernés, **toute l'équipe est prévenue** (« XX en rupture, YY désactivé »), et un plat se **réactive en écrivant un message affiché sur la carte** (« le cheddar est remplacé par de l'emmental aujourd'hui »).
