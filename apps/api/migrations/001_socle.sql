-- Le socle de Feedy : comptes, établissements, personnes, rôles et droits, apps actives, événements, journal.
-- Règle : toute table qui appartient à un restaurant porte compte_id, et la séparation (RLS) est forcée.

CREATE EXTENSION IF NOT EXISTS citext;

-- Le compte en cours, posé par l'application au début de chaque transaction.
CREATE FUNCTION compte_courant() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.compte_id', true), '')::uuid $$;

-- ---------- Ce qui n'appartient à aucun compte : les personnes et leurs sessions
CREATE TABLE utilisateurs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  nom           text NOT NULL,
  mot_de_passe  text NOT NULL,
  cree_le       timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur_id  uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  jeton_hash      text NOT NULL UNIQUE,
  expire_le       timestamptz NOT NULL,
  cree_le         timestamptz NOT NULL DEFAULT now()
);

-- ---------- Les comptes et ce qui leur appartient
CREATE TABLE comptes (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom      text NOT NULL,
  cree_le  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE etablissements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id       uuid NOT NULL REFERENCES comptes(id),
  nom             text NOT NULL,
  pays            char(2) NOT NULL,
  fuseau          text NOT NULL,
  monnaie         char(3) NOT NULL,
  langue          text NOT NULL,
  teinte_clients  text NOT NULL DEFAULT 'sapin',
  teinte_equipe   text NOT NULL DEFAULT 'brique',
  reglages        jsonb NOT NULL DEFAULT '{}',
  cree_le         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id)
);
CREATE TABLE roles (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id  uuid NOT NULL REFERENCES comptes(id),
  cle        text,                       -- gerant, responsable, serveur, cuisine, comptable ; vide pour un rôle sur mesure
  nom        text NOT NULL,
  UNIQUE (compte_id, id),
  UNIQUE (compte_id, nom)
);
CREATE TABLE role_droits (
  compte_id  uuid NOT NULL,
  role_id    uuid NOT NULL,
  droit      text NOT NULL,
  PRIMARY KEY (role_id, droit),
  FOREIGN KEY (compte_id, role_id) REFERENCES roles(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE membres (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id       uuid NOT NULL REFERENCES comptes(id),
  utilisateur_id  uuid NOT NULL REFERENCES utilisateurs(id),
  role_id         uuid NOT NULL,
  code_hash       text,                  -- le code personnel, pour une tablette partagée
  actif           boolean NOT NULL DEFAULT true,
  cree_le         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  UNIQUE (compte_id, utilisateur_id),
  FOREIGN KEY (compte_id, role_id) REFERENCES roles(compte_id, id)
);
CREATE TABLE membre_etablissements (
  compte_id         uuid NOT NULL,
  membre_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  PRIMARY KEY (membre_id, etablissement_id),
  FOREIGN KEY (compte_id, membre_id) REFERENCES membres(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE apps_actives (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  app               text NOT NULL,
  active_le         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, app),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Le bus d'événements : une app écrit ici dans la même transaction que son changement, les autres lisent ensuite.
CREATE TABLE evenements (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id         uuid NOT NULL REFERENCES comptes(id),
  etablissement_id  uuid,
  type              text NOT NULL,
  donnees           jsonb NOT NULL DEFAULT '{}',
  cree_le           timestamptz NOT NULL DEFAULT now(),
  traite_le         timestamptz,
  tentatives        integer NOT NULL DEFAULT 0,
  erreur            text
);
CREATE INDEX evenements_a_traiter ON evenements (id) WHERE traite_le IS NULL;
-- Le journal des actions sensibles : on y ajoute, on ne le modifie jamais.
CREATE TABLE journal (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id         uuid NOT NULL REFERENCES comptes(id),
  etablissement_id  uuid,
  membre_id         uuid,
  action            text NOT NULL,
  cible             text,
  donnees           jsonb NOT NULL DEFAULT '{}',
  cree_le           timestamptz NOT NULL DEFAULT now()
);

-- ---------- La séparation des restaurants
ALTER TABLE comptes ENABLE ROW LEVEL SECURITY;
ALTER TABLE comptes FORCE ROW LEVEL SECURITY;
CREATE POLICY separation ON comptes USING (id = compte_courant()) WITH CHECK (id = compte_courant());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['etablissements','roles','role_droits','membres','membre_etablissements','apps_actives','evenements','journal'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;

-- ---------- Ce que le rôle de l'application a le droit de faire
GRANT SELECT, INSERT, UPDATE, DELETE ON utilisateurs, sessions, comptes, etablissements, roles, role_droits, membres, membre_etablissements, apps_actives TO feedy_app;
GRANT SELECT, INSERT, UPDATE ON evenements TO feedy_app;
GRANT SELECT, INSERT ON journal TO feedy_app;          -- ni modification ni suppression (exigence G-42)

-- ---------- Deux passages contrôlés à travers la séparation
-- À la connexion, on ne sait pas encore dans quel compte on est : cette fonction donne les comptes d'une personne, et rien d'autre.
CREATE FUNCTION comptes_de(p_utilisateur uuid)
RETURNS TABLE (compte_id uuid, compte_nom text, membre_id uuid, role_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT m.compte_id, c.nom, m.id, m.role_id FROM membres m JOIN comptes c ON c.id = m.compte_id
   WHERE m.utilisateur_id = p_utilisateur AND m.actif ORDER BY c.nom $$;
-- Le distributeur d'événements doit savoir dans quels comptes il reste du travail. Il n'obtient que des numéros.
CREATE FUNCTION evenements_en_attente(p_limite integer)
RETURNS TABLE (id bigint, compte_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT e.id, e.compte_id FROM evenements e WHERE e.traite_le IS NULL AND e.tentatives < 5 ORDER BY e.id LIMIT p_limite $$;
REVOKE ALL ON FUNCTION comptes_de(uuid), evenements_en_attente(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION comptes_de(uuid), evenements_en_attente(integer) TO feedy_app;
