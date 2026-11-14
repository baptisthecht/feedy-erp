-- Réglages : coordonnées de l'établissement (pour les tickets), matériel (A51) et file d'impression.

ALTER TABLE etablissements
  ADD COLUMN adresse text, ADD COLUMN code_postal text, ADD COLUMN ville text, ADD COLUMN telephone text, ADD COLUMN email text,
  ADD COLUMN numero_entreprise text;            -- numéro d'entreprise (Belgique) ou SIRET (France), obligatoire sur les tickets

CREATE TABLE appareils (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,              -- donné par le gérant : « Imprimante de la cuisine »
  sorte             text NOT NULL CHECK (sorte IN ('imprimante', 'ecran-cuisine', 'tablette', 'telephone', 'terminal')),
  usage             text CHECK (usage IN ('tickets', 'bons-cuisine', 'bons-bar')),   -- pour une imprimante : ce qui s'y imprime
  postes            text[] NOT NULL DEFAULT '{}',                                    -- les postes de cuisine servis ; vide = tous
  adresse           text,
  jeton             text NOT NULL UNIQUE,       -- ce que l'appareil présente pour venir chercher son travail
  vu_le             timestamptz,
  supprime_le       timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX appareils_nom ON appareils (etablissement_id, nom) WHERE supprime_le IS NULL;
CREATE TABLE impressions (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id    uuid NOT NULL,
  appareil_id  uuid NOT NULL,
  sorte        text NOT NULL,                   -- essai, bon, ticket
  contenu      text NOT NULL,                   -- le texte, mis en page pour 42 caractères de large
  cree_le      timestamptz NOT NULL DEFAULT now(),
  imprime_le   timestamptz,
  FOREIGN KEY (compte_id, appareil_id) REFERENCES appareils(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX impressions_attente ON impressions (appareil_id, id) WHERE imprime_le IS NULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['appareils','impressions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO feedy_app', t);
  END LOOP;
END $$;

-- Une imprimante n'a pas de compte : elle se présente avec son jeton.
CREATE FUNCTION appareil_du_jeton(p_jeton text) RETURNS TABLE (compte_id uuid, appareil_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT a.compte_id, a.id FROM appareils a WHERE a.jeton = p_jeton AND a.supprime_le IS NULL $$;
REVOKE ALL ON FUNCTION appareil_du_jeton(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION appareil_du_jeton(text) TO feedy_app;
