-- Les Factures (A38) : numérotation continue, jamais de modification, correction par un avoir.

-- Le dernier numéro donné, par établissement et par année. Verrouillé le temps de numéroter : pas de trou, pas de doublon.
CREATE TABLE facture_compteurs (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  annee             integer NOT NULL,
  dernier           integer NOT NULL DEFAULT 0,
  PRIMARY KEY (etablissement_id, annee),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE factures (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  numero            text NOT NULL,                 -- « 2026-0001 »
  sorte             text NOT NULL CHECK (sorte IN ('facture', 'avoir')),
  commande_id       uuid,                          -- l'addition d'origine
  corrige           uuid,                          -- pour un avoir : la facture qu'il annule
  -- tout ce qui suit est figé à l'émission : une facture émise ne se modifie pas
  vendeur           jsonb NOT NULL,
  client            jsonb NOT NULL,                -- nom, adresse, numéro de TVA, e-mail
  lignes            jsonb NOT NULL,                -- libellé, quantité, prix unitaire TTC, taux
  tva               jsonb NOT NULL,                -- par taux : hors taxes, TVA, toutes taxes comprises
  total_ttc         integer NOT NULL,
  total_ht          integer NOT NULL,
  mentions          text NOT NULL DEFAULT '',
  raison            text,                          -- pour un avoir
  emise_le          timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, numero),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id)
);
CREATE INDEX factures_commande ON factures (commande_id);
-- Ce qui arrive à une facture après son émission s'ajoute ici, sans toucher à la facture : envoi, paiement, relance.
CREATE TABLE facture_suivi (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id   uuid NOT NULL,
  facture_id  uuid NOT NULL,
  sorte       text NOT NULL CHECK (sorte IN ('envoyee', 'payee', 'relance')),
  montant     integer,
  detail      text,
  le          timestamptz NOT NULL DEFAULT now(),
  par         uuid,
  FOREIGN KEY (compte_id, facture_id) REFERENCES factures(compte_id, id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['facture_compteurs','factures','facture_suivi'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON facture_compteurs TO feedy_app;
GRANT SELECT, INSERT ON factures, facture_suivi TO feedy_app;      -- ni modification ni suppression (règle A38-R1)
