-- La double vérification à la connexion (exigence G-45) : un code à six chiffres donné par une appli d'authentification.
ALTER TABLE utilisateurs ADD COLUMN totp_secret text, ADD COLUMN totp_actif boolean NOT NULL DEFAULT false, ADD COLUMN totp_dernier bigint;
