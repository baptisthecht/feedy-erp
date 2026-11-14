-- La famille « Équipe » : Équipe (A29), Planning (A27), Pointage (A28), Tâches et consignes (A31), Annonces (A32).
-- Une fiche d'employé complète un membre (socle) ; elle peut aussi exister sans membre (un plongeur qui n'a pas d'accès au logiciel).

-- ---------- Réglages des cinq apps, par établissement (pourboires, tolérance de retard, arrondi, postes…)
CREATE TABLE equipe_reglages (
  etablissement_id  uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  reglages          jsonb NOT NULL DEFAULT '{}',
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

-- ---------- Équipe (A29)
CREATE TABLE equipe_fiches (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  membre_id         uuid,                 -- vide : la personne n'a pas d'accès au logiciel
  nom               text NOT NULL,
  telephone         text,
  email             text,
  adresse           text,
  poste             text,                 -- son poste habituel
  secteur           text CHECK (secteur IN ('salle', 'cuisine')),
  competences       text[] NOT NULL DEFAULT '{}',   -- les postes qu'elle peut tenir
  contrat           text,
  taux_horaire      integer CHECK (taux_horaire >= 0),      -- en centimes
  minutes_semaine   integer CHECK (minutes_semaine >= 0),   -- la durée du contrat
  debut             date,
  fin               date,
  fin_essai         date,
  documents         jsonb NOT NULL DEFAULT '{}',    -- { cle du document attendu : date de réception }
  aux_pourboires    boolean NOT NULL DEFAULT true,
  depart_le         date,
  depart_motif      text,
  acces_coupe_le    timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, membre_id),
  CHECK (fin IS NULL OR debut IS NULL OR fin >= debut),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, membre_id) REFERENCES membres(compte_id, id)
);
CREATE INDEX equipe_fiches_etablissement ON equipe_fiches (etablissement_id);
CREATE TABLE equipe_conges (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('conge', 'maladie', 'absence', 'recuperation')),
  du                date NOT NULL,
  au                date NOT NULL,
  motif             text NOT NULL DEFAULT '',
  statut            text NOT NULL DEFAULT 'demande' CHECK (statut IN ('demande', 'accepte', 'refuse', 'annule')),
  demande_par       uuid,
  decide_par        uuid,
  decide_le         timestamptz,
  reponse           text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  CHECK (au >= du),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES equipe_fiches(compte_id, id) ON DELETE CASCADE
);

-- ---------- Planning (A27)
CREATE TABLE planning_creneaux (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid,                 -- vide : le poste n'est pas encore couvert
  poste             text NOT NULL,
  debut             timestamptz NOT NULL,
  fin               timestamptz NOT NULL,
  pause_minutes     integer NOT NULL DEFAULT 0 CHECK (pause_minutes >= 0),
  note              text,
  publie_le         timestamptz,          -- vide : brouillon, les employés ne le voient pas
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  CHECK (fin > debut),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES equipe_fiches(compte_id, id)
);
CREATE INDEX planning_creneaux_semaine ON planning_creneaux (etablissement_id, debut);
CREATE TABLE planning_modeles (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  creneaux          jsonb NOT NULL DEFAULT '[]',   -- [{ jour 1 à 7, de « 11:00 », a « 15:00 », poste, ficheId, pauseMinutes }]
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (etablissement_id, nom),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE planning_disponibilites (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('indisponible', 'souhait')),
  jour              integer CHECK (jour BETWEEN 1 AND 7),   -- chaque semaine, ce jour-là (1 = lundi)
  date              date,                                    -- ou un jour précis
  de                text CHECK (de ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  a                 text CHECK (a ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  note              text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  CHECK ((jour IS NULL) <> (date IS NULL)),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES equipe_fiches(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE planning_echanges (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id          uuid NOT NULL,
  etablissement_id   uuid NOT NULL,
  creneau_id         uuid NOT NULL,       -- le créneau que le demandeur cède
  de_fiche           uuid NOT NULL,
  vers_fiche         uuid NOT NULL,       -- le collègue qui le reprend
  creneau_retour_id  uuid,                -- le créneau du collègue que le demandeur reprend (vide : simple remplacement)
  message            text,
  statut             text NOT NULL DEFAULT 'propose' CHECK (statut IN ('propose', 'accepte', 'valide', 'refuse', 'annule')),
  decide_par         uuid,
  decide_le          timestamptz,
  reponse            text,
  cree_le            timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, creneau_id) REFERENCES planning_creneaux(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, creneau_retour_id) REFERENCES planning_creneaux(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, de_fiche) REFERENCES equipe_fiches(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, vers_fiche) REFERENCES equipe_fiches(compte_id, id) ON DELETE CASCADE
);

-- ---------- Pointage (A28)
CREATE TABLE pointage_pointages (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  creneau_id        uuid,                 -- le créneau du planning auquel ce pointage répond
  arrivee           timestamptz NOT NULL,
  depart            timestamptz,
  pause_corrigee    integer CHECK (pause_corrigee >= 0),   -- après une correction : remplace les pauses pointées
  source            text NOT NULL CHECK (source IN ('tablette', 'telephone', 'responsable', 'correction')),
  valide_le         timestamptz,
  valide_par        uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  CHECK (depart IS NULL OR depart > arrivee),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES equipe_fiches(compte_id, id),
  FOREIGN KEY (compte_id, creneau_id) REFERENCES planning_creneaux(compte_id, id) ON DELETE SET NULL (creneau_id)
);
-- Une personne n'a qu'un pointage ouvert à la fois.
CREATE UNIQUE INDEX pointage_ouvert ON pointage_pointages (fiche_id) WHERE depart IS NULL;
CREATE INDEX pointage_pointages_semaine ON pointage_pointages (etablissement_id, arrivee);
CREATE TABLE pointage_pauses (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id    uuid NOT NULL,
  pointage_id  uuid NOT NULL,
  debut        timestamptz NOT NULL,
  fin          timestamptz,
  CHECK (fin IS NULL OR fin >= debut),
  FOREIGN KEY (compte_id, pointage_id) REFERENCES pointage_pointages(compte_id, id) ON DELETE CASCADE
);
-- La trace de chaque modification d'une heure pointée : qui, quand, pourquoi (règle A28-R1). On y ajoute, on ne la modifie jamais.
CREATE TABLE pointage_historique (
  id           bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  compte_id    uuid NOT NULL,
  pointage_id  uuid NOT NULL,
  par          uuid,
  le           timestamptz NOT NULL DEFAULT now(),
  motif        text NOT NULL,
  avant        jsonb NOT NULL DEFAULT '{}',
  apres        jsonb NOT NULL DEFAULT '{}',
  FOREIGN KEY (compte_id, pointage_id) REFERENCES pointage_pointages(compte_id, id)
);
CREATE TABLE pointage_corrections (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  pointage_id       uuid,                 -- vide : le pointage a été oublié en entier
  arrivee           timestamptz NOT NULL,
  depart            timestamptz NOT NULL,
  pause_minutes     integer CHECK (pause_minutes >= 0),
  motif             text NOT NULL,
  statut            text NOT NULL DEFAULT 'demandee' CHECK (statut IN ('demandee', 'acceptee', 'refusee')),
  demande_par       uuid,
  decide_par        uuid,
  decide_le         timestamptz,
  reponse           text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  CHECK (depart > arrivee),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES equipe_fiches(compte_id, id),
  FOREIGN KEY (compte_id, pointage_id) REFERENCES pointage_pointages(compte_id, id)
);

-- ---------- Tâches et consignes (A31)
CREATE TABLE tache_listes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  sorte             text NOT NULL DEFAULT 'autre' CHECK (sorte IN ('ouverture', 'fermeture', 'nettoyage', 'autre')),
  heure_limite      text CHECK (heure_limite ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  supprime_le       timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE tache_taches (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  liste_id          uuid,
  titre             text NOT NULL,
  detail            text NOT NULL DEFAULT '',
  fiche_id          uuid,                 -- la tâche est à une personne…
  poste             text,                 -- … ou à un poste
  recurrence        text NOT NULL DEFAULT 'jour' CHECK (recurrence IN ('une-fois', 'jour', 'semaine', 'mois')),
  jour_semaine      integer CHECK (jour_semaine BETWEEN 1 AND 7),
  jour_mois         integer CHECK (jour_mois BETWEEN 1 AND 31),
  date              date,                 -- pour une tâche à faire une fois
  heure_limite      text CHECK (heure_limite ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  ordre             integer NOT NULL DEFAULT 0,
  supprime_le       timestamptz,
  cree_par          uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, liste_id) REFERENCES tache_listes(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES equipe_fiches(compte_id, id)
);
-- Une tâche cochée garde le nom de la personne et l'heure (règle A31-R1). Décochée, la ligne reste, marquée annulée.
CREATE TABLE tache_faites (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id    uuid NOT NULL,
  tache_id     uuid NOT NULL,
  jour         date NOT NULL,             -- le jour pour lequel la tâche était à faire
  fait_par     uuid,
  fait_par_nom text NOT NULL,
  fait_le      timestamptz NOT NULL DEFAULT now(),
  commentaire  text,
  annule_le    timestamptz,
  annule_par   uuid,
  FOREIGN KEY (compte_id, tache_id) REFERENCES tache_taches(compte_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX tache_faite_une_fois ON tache_faites (tache_id, jour) WHERE annule_le IS NULL;
-- Une tâche en retard n'est signalée qu'une fois par jour.
CREATE TABLE tache_signalements (
  compte_id  uuid NOT NULL,
  tache_id   uuid NOT NULL,
  jour       date NOT NULL,
  le         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tache_id, jour),
  FOREIGN KEY (compte_id, tache_id) REFERENCES tache_taches(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE tache_transmissions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  texte             text NOT NULL,
  service           text CHECK (service IN ('midi', 'soir')),
  par               uuid,
  par_nom           text NOT NULL,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE tache_transmission_lues (
  compte_id        uuid NOT NULL,
  transmission_id  uuid NOT NULL,
  membre_id        uuid NOT NULL,
  lu_le            timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (transmission_id, membre_id),
  FOREIGN KEY (compte_id, transmission_id) REFERENCES tache_transmissions(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, membre_id) REFERENCES membres(compte_id, id)
);

-- ---------- Annonces (A32)
CREATE TABLE annonce_annonces (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  titre             text NOT NULL,
  texte             text NOT NULL DEFAULT '',
  sorte             text NOT NULL DEFAULT 'consigne' CHECK (sorte IN ('consigne', 'plat-du-jour', 'rupture', 'retour', 'remplacement')),
  cible             text NOT NULL DEFAULT 'tous' CHECK (cible IN ('tous', 'salle', 'cuisine')),
  importante        boolean NOT NULL DEFAULT false,
  debut             timestamptz NOT NULL DEFAULT now(),
  fin               timestamptz,
  origine           text NOT NULL DEFAULT 'manuelle' CHECK (origine IN ('manuelle', 'carte')),
  reference         text,                 -- pour une rupture : l'ingrédient, afin de la refermer à son retour
  par               uuid,
  supprime_le       timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  CHECK (fin IS NULL OR fin > debut),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX annonce_annonces_etablissement ON annonce_annonces (etablissement_id, debut);
CREATE TABLE annonce_lectures (
  compte_id   uuid NOT NULL,
  annonce_id  uuid NOT NULL,
  membre_id   uuid NOT NULL,
  lu_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (annonce_id, membre_id),
  FOREIGN KEY (compte_id, annonce_id) REFERENCES annonce_annonces(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, membre_id) REFERENCES membres(compte_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['equipe_reglages','equipe_fiches','equipe_conges','planning_creneaux','planning_modeles','planning_disponibilites','planning_echanges',
                           'pointage_pointages','pointage_pauses','pointage_historique','pointage_corrections',
                           'tache_listes','tache_taches','tache_faites','tache_signalements','tache_transmissions','tache_transmission_lues','annonce_annonces','annonce_lectures'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO feedy_app', t);
  END LOOP;
END $$;
-- La trace des heures modifiées ne se modifie pas et ne s'efface pas.
REVOKE UPDATE, DELETE ON pointage_historique FROM feedy_app;
