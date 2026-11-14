-- L'accueil : le fichier des clients (A33, moteur M7), les réservations (A11, moteur M6) et la file d'attente (A16).

-- Pour interdire à la base deux réservations de la même table au même moment (critère A11-C2).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- L'identifiant public de l'établissement : ce que porte l'adresse de la page de réservation et le code à scanner pour la file d'attente.
CREATE TABLE client_acces_publics (
  etablissement_id  uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  jeton             text NOT NULL UNIQUE,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

-- ---------- Le moteur Clients : une fiche par personne, quel que soit le canal
CREATE TABLE client_fiches (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id             uuid NOT NULL,
  etablissement_id      uuid NOT NULL,
  nom                   text NOT NULL DEFAULT '',
  email                 citext,                       -- l'adresse à laquelle on écrit ; toutes les adresses connues sont dans client_identifiants
  telephone             text,                         -- normalisé : +32475123456
  allergies             text,
  preferences           text,
  etiquettes            text[] NOT NULL DEFAULT '{}', -- habitué, client à soigner, professionnel…
  derniere_activite_le  timestamptz NOT NULL DEFAULT now(),   -- sert à la durée de conservation (règle A33-R4)
  efface_le             timestamptz,                  -- la fiche a été rendue anonyme
  cree_le               timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX client_fiches_etablissement ON client_fiches (etablissement_id) WHERE efface_le IS NULL;

-- Ce qui permet de retrouver une personne. La clé interdit deux fiches pour le même e-mail ou le même téléphone (règle A33-R1).
CREATE TABLE client_identifiants (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('email', 'telephone')),
  valeur            text NOT NULL,                    -- normalisée : e-mail en minuscules, téléphone avec son indicatif
  fiche_id          uuid NOT NULL,
  PRIMARY KEY (etablissement_id, sorte, valeur),
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX client_identifiants_fiche ON client_identifiants (fiche_id);

-- Les accords, canal par canal. On ajoute une ligne à chaque changement : l'accord en cours est le dernier, et son histoire reste (règle A33-R2).
CREATE TABLE client_consentements (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id  uuid NOT NULL,
  fiche_id   uuid NOT NULL,
  canal      text NOT NULL CHECK (canal IN ('email', 'sms')),
  accord     boolean NOT NULL,
  source     text NOT NULL,                           -- où l'accord a été donné : reservation-en-ligne, file-d-attente, equipe…
  le         timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX client_consentements_fiche ON client_consentements (fiche_id, canal, id);

CREATE TABLE client_notes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id  uuid NOT NULL,
  fiche_id   uuid NOT NULL,
  texte      text NOT NULL,
  membre_id  uuid,
  cree_le    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX client_notes_fiche ON client_notes (fiche_id);

-- ---------- Les réservations
CREATE TABLE resa_reservations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id           uuid NOT NULL,
  etablissement_id    uuid NOT NULL,
  client_id           uuid,                           -- vide quand le client n'a laissé aucune coordonnée (règle A33-R5)
  table_id            uuid,
  nom                 text NOT NULL,
  email               citext,
  telephone           text,
  couverts            integer NOT NULL CHECK (couverts >= 1),
  debut               timestamptz NOT NULL,
  fin                 timestamptz NOT NULL,           -- début + durée du repas
  etat                text NOT NULL DEFAULT 'confirmee' CHECK (etat IN ('en-attente', 'confirmee', 'arrivee', 'absente', 'annulee')),
  origine             text NOT NULL CHECK (origine IN ('equipe', 'en-ligne')),
  demandes            text,                           -- chaise haute, allergie, anniversaire, terrasse
  -- la garantie contre les absences : le modèle seulement, aucun paiement réel pour l'instant
  garantie_sorte      text CHECK (garantie_sorte IN ('acompte', 'empreinte')),
  garantie_montant    integer CHECK (garantie_montant >= 0),
  garantie_politique  text,                           -- la politique d'annulation telle qu'elle a été affichée au client avant de réserver
  garantie_annulation_heures integer,                 -- jusqu'à combien d'heures avant on annule sans frais
  garantie_etat       text CHECK (garantie_etat IN ('a-demander', 'reglee', 'rendue', 'gardee')),
  lien_empreinte      text UNIQUE,                    -- le lien pour modifier ou annuler ; on ne garde que son empreinte
  rappel_le           timestamptz,                    -- quand le rappel a été écrit
  commande_id         uuid,                           -- la commande ouverte à l'arrivée
  depense             integer,                        -- le total de cette commande, quand la table est libérée
  cree_par            uuid,
  cree_le             timestamptz NOT NULL DEFAULT now(),
  modifiee_le         timestamptz,
  annulee_le          timestamptz,
  UNIQUE (compte_id, id),
  CHECK (fin > debut),
  CHECK (etat NOT IN ('confirmee', 'arrivee') OR table_id IS NOT NULL),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, client_id) REFERENCES client_fiches(compte_id, id),
  FOREIGN KEY (compte_id, table_id) REFERENCES plan_tables(compte_id, id),
  -- Deux clients ne peuvent pas obtenir la même table au même moment : c'est la base qui le refuse (critère A11-C2).
  CONSTRAINT resa_table_deja_prise EXCLUDE USING gist (table_id WITH =, tstzrange(debut, fin) WITH &&) WHERE (etat IN ('confirmee', 'arrivee'))
);
CREATE INDEX resa_reservations_jour ON resa_reservations (etablissement_id, debut);
CREATE INDEX resa_reservations_client ON resa_reservations (client_id);

-- ---------- La file d'attente
CREATE TABLE file_inscriptions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  client_id         uuid,
  nom               text NOT NULL,
  couverts          integer NOT NULL CHECK (couverts >= 1),
  telephone         text,
  origine           text NOT NULL CHECK (origine IN ('equipe', 'client')),
  suivi_empreinte   text UNIQUE,                      -- ce qui permet au client de suivre sa place depuis son téléphone
  etat              text NOT NULL DEFAULT 'en-attente' CHECK (etat IN ('en-attente', 'prevenue', 'installee', 'annulee', 'expiree')),
  table_id          uuid,                             -- la table proposée
  prevenue_le       timestamptz,
  expire_le         timestamptz,                      -- passé ce moment, la place passe au suivant (règle A16-R2)
  terminee_le       timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, client_id) REFERENCES client_fiches(compte_id, id),
  FOREIGN KEY (compte_id, table_id) REFERENCES plan_tables(compte_id, id)
);
CREATE INDEX file_inscriptions_en_cours ON file_inscriptions (etablissement_id, cree_le) WHERE etat IN ('en-attente', 'prevenue');
-- une table n'est proposée qu'à un groupe à la fois
CREATE UNIQUE INDEX file_inscriptions_table_proposee ON file_inscriptions (table_id) WHERE etat = 'prevenue';

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['client_acces_publics','client_fiches','client_identifiants','client_consentements','client_notes','resa_reservations','file_inscriptions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO feedy_app', t);
  END LOOP;
END $$;
-- un accord ne se réécrit pas : on en ajoute un autre. Il ne s'efface qu'avec la fiche.
REVOKE UPDATE ON client_consentements FROM feedy_app;

-- Le client arrive sans compte, avec l'identifiant public de l'établissement : cette fonction dit de quel établissement il s'agit, et rien d'autre.
CREATE FUNCTION etablissement_public(p_jeton text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT a.compte_id, a.etablissement_id FROM client_acces_publics a WHERE a.jeton = p_jeton $$;

-- Ce que l'entretien régulier doit traiter, tous comptes confondus. Ces fonctions ne rendent que des identifiants.
-- Les réservations confirmées des trois prochains jours dont le rappel n'est pas encore écrit (le délai exact se lit dans les réglages).
CREATE FUNCTION resa_rappels_possibles()
RETURNS TABLE (compte_id uuid, reservation_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT r.compte_id, r.id FROM resa_reservations r WHERE r.etat = 'confirmee' AND r.rappel_le IS NULL AND r.debut > now() AND r.debut < now() + interval '3 days' ORDER BY r.debut $$;

-- Les établissements où un client prévenu n'est pas venu dans le délai.
CREATE FUNCTION file_delais_depasses()
RETURNS TABLE (compte_id uuid, etablissement_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT DISTINCT f.compte_id, f.etablissement_id FROM file_inscriptions f WHERE f.etat = 'prevenue' AND f.expire_le < now() $$;

-- Les fiches sans activité depuis plus longtemps que la durée de conservation choisie par le restaurant (36 mois par défaut).
CREATE FUNCTION client_fiches_a_anonymiser()
RETURNS TABLE (compte_id uuid, fiche_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT f.compte_id, f.id FROM client_fiches f JOIN etablissements e ON e.id = f.etablissement_id
   WHERE f.efface_le IS NULL
     AND f.derniere_activite_le < now() - make_interval(months =>
       CASE WHEN e.reglages #>> '{clients,conservationMois}' ~ '^[0-9]{1,3}$' AND (e.reglages #>> '{clients,conservationMois}')::int >= 1
            THEN (e.reglages #>> '{clients,conservationMois}')::int ELSE 36 END) $$;

REVOKE ALL ON FUNCTION etablissement_public(text), resa_rappels_possibles(), file_delais_depasses(), client_fiches_a_anonymiser() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION etablissement_public(text), resa_rappels_possibles(), file_delais_depasses(), client_fiches_a_anonymiser() TO feedy_app;
