-- Compléments de la Carte : disponibilité selon l'heure et le jour, traductions, fichiers (photos).

-- Quand le plat est proposé : {"jours":[1,2,3,4,5],"de":"12:00","a":"14:30"} (1 = lundi). Vide = toujours.
ALTER TABLE carte_plats ADD COLUMN disponibilite jsonb;

CREATE TABLE carte_traductions (
  compte_id    uuid NOT NULL REFERENCES comptes(id),
  sorte        text NOT NULL CHECK (sorte IN ('plat', 'categorie')),
  objet_id     uuid NOT NULL,
  langue       text NOT NULL,
  nom          text NOT NULL,
  description  text NOT NULL DEFAULT '',
  PRIMARY KEY (objet_id, langue)
);
-- Les fichiers déposés (socle S-07) : pour l'instant les photos des plats.
CREATE TABLE fichiers (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL REFERENCES comptes(id),
  etablissement_id  uuid,
  type              text NOT NULL,          -- image/jpeg, image/png, image/webp
  taille            integer NOT NULL,
  chemin            text NOT NULL,
  par               uuid,
  cree_le           timestamptz NOT NULL DEFAULT now()
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['carte_traductions','fichiers'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO feedy_app', t);
  END LOOP;
END $$;
-- Une photo de plat est publique : cette fonction donne où elle est rangée, et rien d'autre.
CREATE FUNCTION fichier_public(p_id uuid) RETURNS TABLE (type text, chemin text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT f.type, f.chemin FROM fichiers f WHERE f.id = p_id $$;
REVOKE ALL ON FUNCTION fichier_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fichier_public(uuid) TO feedy_app;
