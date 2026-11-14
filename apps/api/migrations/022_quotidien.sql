-- La cuisine et les comptes au quotidien : Prévisions (A41), Mise en place (A21), Hygiène (A22), Anti-gaspillage (A45), Dépenses (A39).
-- Les relevés d'hygiène, les produits reçus, leurs corrections et les pertes ne se modifient ni ne s'effacent (règle A22-R1, durée légale A22-R3).

-- ---------- Prévisions (A41)
-- Les événements locaux ajoutés à la main : un match, un marché. « effet » : en pourcents, négatif quand ils font fuir le monde.
CREATE TABLE prev_evenements (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  jour              date NOT NULL,
  nom               text NOT NULL,
  effet             integer NOT NULL CHECK (effet BETWEEN -90 AND 300),
  cree_par          uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX prev_evenements_jour ON prev_evenements (etablissement_id, jour);
-- Ce qui a été prévu, gardé pour le comparer ensuite à ce qui s'est passé (A41-F6).
CREATE TABLE prev_previsions (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  jour              date NOT NULL,
  couverts_bas      integer NOT NULL,
  couverts          integer NOT NULL,
  couverts_haut     integer NOT NULL,
  ca_bas            integer NOT NULL,
  ca                integer NOT NULL,
  ca_haut           integer NOT NULL,
  confiance         text NOT NULL CHECK (confiance IN ('faible', 'moyenne', 'bonne')),
  calculee_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, jour),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

-- ---------- Mise en place (A21)
CREATE TABLE mep_reglages (
  etablissement_id            uuid PRIMARY KEY,
  compte_id                   uuid NOT NULL,
  conservation_defaut_heures  integer NOT NULL DEFAULT 48 CHECK (conservation_defaut_heures BETWEEN 1 AND 8760),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Les réglages d'une préparation : sa durée de conservation, son poste, ou « ne pas la lister ».
CREATE TABLE mep_preparations (
  etablissement_id    uuid NOT NULL,
  ingredient_id       uuid NOT NULL,
  compte_id           uuid NOT NULL,
  conservation_heures integer CHECK (conservation_heures BETWEEN 1 AND 8760),
  poste               text,
  exclu               boolean NOT NULL DEFAULT false,
  PRIMARY KEY (etablissement_id, ingredient_id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- La liste d'un jour : d'où viennent les couverts attendus, puis une ligne par produit à préparer.
CREATE TABLE mep_listes (
  etablissement_id  uuid NOT NULL,
  jour              date NOT NULL,
  compte_id         uuid NOT NULL,
  couverts          integer,
  source            text NOT NULL CHECK (source IN ('previsions', 'ventes', 'reservations', 'aucune')),
  message           text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, jour),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE mep_lignes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  jour              date NOT NULL,
  ingredient_id     uuid NOT NULL,
  produit           text NOT NULL,
  unite             text NOT NULL,
  poste             text NOT NULL,
  besoin            integer NOT NULL CHECK (besoin >= 0),
  reste             integer NOT NULL DEFAULT 0 CHECK (reste >= 0),
  a_preparer        integer NOT NULL CHECK (a_preparer >= 0),
  affecte_a         uuid,
  fait_le           timestamptz,
  fait_par          uuid,
  UNIQUE (etablissement_id, jour, ingredient_id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Ce qui reste en fin de service : il se déduit de la liste du lendemain tant que ça se conserve.
CREATE TABLE mep_restes (
  etablissement_id  uuid NOT NULL,
  jour              date NOT NULL,
  ingredient_id     uuid NOT NULL,
  compte_id         uuid NOT NULL,
  quantite          integer NOT NULL CHECK (quantite >= 0),
  par               uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, jour, ingredient_id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE mep_etiquettes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  ligne_id          uuid,
  produit           text NOT NULL,
  prepare_le        timestamptz NOT NULL,
  limite_le         timestamptz NOT NULL,
  par               uuid,
  par_nom           text NOT NULL,
  texte             text NOT NULL,
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

-- ---------- Hygiène (A22)
CREATE TABLE hyg_appareils (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('frigo', 'congelateur', 'friteuse')),
  seuil_min         numeric(5,1),                  -- en °C ; pour une friteuse : sans objet
  seuil_max         numeric(5,1) NOT NULL,         -- en °C ; pour une friteuse : % de composés polaires
  heures            text[] NOT NULL DEFAULT '{}',  -- « 08:00 » : les relevés à faire chaque jour
  jours             integer[] NOT NULL DEFAULT '{}', -- 1 = lundi … 7 = dimanche ; vide : tous les jours
  actif             boolean NOT NULL DEFAULT true,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE hyg_taches (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  zone              text,
  heures            text[] NOT NULL DEFAULT '{}',
  jours             integer[] NOT NULL DEFAULT '{}',
  actif             boolean NOT NULL DEFAULT true,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Les relevés : en ajout seul. Hors norme, le commentaire et l'action corrective sont obligatoires, même pour la base.
CREATE TABLE hyg_releves (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('temperature', 'nettoyage', 'huile', 'refroidissement', 'remise-en-temperature')),
  cible_id          uuid,                          -- l'appareil ou la tâche de nettoyage
  libelle           text NOT NULL,                 -- son nom au moment du relevé
  valeur            numeric(6,1),
  conforme          boolean NOT NULL,
  commentaire       text,
  action_corrective text,
  photo             text,
  donnees           jsonb NOT NULL DEFAULT '{}',
  fait_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  par_nom           text NOT NULL,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  CHECK (conforme OR (btrim(coalesce(commentaire, '')) <> '' AND btrim(coalesce(action_corrective, '')) <> ''))
);
CREATE INDEX hyg_releves_date ON hyg_releves (etablissement_id, fait_le);
CREATE INDEX hyg_releves_cible ON hyg_releves (cible_id, fait_le);
CREATE TABLE hyg_receptions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  produit           text NOT NULL,
  ingredient_id     uuid,
  lot               text NOT NULL,
  dlc               date NOT NULL,
  fournisseur       text NOT NULL,
  quantite          text,
  photo             text,
  recu_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  par_nom           text NOT NULL,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX hyg_receptions_date ON hyg_receptions (etablissement_id, recu_le);
CREATE INDEX hyg_receptions_dlc ON hyg_receptions (etablissement_id, dlc);
-- Une correction s'ajoute à un relevé ou à un produit reçu, datée et signée : l'original ne bouge pas.
CREATE TABLE hyg_corrections (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  cible_sorte       text NOT NULL CHECK (cible_sorte IN ('releve', 'reception')),
  cible_id          uuid NOT NULL,
  texte             text NOT NULL CHECK (btrim(texte) <> ''),
  valeur_corrigee   numeric(6,1),
  fait_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  par_nom           text NOT NULL,
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX hyg_corrections_cible ON hyg_corrections (cible_id);

-- ---------- Anti-gaspillage (A45)
CREATE TABLE gaspi_pertes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  ingredient_id     uuid NOT NULL,
  produit           text NOT NULL,
  unite             text NOT NULL,
  quantite          integer NOT NULL CHECK (quantite > 0),
  raison            text NOT NULL CHECK (raison IN ('perime', 'trop-prepare', 'erreur', 'retour-de-salle', 'casse')),
  cout              integer,                       -- au prix d'achat, en centimes ; vide quand l'ingrédient n'a pas de prix
  commentaire       text,
  par               uuid,
  par_nom           text NOT NULL,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX gaspi_pertes_date ON gaspi_pertes (etablissement_id, cree_le);

-- ---------- Dépenses (A39). Montants hors taxes, en centimes. Un outil de pilotage, pas la comptabilité officielle.
CREATE TABLE dep_categories (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('fixe', 'variable')),
  actif             boolean NOT NULL DEFAULT true,
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, nom),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE dep_recurrentes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  categorie_id      uuid NOT NULL,
  libelle           text NOT NULL,
  montant           integer NOT NULL CHECK (montant >= 0),
  frequence         text NOT NULL CHECK (frequence IN ('mensuelle', 'trimestrielle', 'annuelle')),
  jour_du_mois      integer NOT NULL DEFAULT 1 CHECK (jour_du_mois BETWEEN 1 AND 28),
  debut             date NOT NULL,
  fin               date,
  actif             boolean NOT NULL DEFAULT true,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, categorie_id) REFERENCES dep_categories(compte_id, id)
);
CREATE TABLE dep_charges (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  categorie_id      uuid NOT NULL,
  libelle           text NOT NULL,
  montant           integer NOT NULL CHECK (montant >= 0),
  jour              date NOT NULL,
  justificatif      text,                          -- l'identifiant d'une photo déposée dans les fichiers
  cree_par          uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  supprime_le       timestamptz,                   -- dans la corbeille : on ne perd rien
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, categorie_id) REFERENCES dep_categories(compte_id, id)
);
CREATE INDEX dep_charges_jour ON dep_charges (etablissement_id, jour);
-- Le coût du personnel d'un mois, quand on le connaît mieux que le planning (la paie réelle).
CREATE TABLE dep_personnel (
  etablissement_id  uuid NOT NULL,
  mois              text NOT NULL CHECK (mois ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  compte_id         uuid NOT NULL,
  montant           integer NOT NULL CHECK (montant >= 0),
  PRIMARY KEY (etablissement_id, mois),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE dep_reglages (
  etablissement_id  uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  solde             integer,                       -- le solde en banque, saisi, pour la prévision de trésorerie
  solde_le          date,
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['prev_evenements', 'prev_previsions', 'mep_reglages', 'mep_preparations', 'mep_listes', 'mep_lignes', 'mep_restes', 'mep_etiquettes',
                           'hyg_appareils', 'hyg_taches', 'hyg_releves', 'hyg_receptions', 'hyg_corrections', 'gaspi_pertes',
                           'dep_categories', 'dep_recurrentes', 'dep_charges', 'dep_personnel', 'dep_reglages'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON prev_evenements, prev_previsions, mep_reglages, mep_preparations, mep_listes, mep_lignes, mep_restes, dep_recurrentes, dep_personnel TO feedy_app;
GRANT SELECT, INSERT, UPDATE ON hyg_appareils, hyg_taches, dep_categories, dep_charges, dep_reglages TO feedy_app;     -- on désactive, on ne supprime pas
GRANT SELECT, INSERT ON hyg_releves, hyg_receptions, hyg_corrections, gaspi_pertes, mep_etiquettes TO feedy_app;     -- ni modification ni suppression (règle A22-R1)

-- La liste du matin se prépare sans action du gérant (A21-C1) : l'horloge doit savoir quels établissements ont la Mise en place. Elle n'obtient que des identifiants.
CREATE FUNCTION quotidien_mise_en_place_a_preparer()
RETURNS TABLE (compte_id uuid, etablissement_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT a.compte_id, a.etablissement_id FROM apps_actives a WHERE a.app = 'mise-en-place' $$;
REVOKE ALL ON FUNCTION quotidien_mise_en_place_a_preparer() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION quotidien_mise_en_place_a_preparer() TO feedy_app;
