-- La Comptabilité (A37) : les comptes réglables par le restaurant, et les mois clôturés.
-- Feedy prépare les écritures de vente ; il n'est pas un logiciel de comptabilité (règle A37-R1).

-- Un compte choisi par le restaurant à la place de celui proposé par défaut. La clé dit ce qu'il remplace :
-- « vente », « vente:Entrées », « vente:Entrées:120 » (famille de produits et taux en dixièmes de pour cent : 12 % s'écrit 120), « tva », « tva:120 », « paiement », « paiement:carte », « pourboire », « attente ».
CREATE TABLE compta_comptes (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  cle               text NOT NULL,
  numero            text NOT NULL CHECK (numero ~ '^[0-9]{3,10}$'),
  libelle           text NOT NULL,
  PRIMARY KEY (etablissement_id, cle),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Un mois clôturé : l'export du mois, figé tel qu'il était. Jamais modifié, jamais recalculé (règle A37-R2).
CREATE TABLE compta_clotures (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  mois              text NOT NULL CHECK (mois ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  donnees           jsonb NOT NULL,
  empreinte         text NOT NULL,                 -- SHA-256 des données : prouve qu'elles n'ont pas bougé
  clos_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  UNIQUE (etablissement_id, mois),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['compta_comptes','compta_clotures'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON compta_comptes TO feedy_app;
GRANT SELECT, INSERT ON compta_clotures TO feedy_app;      -- ni modification ni suppression (règle A37-R2)
