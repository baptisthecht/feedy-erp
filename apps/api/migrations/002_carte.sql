-- L'app Carte (A24) : catégories, ingrédients, plats, options, et les ruptures.
-- Les allergènes sont portés par les ingrédients ; ceux d'un plat se calculent.

CREATE TABLE carte_categories (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  ordre             integer NOT NULL DEFAULT 0,
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, nom),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE carte_ingredients (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  allergenes        text[] NOT NULL DEFAULT '{}',
  en_rupture        boolean NOT NULL DEFAULT false,
  rupture_le        timestamptz,
  rupture_par       uuid,                 -- le membre qui l'a signalée
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, nom),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE carte_plats (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  categorie_id      uuid,
  nom               text NOT NULL,
  description       text NOT NULL DEFAULT '',
  -- prix toutes taxes comprises, en centimes ; à emporter et en livraison reprennent le prix sur place quand ils sont vides
  prix_sur_place    integer NOT NULL CHECK (prix_sur_place >= 0),
  prix_emporter     integer CHECK (prix_emporter >= 0),
  prix_livraison    integer CHECK (prix_livraison >= 0),
  famille_tva       text NOT NULL DEFAULT 'plat' CHECK (famille_tva IN ('plat', 'boisson', 'alcool')),
  poste             text,
  photo             text,
  en_vente          boolean NOT NULL DEFAULT true,
  epuise_le         date,                 -- « épuisé aujourd'hui » : vaut pour ce jour-là seulement
  ordre             integer NOT NULL DEFAULT 0,
  supprime_le       timestamptz,          -- à la Corbeille : jamais effacé pour de bon s'il a été vendu
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, categorie_id) REFERENCES carte_categories(compte_id, id)
);
CREATE INDEX carte_plats_etablissement ON carte_plats (etablissement_id) WHERE supprime_le IS NULL;
CREATE TABLE carte_plat_ingredients (
  compte_id      uuid NOT NULL,
  plat_id        uuid NOT NULL,
  ingredient_id  uuid NOT NULL,
  indispensable  boolean NOT NULL DEFAULT true,   -- sa rupture désactive le plat ; sinon le plat reste en vente
  PRIMARY KEY (plat_id, ingredient_id),
  FOREIGN KEY (compte_id, plat_id) REFERENCES carte_plats(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, ingredient_id) REFERENCES carte_ingredients(compte_id, id)
);
CREATE TABLE carte_groupes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id    uuid NOT NULL,
  plat_id      uuid NOT NULL,
  nom          text NOT NULL,
  choix_min    integer NOT NULL DEFAULT 0 CHECK (choix_min >= 0),
  choix_max    integer NOT NULL DEFAULT 1 CHECK (choix_max >= 1),
  ordre        integer NOT NULL DEFAULT 0,
  UNIQUE (compte_id, id),
  CHECK (choix_min <= choix_max),
  FOREIGN KEY (compte_id, plat_id) REFERENCES carte_plats(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE carte_options (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id      uuid NOT NULL,
  groupe_id      uuid NOT NULL,
  nom            text NOT NULL,
  supplement     integer NOT NULL DEFAULT 0 CHECK (supplement >= 0),
  ingredient_id  uuid,                    -- l'ingrédient que l'option ajoute : sa rupture retire l'option
  ordre          integer NOT NULL DEFAULT 0,
  FOREIGN KEY (compte_id, groupe_id) REFERENCES carte_groupes(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, ingredient_id) REFERENCES carte_ingredients(compte_id, id)
);
-- Un plat désactivé par une rupture, remis en vente avec un message pour les clients.
CREATE TABLE carte_reactivations (
  compte_id      uuid NOT NULL,
  plat_id        uuid NOT NULL,
  ingredient_id  uuid NOT NULL,           -- l'ingrédient en rupture
  remplacant_id  uuid,                    -- l'ingrédient qui le remplace : il tient les allergènes à jour
  message        text NOT NULL,
  par            uuid,
  cree_le        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plat_id, ingredient_id),
  FOREIGN KEY (compte_id, plat_id) REFERENCES carte_plats(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, ingredient_id) REFERENCES carte_ingredients(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, remplacant_id) REFERENCES carte_ingredients(compte_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['carte_categories','carte_ingredients','carte_plats','carte_plat_ingredients','carte_groupes','carte_options','carte_reactivations'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO feedy_app', t);
  END LOOP;
END $$;
