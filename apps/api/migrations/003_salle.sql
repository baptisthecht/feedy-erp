-- La salle : plan, commandes, cuisine, addition, paiements (apps A01 à A04, A09, A10, A19).
-- Une seule sorte de commande, quel que soit le canal (moteur Commande, M2).

CREATE TABLE plan_zones (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  ordre             integer NOT NULL DEFAULT 0,
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, nom),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE plan_tables (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  zone_id           uuid,
  nom               text NOT NULL,                 -- « 12 », « Terrasse 3 »
  places            integer NOT NULL DEFAULT 2 CHECK (places >= 1),
  forme             text NOT NULL DEFAULT 'carree' CHECK (forme IN ('ronde', 'carree', 'rectangle', 'comptoir')),
  x                 integer NOT NULL DEFAULT 0,
  y                 integer NOT NULL DEFAULT 0,
  jeton             text NOT NULL UNIQUE,          -- ce que porte le code QR de la table ; il survit à un déplacement
  supprime_le       timestamptz,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, zone_id) REFERENCES plan_zones(compte_id, id)
);
CREATE UNIQUE INDEX plan_tables_nom ON plan_tables (etablissement_id, nom) WHERE supprime_le IS NULL;

CREATE TABLE commandes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  canal             text NOT NULL DEFAULT 'table' CHECK (canal IN ('table', 'comptoir', 'emporter', 'livraison')),
  table_id          uuid,
  numero            integer NOT NULL,              -- numéro du jour, pour s'y retrouver à la voix
  couverts          integer NOT NULL DEFAULT 1 CHECK (couverts >= 1),
  serveur_id        uuid,                          -- le membre qui suit la table
  allergies         text,
  ouverte_le        timestamptz NOT NULL DEFAULT now(),
  addition_demandee_le timestamptz,
  reglee_le         timestamptz,
  fermee_le         timestamptz,                   -- la table est libérée
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, table_id) REFERENCES plan_tables(compte_id, id)
);
-- une seule commande ouverte par table
CREATE UNIQUE INDEX commandes_table_ouverte ON commandes (table_id) WHERE fermee_le IS NULL AND table_id IS NOT NULL;
CREATE INDEX commandes_ouvertes ON commandes (etablissement_id) WHERE fermee_le IS NULL;

CREATE TABLE commande_lignes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  commande_id       uuid NOT NULL,
  plat_id           uuid NOT NULL,
  -- tout ce qui suit est recopié du plat au moment de la commande : un changement de carte ne change pas une commande passée
  nom               text NOT NULL,
  prix_unitaire     integer NOT NULL CHECK (prix_unitaire >= 0),   -- options comprises
  options           jsonb NOT NULL DEFAULT '[]',
  famille_tva       text NOT NULL,
  taux_tva          integer NOT NULL,              -- en millièmes
  poste             text,
  categorie         text,
  quantite          integer NOT NULL DEFAULT 1 CHECK (quantite >= 1),
  note              text,
  couvert           integer,
  convive           text,                          -- le prénom donné par un client sur son téléphone
  origine           text NOT NULL DEFAULT 'serveur' CHECK (origine IN ('serveur', 'client')),
  auteur_id         uuid,
  etat              text NOT NULL DEFAULT 'a-envoyer' CHECK (etat IN ('a-envoyer', 'a-valider', 'envoyee', 'en-preparation', 'prete', 'servie', 'annulee')),
  envoi             integer,                       -- le numéro de l'envoi en cuisine : les lignes d'un même envoi font un bon
  offert            boolean NOT NULL DEFAULT false,
  raison            text,                          -- raison de l'annulation ou de l'offert
  cle               text,                          -- identifiant donné par l'appareil : une saisie hors connexion n'est enregistrée qu'une fois
  cree_le           timestamptz NOT NULL DEFAULT now(),
  envoyee_le        timestamptz,
  prete_le          timestamptz,
  servie_le         timestamptz,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, plat_id) REFERENCES carte_plats(compte_id, id)
);
CREATE UNIQUE INDEX commande_lignes_cle ON commande_lignes (commande_id, cle) WHERE cle IS NOT NULL;
CREATE INDEX commande_lignes_commande ON commande_lignes (commande_id);

CREATE TABLE commande_remises (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id    uuid NOT NULL,
  commande_id  uuid NOT NULL,
  sorte        text NOT NULL CHECK (sorte IN ('pourcent', 'montant')),
  valeur       integer NOT NULL CHECK (valeur > 0),
  raison       text NOT NULL,
  par          uuid,
  cree_le      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE paiements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id    uuid NOT NULL,
  commande_id  uuid NOT NULL,
  montant      integer NOT NULL CHECK (montant > 0),     -- la part de l'addition, sans le pourboire
  pourboire    integer NOT NULL DEFAULT 0 CHECK (pourboire >= 0),
  moyen        text NOT NULL,                             -- caisse, carte, especes, en-ligne
  origine      text NOT NULL CHECK (origine IN ('serveur', 'client')),
  convive      text,
  statut       text NOT NULL CHECK (statut IN ('en-cours', 'reussi', 'echoue', 'rembourse')),
  reference    text,                                      -- celle du prestataire de paiement
  expire_le    timestamptz,                               -- un paiement en cours réserve sa part quelques minutes
  par          uuid,
  cree_le      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX paiements_commande ON paiements (commande_id);
-- Ce qu'un client demande depuis son téléphone : un serveur, l'addition, ou un retour « Tout se passe bien ? ».
CREATE TABLE appels (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id    uuid NOT NULL,
  commande_id  uuid NOT NULL,
  sorte        text NOT NULL CHECK (sorte IN ('serveur', 'addition', 'retour')),
  message      text,
  cree_le      timestamptz NOT NULL DEFAULT now(),
  traite_le    timestamptz,
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id) ON DELETE CASCADE
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['plan_zones','plan_tables','commandes','commande_lignes','commande_remises','paiements','appels'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO feedy_app', t);
  END LOOP;
END $$;
-- un paiement ne s'efface pas : on le rembourse
REVOKE DELETE ON paiements FROM feedy_app;

-- Le client arrive avec le jeton du code QR, sans compte : cette fonction dit à quelle table il correspond, et rien d'autre.
CREATE FUNCTION table_du_jeton(p_jeton text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, table_id uuid, table_nom text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT t.compte_id, t.etablissement_id, t.id, t.nom FROM plan_tables t WHERE t.jeton = p_jeton AND t.supprime_le IS NULL $$;
REVOKE ALL ON FUNCTION table_du_jeton(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION table_du_jeton(text) TO feedy_app;

-- Réveille le distributeur dès qu'un événement est écrit, pour ne pas attendre le prochain tour.
CREATE FUNCTION evenement_ecrit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_notify('feedy_evenements', ''); RETURN NULL; END $$;
CREATE TRIGGER evenements_reveil AFTER INSERT ON evenements FOR EACH STATEMENT EXECUTE FUNCTION evenement_ecrit();
