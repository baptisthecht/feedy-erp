# Fiche projet — Feedy

> Mode 4 « Créer » du guide `unslop/`. Brouillon du 2026-11-13, à valider par le porteur.

- **Sujet** : le logiciel tout-en-un du restaurant (« l'Odoo du restaurateur »). Réservation, carte QR, commande à table, division d'addition, caisse, commande en ligne, écran cuisine, planning, stocks, finance, avis, marketing.
- **Public** : deux publics très différents.
  - **L'équipe du restaurant** (gérant, serveurs, cuisine) : utilise Feedy tous les jours, souvent debout, pressée, avec les mains occupées ou sales, en plein rush.
  - **Les clients du restaurant** : découvrent la carte, réservent, commandent, paient, laissent un avis. Ils ne savent pas que c'est Feedy.
- **Tâche principale** : servir plus vite et mieux, sans ressaisie (une commande passe de la table à la cuisine puis à l'addition sans friction).
- **Type de produit** : surtout un **outil** (back-office, caisse, cuisine), avec des surfaces **vitrine** côté client (site de résa, carte QR) et une vitrine de marque (site marketing Feedy).
- **Les 3 écrans les plus utilisés (pressentis)** : la prise de commande / caisse, l'écran cuisine, la carte QR côté client.
- **Ce qui est propre au sujet** : le service (midi, soir, le « coup de feu »), la table et son numéro, le ticket, le bon de commande, le passe entre cuisine et salle, l'addition, les allergènes, le couvert.
- **Surfaces** :
  - back-office : bureau et tablette ;
  - caisse : tablette tactile, en salle, lumière variable ;
  - écran cuisine : grand écran tactile lu à 2-3 m, chaleur, vapeur, graisse ;
  - côté client : téléphone (carte QR, commande, paiement, résa) et site de résa (mobile et bureau) ;
  - e-mails (confirmation de résa, demande d'avis), tickets imprimés (thermique, noir et blanc), SMS ;
  - site marketing Feedy, connexion, pages d'erreur.

## Question structurante pour le design

Les surfaces côté client (site de résa, carte QR, commande en ligne, e-mails) portent **la marque du restaurant**, pas celle de Feedy. Le système de design doit donc avoir deux couches :
1. **La marque Feedy** : back-office, caisse, cuisine, site marketing.
2. **Un thème par restaurant** : couleurs, police, logo du restaurant appliqués aux surfaces client, avec une trace Feedy discrète (« propulsé par Feedy »).

Cette décision change le travail sur le logo et la palette : la marque Feedy doit être forte, mais elle doit aussi savoir s'effacer.
