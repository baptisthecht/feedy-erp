-- Piloter le restaurant : Chiffres (A36), Brief du jour (A40), Analyse de la carte (A42), Contrôle (A43).
-- Ces apps lisent ce qui existe déjà (commandes, lignes, paiements, remises, journal). Elles n'ajoutent que deux index de lecture et les briefs écrits.

-- Les chiffres d'une période : les commandes ouvertes entre deux instants.
CREATE INDEX commandes_periode ON commandes (etablissement_id, ouverte_le);
-- Le Contrôle relit les actions sensibles d'un établissement.
CREATE INDEX journal_actions ON journal (etablissement_id, action);

-- Les briefs écrits : on les relit dans Feedy, et un brief du même jour ne part pas deux fois tout seul.
CREATE TABLE gestion_briefs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  jour              date NOT NULL,                 -- le jour du restaurant, dans son fuseau
  sorte             text NOT NULL CHECK (sorte IN ('matin', 'soir')),
  sujet             text NOT NULL,
  corps             text NOT NULL,
  lignes            jsonb NOT NULL DEFAULT '[]',   -- chaque ligne et l'écran où agir
  destinataires     text[] NOT NULL DEFAULT '{}',
  automatique       boolean NOT NULL DEFAULT false,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (etablissement_id, jour, sorte),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
ALTER TABLE gestion_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE gestion_briefs FORCE ROW LEVEL SECURITY;
CREATE POLICY separation ON gestion_briefs USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant());
GRANT SELECT, INSERT, UPDATE, DELETE ON gestion_briefs TO feedy_app;

-- L'envoi à heure fixe doit savoir quels établissements ont le Brief du jour. Il n'obtient que des identifiants.
CREATE FUNCTION gestion_briefs_a_preparer()
RETURNS TABLE (compte_id uuid, etablissement_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT a.compte_id, a.etablissement_id FROM apps_actives a WHERE a.app = 'brief-du-jour' $$;
REVOKE ALL ON FUNCTION gestion_briefs_a_preparer() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gestion_briefs_a_preparer() TO feedy_app;
