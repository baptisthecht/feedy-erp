-- Le réseau (Paie A30, Groupe A44, Connexions A52, Plateformes de livraison A06, Marques virtuelles A47).
-- Groupe n'a pas de table à lui : il lit et écrit dans les tables des autres apps, établissement par établissement.

-- ---------- Ce que les commandes retiennent de leur provenance
ALTER TABLE commandes ADD COLUMN origine text;    -- « plateforme:uber-eats » : la commande vient d'une plateforme de livraison
ALTER TABLE commandes ADD COLUMN enseigne text;   -- le nom de l'enseigne (marque virtuelle), imprimé sur le bon de cuisine
CREATE INDEX commandes_origine ON commandes (etablissement_id, origine) WHERE origine IS NOT NULL;
CREATE INDEX commandes_enseigne ON commandes (etablissement_id, enseigne) WHERE enseigne IS NOT NULL;

-- ---------- Paie (A30)
CREATE TABLE paie_reglages (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  prestataire       text,                          -- le logiciel de paie ou le secrétariat social, en toutes lettres
  format            text NOT NULL DEFAULT 'generique',
  PRIMARY KEY (etablissement_id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Ce que Feedy ne peut pas déduire des heures pointées : heures de nuit, jours fériés travaillés, repas, primes. Saisi par le gérant, modifiable tant que le mois n'est pas clôturé.
CREATE TABLE paie_variables (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  mois              text NOT NULL CHECK (mois ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  sorte             text NOT NULL CHECK (sorte IN ('nuit', 'ferie', 'repas', 'prime')),
  quantite          integer NOT NULL CHECK (quantite >= 0),   -- nuit : minutes ; ferie : jours ; repas : nombre ; prime : centimes
  libelle           text,
  par               uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX paie_variables_mois ON paie_variables (etablissement_id, mois);
-- Les clôtures et les réouvertures s'ajoutent, sans jamais se modifier : l'état d'un mois est la dernière ligne qui le concerne.
CREATE TABLE paie_clotures (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  mois              text NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('cloture', 'reouverture')),
  motif             text,
  recapitulatif     jsonb,                         -- à la clôture : le récapitulatif figé, celui qui part au prestataire
  par               uuid,
  le                timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id)
);
CREATE INDEX paie_clotures_mois ON paie_clotures (etablissement_id, mois, id);

-- ---------- Connexions (A52)
CREATE TABLE connexions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('plateforme-livraison', 'comptabilite', 'paie', 'paiement', 'google', 'caisse', 'autre')),
  service           text NOT NULL,                 -- « uber-eats », « simulee »
  libelle           text NOT NULL,
  etat              text NOT NULL DEFAULT 'active' CHECK (etat IN ('active', 'panne', 'coupee')),
  lit               text[] NOT NULL DEFAULT '{}',  -- ce que la connexion lit chez Feedy
  ecrit             text[] NOT NULL DEFAULT '{}',  -- ce qu'elle écrit dans Feedy
  simulee           boolean NOT NULL DEFAULT false,
  accord_le         timestamptz NOT NULL,
  accord_par        uuid,
  derniere_synchro  timestamptz,
  derniere_erreur   text,
  coupee_le         timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, service),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Les jetons d'accès des développeurs : seule l'empreinte est gardée.
CREATE TABLE connexions_jetons (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id            uuid NOT NULL,
  etablissement_id     uuid NOT NULL,
  nom                  text NOT NULL,
  empreinte            text NOT NULL UNIQUE,
  debut                text NOT NULL,               -- les premiers signes, pour le reconnaître dans la liste
  portee               text NOT NULL CHECK (portee IN ('lecture', 'ecriture')),
  cree_par             uuid,
  cree_le              timestamptz NOT NULL DEFAULT now(),
  derniere_utilisation timestamptz,
  revoque_le           timestamptz,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Les messages automatiques : une adresse, les événements voulus, un secret pour signer.
CREATE TABLE connexions_abonnements (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id           uuid NOT NULL,
  etablissement_id    uuid NOT NULL,
  url                 text NOT NULL,
  types               text[] NOT NULL,
  secret              text NOT NULL,                -- sert à signer chaque envoi (HMAC) : il doit pouvoir être relu
  actif               boolean NOT NULL DEFAULT true,
  echecs_consecutifs  integer NOT NULL DEFAULT 0,
  arrete_le           timestamptz,
  derniere_erreur     text,
  dernier_succes      timestamptz,
  cree_par            uuid,
  cree_le             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- La file des envois : un par événement et par abonnement.
CREATE TABLE connexions_envois (
  id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id            uuid NOT NULL,
  abonnement_id        uuid NOT NULL,
  evenement_id         bigint NOT NULL,
  type                 text NOT NULL,
  corps                text NOT NULL,               -- le message tel qu'il part : la signature porte sur ce texte exact
  statut               text NOT NULL DEFAULT 'attente' CHECK (statut IN ('attente', 'envoye', 'abandonne')),
  tentatives           integer NOT NULL DEFAULT 0,
  prochaine_tentative  timestamptz NOT NULL DEFAULT now(),
  derniere_erreur      text,
  cree_le              timestamptz NOT NULL DEFAULT now(),
  envoye_le            timestamptz,
  UNIQUE (abonnement_id, evenement_id),
  FOREIGN KEY (compte_id, abonnement_id) REFERENCES connexions_abonnements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX connexions_envois_attente ON connexions_envois (prochaine_tentative) WHERE statut = 'attente';

-- ---------- Plateformes de livraison (A06)
CREATE TABLE plateformes_liens (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id           uuid NOT NULL,
  etablissement_id    uuid NOT NULL,
  plateforme          text NOT NULL,                -- la clé du connecteur : « simulee »
  libelle             text NOT NULL,
  active              boolean NOT NULL DEFAULT true,
  en_pause            boolean NOT NULL DEFAULT false,
  pause_raison        text,
  commission_bp       integer NOT NULL DEFAULT 0 CHECK (commission_bp BETWEEN 0 AND 10000),   -- en centièmes de pourcent : 2500 = 25 %
  delai_preparation   integer NOT NULL DEFAULT 20 CHECK (delai_preparation BETWEEN 1 AND 180),
  acceptation_auto    boolean NOT NULL DEFAULT false,
  etat                text NOT NULL DEFAULT 'ok' CHECK (etat IN ('ok', 'panne')),
  derniere_erreur     text,
  derniere_synchro    timestamptz,
  cree_le             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, plateforme),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- La carte et les prix de chaque plateforme : un plat n'y est que s'il y est proposé.
CREATE TABLE plateformes_plats (
  compte_id           uuid NOT NULL,
  lien_id             uuid NOT NULL,
  plat_id             uuid NOT NULL,
  prix                integer NOT NULL CHECK (prix >= 0),
  propose             boolean NOT NULL DEFAULT true,
  en_vente_publie     boolean,                      -- ce que la plateforme sait : null tant qu'on ne lui a rien dit
  PRIMARY KEY (lien_id, plat_id),
  FOREIGN KEY (compte_id, lien_id) REFERENCES plateformes_liens(compte_id, id) ON DELETE CASCADE
);
-- Ce qu'il reste à dire aux plateformes : retirer un plat, le remettre, publier la carte, pause. Rejoué tant que la plateforme ne répond pas.
CREATE TABLE plateformes_actions (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id           uuid NOT NULL,
  etablissement_id    uuid NOT NULL,
  lien_id             uuid NOT NULL,
  action              text NOT NULL CHECK (action IN ('retirer', 'remettre', 'carte', 'pause', 'reprise', 'accepter', 'refuser')),
  plat_id             uuid,
  reference           text,                         -- pour accepter ou refuser : la commande chez la plateforme
  delai_minutes       integer,
  raison              text,
  statut              text NOT NULL DEFAULT 'attente' CHECK (statut IN ('attente', 'fait', 'annulee')),
  tentatives          integer NOT NULL DEFAULT 0,
  derniere_erreur     text,
  cree_le             timestamptz NOT NULL DEFAULT now(),
  fait_le             timestamptz,
  FOREIGN KEY (compte_id, lien_id) REFERENCES plateformes_liens(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX plateformes_actions_attente ON plateformes_actions (lien_id, id) WHERE statut = 'attente';
CREATE TABLE plateformes_commandes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id           uuid NOT NULL,
  etablissement_id    uuid NOT NULL,
  lien_id             uuid NOT NULL,
  reference           text NOT NULL,                -- le numéro de la commande chez la plateforme
  statut              text NOT NULL DEFAULT 'recue' CHECK (statut IN ('recue', 'acceptee', 'refusee')),
  contenu             jsonb NOT NULL,               -- ce que la plateforme a envoyé
  commande_id         uuid,                         -- la commande Feedy, une fois acceptée
  delai_minutes       integer,
  raison_refus        text,
  recue_le            timestamptz NOT NULL DEFAULT now(),
  decidee_le          timestamptz,
  UNIQUE (compte_id, id),
  UNIQUE (lien_id, reference),
  FOREIGN KEY (compte_id, lien_id) REFERENCES plateformes_liens(compte_id, id) ON DELETE CASCADE
);

-- ---------- Marques virtuelles (A47)
CREATE TABLE marques_enseignes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id           uuid NOT NULL,
  etablissement_id    uuid NOT NULL,
  nom                 text NOT NULL,
  horaires            jsonb,                        -- comme ceux de l'établissement ; vide : toujours ouverte
  emballage           text,
  consignes           text,
  plateformes         text[] NOT NULL DEFAULT '{}', -- où l'enseigne est vendue
  active              boolean NOT NULL DEFAULT true,
  cree_le             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX marques_enseignes_nom ON marques_enseignes (etablissement_id, lower(nom));
CREATE TABLE marques_plats (
  compte_id           uuid NOT NULL,
  enseigne_id         uuid NOT NULL,
  plat_id             uuid NOT NULL,
  nom                 text NOT NULL,                -- le nom du plat dans cette enseigne
  prix                integer NOT NULL CHECK (prix >= 0),
  ordre               integer NOT NULL DEFAULT 0,
  PRIMARY KEY (enseigne_id, plat_id),
  FOREIGN KEY (compte_id, enseigne_id) REFERENCES marques_enseignes(compte_id, id) ON DELETE CASCADE
);

-- ---------- Séparation des comptes
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['paie_reglages','paie_variables','paie_clotures','connexions','connexions_jetons','connexions_abonnements','connexions_envois',
                           'plateformes_liens','plateformes_plats','plateformes_actions','plateformes_commandes','marques_enseignes','marques_plats'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON paie_reglages, connexions, connexions_jetons, connexions_abonnements, connexions_envois, plateformes_liens, plateformes_actions, plateformes_commandes, marques_enseignes TO feedy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON paie_variables, plateformes_plats, marques_plats TO feedy_app;
GRANT SELECT, INSERT ON paie_clotures TO feedy_app;   -- ni modification ni suppression : une clôture se défait par une réouverture, qui s'ajoute

-- ---------- Ce que le serveur doit trouver sans connaître le compte (identifiants seulement)
-- Un développeur arrive avec son jeton : cette fonction dit de quel jeton il s'agit.
CREATE FUNCTION reseau_jeton_de(p_empreinte text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, jeton_id uuid, portee text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT j.compte_id, j.etablissement_id, j.id, j.portee FROM connexions_jetons j WHERE j.empreinte = p_empreinte AND j.revoque_le IS NULL $$;
-- Les envois de messages automatiques dont l'heure est venue.
CREATE FUNCTION reseau_envois_a_faire(p_maintenant timestamptz, p_limite integer)
RETURNS TABLE (compte_id uuid, envoi_id bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT e.compte_id, e.id FROM connexions_envois e WHERE e.statut = 'attente' AND e.prochaine_tentative <= p_maintenant ORDER BY e.id LIMIT p_limite $$;
-- Les plateformes à qui il reste quelque chose à dire, et celles qu'il faut interroger.
CREATE FUNCTION reseau_liens_a_suivre()
RETURNS TABLE (compte_id uuid, etablissement_id uuid, lien_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT l.compte_id, l.etablissement_id, l.id FROM plateformes_liens l JOIN apps_actives a ON a.etablissement_id = l.etablissement_id AND a.app = 'plateformes' WHERE l.active $$;
REVOKE ALL ON FUNCTION reseau_jeton_de(text), reseau_envois_a_faire(timestamptz, integer), reseau_liens_a_suivre() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reseau_jeton_de(text), reseau_envois_a_faire(timestamptz, integer), reseau_liens_a_suivre() TO feedy_app;
