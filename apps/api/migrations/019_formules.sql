-- Menus et formules (A24-F3) : ce que le restaurant vend à prix fixe, « entrée + plat, 22 € ».
-- Une formule a des étapes ; chaque étape propose des plats de la carte au choix, avec un supplément facultatif.
-- Commandée, elle donne une ligne par plat choisi (commande_lignes) : le prix de la formule est réparti sur ces lignes.

CREATE TABLE carte_formules (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  description       text NOT NULL DEFAULT '',
  -- prix toutes taxes comprises, en centimes ; à emporter et en livraison reprennent le prix sur place quand ils sont vides
  prix_sur_place    integer NOT NULL CHECK (prix_sur_place >= 0),
  prix_emporter     integer CHECK (prix_emporter >= 0),
  prix_livraison    integer CHECK (prix_livraison >= 0),
  en_vente          boolean NOT NULL DEFAULT true,
  disponibilite     jsonb,                -- comme un plat : {"jours":[1,2,3,4,5],"de":"12:00","a":"14:30"}
  ordre             integer NOT NULL DEFAULT 0,
  supprime_le       timestamptz,          -- à la Corbeille
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX carte_formules_etablissement ON carte_formules (etablissement_id) WHERE supprime_le IS NULL;
CREATE TABLE carte_formule_etapes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id   uuid NOT NULL,
  formule_id  uuid NOT NULL,
  nom         text NOT NULL,
  choix       integer NOT NULL DEFAULT 1 CHECK (choix >= 1),   -- combien de plats le client choisit à cette étape
  ordre       integer NOT NULL DEFAULT 0,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, formule_id) REFERENCES carte_formules(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE carte_formule_choix (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id   uuid NOT NULL,
  etape_id    uuid NOT NULL,
  plat_id     uuid NOT NULL,
  supplement  integer NOT NULL DEFAULT 0 CHECK (supplement >= 0),   -- « entrecôte : + 4,00 € »
  ordre       integer NOT NULL DEFAULT 0,
  UNIQUE (etape_id, plat_id),
  FOREIGN KEY (compte_id, etape_id) REFERENCES carte_formule_etapes(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, plat_id) REFERENCES carte_plats(compte_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['carte_formules','carte_formule_etapes','carte_formule_choix'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO feedy_app', t);
  END LOOP;
END $$;

-- Les lignes d'une formule commandée : toutes facultatives, les lignes ordinaires n'y touchent pas.
ALTER TABLE commande_lignes ADD COLUMN formule_commandee_id uuid;   -- relie les lignes d'une même formule commandée
ALTER TABLE commande_lignes ADD COLUMN formule_id uuid;             -- la formule de la carte
ALTER TABLE commande_lignes ADD COLUMN formule_nom text;            -- son nom, recopié au moment de la commande
ALTER TABLE commande_lignes ADD COLUMN formule_etape text;          -- l'étape de ce plat : « Entrée », « Plat »
CREATE INDEX commande_lignes_formule ON commande_lignes (formule_commandee_id) WHERE formule_commandee_id IS NOT NULL;
