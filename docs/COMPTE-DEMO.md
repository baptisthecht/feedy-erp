# Compte de démonstration (développement, sur cette machine seulement)

Créé le 14 nov. 2026 et rempli de données dans toutes les apps. Il ne vit que dans la base locale.

## Équipe

- Adresse : http://192.168.0.29:5173 depuis un téléphone du même Wi-Fi, http://localhost:5173 sur le Mac
- E-mail : `demo-1794690060@exemple.test`
- Mot de passe : `demonstration-feedy`
- Rôle : gérante (Inès Laurent), restaurant « Le Comptoir des Halles ». Le compte a deux autres établissements (Sablon, Ixelles) pour l'écran Groupe.

## Pages des clients

- Table 7 : http://192.168.0.29:5174/t/50GDWDTkjycAT2a6
- Table 12 : http://192.168.0.29:5174/t/h23ykI6cujtzDXYC
- Commande en ligne : http://192.168.0.29:5174/c/3GycrXSxftM
- Site du restaurant : http://192.168.0.29:5174/site/comptoir-des-halles-4s0z
- Bornes : http://192.168.0.29:5174/borne/45AMJ-N3JJW-TZ4GV-QAX8G , http://192.168.0.29:5174/borne/AQ8DB-HLYDR-W7QKL-WKNEC , http://192.168.0.29:5174/borne/NRKWH-L93C4-4NJ5M-5UUAJ (l'une des trois est hors service, exprès)
- Chambres d'hôtel : http://192.168.0.29:5174/hotel/lB0MPn6gmiJ5l0bm , http://192.168.0.29:5174/hotel/oNiEJmpLGB5eLQXy , http://192.168.0.29:5174/hotel/ofeg8Kw6IUcHp_r5
- Soirées, réservation, file d'attente : leurs adresses se copient depuis les écrans de l'équipe (Soirées, Réservations).

Sur le Mac, remplacez `192.168.0.29` par `localhost`.

## Pour que ces adresses marchent depuis un téléphone

Même Wi-Fi que le Mac. `192.168.0.29` est l'adresse du Mac aujourd'hui ; elle peut changer (`ipconfig getifaddr en0`). Les serveurs doivent être lancés ainsi, un par terminal :

- `URL_PUBLIC=http://192.168.0.29:5174 URL_EQUIPE=http://192.168.0.29:5173 pnpm dev`
- `pnpm --filter @feedy/staff dev --host`
- `DEV_ORIGINS=192.168.0.29 pnpm --filter @feedy/public dev`

## Refaire un compte plein

- `node apps/api/scripts/demo.mjs` crée le restaurant et affiche son e-mail.
- `node apps/api/scripts/demo-complet.mjs <e-mail>` remplit toutes les apps (lots dans `apps/api/scripts/demo/`). Sur un compte déjà rempli, il crée des doublons.

## Ce que les données ne peuvent pas montrer

Le serveur refuse de créer dans le passé : pas de réservations d'hier ni de réservation « absente », pas de relevés d'hygiène des jours précédents, pas de prévisions chiffrées (il faut quatre semaines de ventes), liste de mise en place vide aujourd'hui (celle de J+7 est remplie).

## Ancien compte

`verif-1794684292@exemple.test` (même mot de passe) : le compte des premiers essais, à moitié rempli.
