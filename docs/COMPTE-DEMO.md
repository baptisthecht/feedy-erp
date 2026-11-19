# Compte de démonstration (développement, sur cette machine seulement)

Créé le 14 nov. 2026 et rempli de données dans toutes les apps. Il ne vit que dans la base locale.

## Équipe

- Adresse : http://192.168.10.230:5173 depuis un téléphone du même Wi-Fi, http://localhost:5173 sur le Mac
- E-mail : `resto-1794691737@exemple.test`
- Mot de passe : `demonstration-feedy`
- Rôle : gérante (Inès Laurent), restaurant « Le Comptoir des Halles ». Le compte a deux autres établissements (Sablon, Châtelain) pour l'écran Groupe ; on en change dans Réglages, onglet Compte.
- Dix employés ont aussi un compte, avec le même mot de passe (leurs e-mails sont dans l'écran Équipe) : pratique pour voir l'app avec un rôle de serveur ou de cuisine.

## Pages des clients

- Table 7 : http://192.168.10.230:5174/t/YJAwpTUS4f_MOB0y
- Table 12 : http://192.168.10.230:5174/t/f8GUAfay1-FkhGIL
- Commande en ligne : http://192.168.10.230:5174/c/SSkGztJhvlY
- Site du restaurant : http://192.168.10.230:5174/site/comptoir-des-halles-5jo9
- Soirées en vente : http://192.168.10.230:5174/soirees/XmrFSVR12vfu , http://192.168.10.230:5174/soirees/D6eQICC-Z7y7
- Bornes : http://192.168.10.230:5174/borne/UEXZY-27UB2-YM5R2-4YJKC (entrée), http://192.168.10.230:5174/borne/43QKF-W3DYM-JDYNY-5NYH2 (comptoir), http://192.168.10.230:5174/borne/TJPPV-FQW9W-5KEAW-G3VBG (terrasse, hors service exprès)
- Chambres d'hôtel : http://192.168.10.230:5174/hotel/rPux1qpxdtC4HeE1 (101, Marc Janssens), http://192.168.10.230:5174/hotel/d-L67JWFdzBYFIjs (102, Éloïse de Vries)
- Suivi d'une livraison : http://192.168.10.230:5174/livraison/651XrNcBGhS8SQWvGdsvRQ , http://192.168.10.230:5174/livraison/Q_zf3zgjk0r3yF9qlUl49A
- Réservation et file d'attente : leurs adresses se copient depuis l'écran Réservations.

Sur le Mac, remplacez `192.168.10.230` par `localhost`.

## Pour que ces adresses marchent depuis un téléphone

Même Wi-Fi que le Mac. `192.168.10.230` est l’adresse du Mac le 19 nov. 2026 ; elle peut changer (`ipconfig getifaddr en0`). Les serveurs doivent être lancés ainsi, un par terminal :

- `URL_PUBLIC=http://192.168.10.230:5174 URL_EQUIPE=http://192.168.10.230:5173 pnpm dev`
- `pnpm --filter @feedy/staff dev --host`
- `DEV_ORIGINS=192.168.10.230 pnpm --filter @feedy/public dev`

## Refaire un compte plein

- `node apps/api/scripts/demo.mjs` crée le restaurant et affiche son e-mail.
- `node apps/api/scripts/demo-complet.mjs <e-mail>` remplit toutes les apps (lots dans `apps/api/scripts/demo/`). Sur un compte déjà rempli, il crée des doublons.

## Ce que les données ne peuvent pas montrer

L'historique des ventes (256 additions sur 47 jours) est antidaté directement dans la base, pour que Chiffres, Contrôle, Analyse de la carte et Brief aient plusieurs semaines. Les tickets de caisse, eux, sont tous d'aujourd'hui. Les avis n'arrivent qu'après le passage du serveur (toutes les quinze minutes).

Le serveur refuse de créer dans le passé : pas de réservations d'hier ni de réservation « absente », pas de relevés d'hygiène des jours précédents, liste de mise en place vide aujourd'hui (celle de J+7 est remplie).

## Anciens comptes

Même mot de passe, à moitié remplis, gardés seulement parce qu'ils existent : `verif-1794684292@exemple.test`, `demo-1794690060@exemple.test`, `feedy-1794691441@exemple.test`.
