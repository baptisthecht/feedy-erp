-- Les apps Fiches techniques (A20), Stocks (A25) et Achats (A26) : la chaîne « vente, recette, stock, coût, marge, achats ».
-- Les ingrédients restent ceux de la Carte (carte_ingredients). Ces tables y ajoutent l'unité, le prix, les quantités et le stock.
-- Montants en centimes entiers, hors taxes pour les achats. Quantités en entiers dans l'unité de base de l'ingrédient (g, ml ou pièce).

CREATE TABLE stock_lieux (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,                -- réserve, frigo, bar
  ordre             integer NOT NULL DEFAULT 0,
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, nom),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

-- Ce que la chaîne ajoute à un ingrédient de la Carte. Sans ligne ici, l'ingrédient n'a pas d'unité : il n'entre ni dans une recette ni dans le stock.
CREATE TABLE stock_articles (
  ingredient_id     uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  unite             text NOT NULL CHECK (unite IN ('g', 'ml', 'piece')),          -- l'unité de base : celle des recettes et du stock
  rendement         integer NOT NULL DEFAULT 100 CHECK (rendement BETWEEN 1 AND 100), -- ce qu'il reste après préparation, en pour cent
  -- le dernier prix d'achat, hors taxes : prix_centimes pour prix_pour unités de base (1200 pour 1000 = 12 € le kilo)
  prix_centimes     integer CHECK (prix_centimes >= 0),
  prix_pour         integer CHECK (prix_pour > 0),
  -- l'unité d'achat habituelle : « caisse de 6 », 6
  achat_nom         text,
  achat_facteur     integer CHECK (achat_facteur > 0),
  suivi             boolean NOT NULL DEFAULT false, -- suivi de près ou non (inutile de compter le sel)
  quantite          integer NOT NULL DEFAULT 0,     -- peut passer sous zéro : le stock peut être faux, un inventaire le corrige
  valeur            integer NOT NULL DEFAULT 0 CHECK (valeur >= 0), -- au coût moyen pondéré (méthode à confirmer avec un comptable)
  seuil             integer CHECK (seuil >= 0),
  a_recommander     integer CHECK (a_recommander > 0),
  lieu_id           uuid,
  CHECK ((prix_centimes IS NULL) = (prix_pour IS NULL)),
  CHECK ((achat_nom IS NULL) = (achat_facteur IS NULL)),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, ingredient_id) REFERENCES carte_ingredients(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, lieu_id) REFERENCES stock_lieux(compte_id, id) ON DELETE SET NULL (lieu_id)
);
CREATE INDEX stock_articles_etablissement ON stock_articles (etablissement_id);

-- La recette : la quantité de chaque ingrédient du plat. Elle complète le lien de la Carte (carte_plat_ingredients) et ne compte que tant que ce lien existe.
CREATE TABLE stock_recettes (
  compte_id      uuid NOT NULL,
  plat_id        uuid NOT NULL,
  ingredient_id  uuid NOT NULL,
  quantite       integer NOT NULL CHECK (quantite > 0),   -- dans l'assiette, dans l'unité de base
  PRIMARY KEY (plat_id, ingredient_id),
  FOREIGN KEY (compte_id, plat_id) REFERENCES carte_plats(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, ingredient_id) REFERENCES carte_ingredients(compte_id, id) ON DELETE CASCADE
);
-- La quantité de l'ingrédient d'une option. L'option est repérée par son groupe et son nom, comme sur une ligne de commande :
-- la Carte recrée ses options à chaque modification du plat, leur identifiant ne tient pas.
CREATE TABLE stock_recette_options (
  compte_id  uuid NOT NULL,
  plat_id    uuid NOT NULL,
  groupe     text NOT NULL,
  option     text NOT NULL,
  quantite   integer NOT NULL CHECK (quantite > 0),
  PRIMARY KEY (plat_id, groupe, option),
  FOREIGN KEY (compte_id, plat_id) REFERENCES carte_plats(compte_id, id) ON DELETE CASCADE
);
-- Les étapes de la fiche : [{"texte":"Saisir 2 minutes de chaque côté.","photo":null}]
CREATE TABLE stock_fiches (
  plat_id    uuid PRIMARY KEY,
  compte_id  uuid NOT NULL,
  etapes     jsonb NOT NULL DEFAULT '[]',
  FOREIGN KEY (compte_id, plat_id) REFERENCES carte_plats(compte_id, id) ON DELETE CASCADE
);
-- La marge visée, en pour cent du prix hors taxes. Sans catégorie : celle de l'établissement, pour les catégories qui n'ont pas la leur.
CREATE TABLE stock_marges (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  categorie_id      uuid,
  marge             integer NOT NULL CHECK (marge BETWEEN 1 AND 99),
  UNIQUE NULLS NOT DISTINCT (etablissement_id, categorie_id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, categorie_id) REFERENCES carte_categories(compte_id, id) ON DELETE CASCADE
);

-- Chaque mouvement de stock, daté et signé. On n'en modifie ni n'en efface aucun (voir les droits plus bas).
-- L'ingrédient n'est pas une clé étrangère et son nom est recopié : l'historique survit à un ingrédient retiré de la Carte.
CREATE TABLE stock_mouvements (
  id                bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  ingredient_id     uuid NOT NULL,
  ingredient        text NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('reception', 'vente', 'perte', 'casse', 'repas-personnel', 'inventaire')),
  quantite          integer NOT NULL,       -- signée : une vente retire, son annulation remet
  valeur            integer NOT NULL,       -- signée, en centimes
  stock_apres       integer NOT NULL,
  par               uuid,                   -- le membre ; vide quand le logiciel agit seul (une vente passée par un client)
  raison            text,
  ligne_id          uuid,                   -- la ligne de commande, pour une vente
  origine_id        uuid,                   -- l'inventaire ou la commande au fournisseur
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX stock_mouvements_ingredient ON stock_mouvements (etablissement_id, ingredient_id, id DESC);
CREATE INDEX stock_mouvements_ligne ON stock_mouvements (ligne_id) WHERE ligne_id IS NOT NULL;

CREATE TABLE stock_inventaires (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  ouvert_le         timestamptz NOT NULL DEFAULT now(),
  ouvert_par        uuid,
  cloture_le        timestamptz,
  cloture_par       uuid,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- un seul inventaire en cours par établissement : tout le monde compte dans le même
CREATE UNIQUE INDEX stock_inventaires_en_cours ON stock_inventaires (etablissement_id) WHERE cloture_le IS NULL;
-- Ce qui a été compté, lieu par lieu. Un même ingrédient peut être compté dans plusieurs lieux : on additionne.
CREATE TABLE stock_comptages (
  compte_id      uuid NOT NULL,
  inventaire_id  uuid NOT NULL,
  ingredient_id  uuid NOT NULL,
  lieu_id        uuid,
  quantite       integer NOT NULL CHECK (quantite >= 0),
  par            uuid,
  le             timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (inventaire_id, ingredient_id, lieu_id),
  FOREIGN KEY (compte_id, inventaire_id) REFERENCES stock_inventaires(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, ingredient_id) REFERENCES carte_ingredients(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, lieu_id) REFERENCES stock_lieux(compte_id, id) ON DELETE CASCADE
);
-- L'écart de chaque produit, figé à la clôture de l'inventaire.
CREATE TABLE stock_ecarts (
  compte_id      uuid NOT NULL,
  inventaire_id  uuid NOT NULL,
  ingredient_id  uuid NOT NULL,
  ingredient     text NOT NULL,
  unite          text NOT NULL,
  attendu        integer NOT NULL,
  compte         integer NOT NULL,
  ecart          integer NOT NULL,
  valeur         integer NOT NULL,        -- l'écart en centimes, signé
  PRIMARY KEY (inventaire_id, ingredient_id),
  FOREIGN KEY (compte_id, inventaire_id) REFERENCES stock_inventaires(compte_id, id) ON DELETE CASCADE
);

CREATE TABLE achat_fournisseurs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  email             text,
  telephone         text,
  jours_commande    integer[] NOT NULL DEFAULT '{}',   -- 1 = lundi, 7 = dimanche
  jours_livraison   integer[] NOT NULL DEFAULT '{}',
  minimum           integer NOT NULL DEFAULT 0 CHECK (minimum >= 0),  -- minimum de commande, en centimes hors taxes
  note              text NOT NULL DEFAULT '',
  supprime_le       timestamptz,                       -- à la Corbeille
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Le catalogue d'un fournisseur : un conditionnement et un prix par ingrédient.
CREATE TABLE achat_catalogue (
  compte_id        uuid NOT NULL,
  fournisseur_id   uuid NOT NULL,
  ingredient_id    uuid NOT NULL,
  reference        text,
  conditionnement  text NOT NULL,                      -- « caisse de 6 », « sac de 5 kg »
  facteur          integer NOT NULL CHECK (facteur > 0), -- ce qu'un conditionnement contient, dans l'unité de base
  prix             integer NOT NULL CHECK (prix >= 0),   -- d'un conditionnement, hors taxes
  PRIMARY KEY (fournisseur_id, ingredient_id),
  FOREIGN KEY (compte_id, fournisseur_id) REFERENCES achat_fournisseurs(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, ingredient_id) REFERENCES carte_ingredients(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE achat_commandes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fournisseur_id    uuid NOT NULL,
  numero            integer NOT NULL,
  etat              text NOT NULL DEFAULT 'brouillon' CHECK (etat IN ('brouillon', 'passee', 'recue', 'annulee')),
  sans_commande     boolean NOT NULL DEFAULT false,    -- une livraison reçue sans commande passée dans Feedy
  note              text NOT NULL DEFAULT '',
  cree_le           timestamptz NOT NULL DEFAULT now(),
  cree_par          uuid,
  passee_le         timestamptz,
  passee_par        uuid,
  recue_le          timestamptz,
  recue_par         uuid,
  facture_numero    text,
  facture_date      date,
  facture_montant   integer CHECK (facture_montant >= 0), -- hors taxes
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, numero),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, fournisseur_id) REFERENCES achat_fournisseurs(compte_id, id)
);
CREATE TABLE achat_commande_lignes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id        uuid NOT NULL,
  commande_id      uuid NOT NULL,
  ingredient_id    uuid NOT NULL,                      -- pas de clé étrangère : la commande survit à un ingrédient retiré
  ingredient       text NOT NULL,
  reference        text,
  conditionnement  text NOT NULL,
  facteur          integer NOT NULL CHECK (facteur > 0),
  quantite         integer NOT NULL CHECK (quantite >= 0), -- commandée, en conditionnements ; 0 pour ce qui est livré sans avoir été commandé
  prix             integer NOT NULL CHECK (prix >= 0),     -- attendu, par conditionnement
  recue            integer CHECK (recue >= 0),
  prix_recu        integer CHECK (prix_recu >= 0),
  prix_precedent   integer,                                -- le dernier prix d'achat avant cette livraison, ramené au même conditionnement
  ordre            integer NOT NULL DEFAULT 0,
  FOREIGN KEY (compte_id, commande_id) REFERENCES achat_commandes(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX achat_commande_lignes_commande ON achat_commande_lignes (commande_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['stock_lieux','stock_articles','stock_recettes','stock_recette_options','stock_fiches','stock_marges','stock_mouvements','stock_inventaires','stock_comptages','stock_ecarts',
                           'achat_fournisseurs','achat_catalogue','achat_commandes','achat_commande_lignes'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
    IF t IN ('stock_mouvements', 'stock_ecarts') THEN
      -- un mouvement et un écart d'inventaire ne se corrigent pas : on en écrit un autre
      EXECUTE format('GRANT SELECT, INSERT ON %I TO feedy_app', t);
    ELSE
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO feedy_app', t);
    END IF;
  END LOOP;
END $$;
