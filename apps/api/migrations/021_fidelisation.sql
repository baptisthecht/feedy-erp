-- Faire revenir les clients : Fidélité et cartes cadeaux (A15), Campagnes (A34), Soirées à thème (A18), Événements (A35).

-- ===================================================================== Fidélité et cartes cadeaux (A15)

-- La règle de gain, au choix du restaurant : des points par euro payé, ou des tampons par visite.
CREATE TABLE fid_reglages (
  etablissement_id    uuid PRIMARY KEY,
  compte_id           uuid NOT NULL,
  mode                text NOT NULL DEFAULT 'points' CHECK (mode IN ('points', 'tampons')),
  points_par_euro     integer NOT NULL DEFAULT 1 CHECK (points_par_euro BETWEEN 1 AND 1000),
  tampons_par_visite  integer NOT NULL DEFAULT 1 CHECK (tampons_par_visite BETWEEN 1 AND 10),
  visite_minimum      integer NOT NULL DEFAULT 0 CHECK (visite_minimum >= 0),     -- montant payé en dessous duquel une visite ne donne pas de tampon
  validite_mois       integer CHECK (validite_mois IS NULL OR validite_mois BETWEEN 1 AND 120),   -- sans valeur : les points ne périment pas
  carte_validite_mois integer NOT NULL DEFAULT 12 CHECK (carte_validite_mois BETWEEN 1 AND 120),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Ce qu'on peut obtenir contre des points ou des tampons : une réduction en euros ou en pourcentage sur l'addition.
CREATE TABLE fid_recompenses (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  cout              integer NOT NULL CHECK (cout > 0),
  sorte             text NOT NULL CHECK (sorte IN ('montant', 'pourcent')),
  valeur            integer NOT NULL CHECK (valeur > 0),         -- centimes, ou pourcentage
  actif             boolean NOT NULL DEFAULT true,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Le registre des points : on ajoute, on ne corrige jamais une ligne. Le solde est la somme (avec la péremption).
CREATE TABLE fid_mouvements (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('gain', 'recompense')),
  points            integer NOT NULL CHECK (points <> 0),        -- positif pour un gain, négatif pour une récompense
  commande_id       uuid,
  note              text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id)
);
CREATE INDEX fid_mouvements_fiche ON fid_mouvements (fiche_id, id);
-- Une addition ne donne des points qu'une fois, même si l'événement est rejoué.
CREATE UNIQUE INDEX fid_un_gain_par_addition ON fid_mouvements (commande_id) WHERE sorte = 'gain';
-- La trace d'une récompense utilisée sur une addition (règle A15-R3).
CREATE TABLE fid_utilisations (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  recompense_id     uuid NOT NULL,
  nom               text NOT NULL,
  cout              integer NOT NULL,
  commande_id       uuid NOT NULL,
  remise            integer NOT NULL,                            -- ce que la récompense a retiré de l'addition, en centimes
  cree_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id)
);
-- À quel client appartient une addition : choisi en salle ou en caisse, par le téléphone ou l'e-mail.
CREATE TABLE fid_rattachements (
  commande_id       uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id)
);
-- Le lien que le client reçoit par e-mail pour voir son solde et son historique, sans appli ni compte.
CREATE TABLE fid_acces (
  empreinte         text PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  expire_le         timestamptz NOT NULL,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id)
);
-- Les cartes cadeaux : un paiement d'avance (règle A15-R1).
CREATE TABLE fid_cartes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id           uuid NOT NULL,
  etablissement_id    uuid NOT NULL,
  code                text NOT NULL UNIQUE,
  valeur              integer NOT NULL CHECK (valeur > 0),
  expire_le           timestamptz NOT NULL,
  etat                text NOT NULL CHECK (etat IN ('a-payer', 'active', 'annulee')),
  origine             text NOT NULL CHECK (origine IN ('equipe', 'en-ligne')),
  acheteur_nom        text,
  acheteur_email      text,
  destinataire_nom    text,
  destinataire_email  text,
  message             text,
  reference_paiement  text,
  vendue_le           timestamptz,
  cree_le             timestamptz NOT NULL DEFAULT now(),
  par                 uuid,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Les mouvements d'une carte, en ajout seul : le solde est la somme. Jamais négatif.
CREATE TABLE fid_cartes_mouvements (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  carte_id          uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('achat', 'utilisation', 'annulation')),
  montant           integer NOT NULL CHECK (montant <> 0),       -- positif à l'achat, négatif quand on dépense ou qu'on annule
  commande_id       uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  FOREIGN KEY (compte_id, carte_id) REFERENCES fid_cartes(compte_id, id)
);
CREATE INDEX fid_cartes_mouvements_carte ON fid_cartes_mouvements (carte_id, id);
-- Même si un service se trompait, la base refuse de rendre un solde négatif ; la carte est verrouillée le temps de vérifier.
CREATE FUNCTION fid_carte_solde_non_negatif() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM fid_cartes WHERE id = NEW.carte_id FOR UPDATE;
  IF (SELECT coalesce(sum(montant), 0) FROM fid_cartes_mouvements WHERE carte_id = NEW.carte_id) + NEW.montant < 0 THEN
    RAISE EXCEPTION 'Le solde d''une carte cadeau ne peut pas être négatif.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fid_carte_solde BEFORE INSERT ON fid_cartes_mouvements FOR EACH ROW EXECUTE FUNCTION fid_carte_solde_non_negatif();

-- Le client arrive sans compte avec le lien reçu par e-mail : cette fonction dit à quelle fiche il correspond, et rien d'autre.
CREATE FUNCTION fid_acces_du_lien(p_empreinte text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, fiche_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT a.compte_id, a.etablissement_id, a.fiche_id FROM fid_acces a WHERE a.empreinte = p_empreinte AND a.expire_le > now() $$;

-- ===================================================================== Campagnes (A34)

CREATE TABLE camp_reglages (
  etablissement_id  uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  expediteur_nom    text,                                        -- sans valeur : le nom du restaurant
  adresse_reponse   text,
  frequence_max     integer NOT NULL DEFAULT 2 CHECK (frequence_max BETWEEN 1 AND 50),
  frequence_jours   integer NOT NULL DEFAULT 30 CHECK (frequence_jours BETWEEN 1 AND 365),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE camp_modeles (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  canal             text NOT NULL CHECK (canal IN ('email', 'sms')),
  sujet             text NOT NULL DEFAULT '',
  corps             text NOT NULL,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE camp_campagnes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  nom               text NOT NULL,
  canal             text NOT NULL CHECK (canal IN ('email', 'sms')),
  groupe            text NOT NULL CHECK (groupe IN ('habitues', 'perdus', 'anniversaire', 'tous')),
  parametre         integer CHECK (parametre IS NULL OR parametre > 0),   -- habitués : nombre de visites ; perdus de vue : nombre de mois
  sujet             text NOT NULL DEFAULT '',
  corps             text NOT NULL,
  etat              text NOT NULL DEFAULT 'brouillon' CHECK (etat IN ('brouillon', 'programmee', 'envoyee', 'active', 'en-pause', 'annulee')),
  automatique       boolean NOT NULL DEFAULT false,
  programmee_le     timestamptz,
  heure             integer NOT NULL DEFAULT 10 CHECK (heure BETWEEN 0 AND 23),   -- automatique : pas avant cette heure, à l'heure du restaurant
  renvoi_jours      integer CHECK (renvoi_jours IS NULL OR renvoi_jours > 0),     -- automatique : délai avant de réécrire au même client
  fenetre_jours     integer NOT NULL DEFAULT 7 CHECK (fenetre_jours BETWEEN 1 AND 60),   -- pendant combien de jours une réservation est attribuée à la campagne
  envoyee_le        timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Chaque message écrit à un client. En ajout seul : sert à la fréquence maximale, au résultat et au lien de désinscription.
CREATE TABLE camp_envois (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  campagne_id       uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  canal             text NOT NULL CHECK (canal IN ('email', 'sms')),
  envoye_le         timestamptz NOT NULL DEFAULT now(),
  lien_empreinte    text NOT NULL UNIQUE,
  FOREIGN KEY (compte_id, campagne_id) REFERENCES camp_campagnes(compte_id, id),
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id)
);
CREATE INDEX camp_envois_fiche ON camp_envois (fiche_id, envoye_le);
CREATE INDEX camp_envois_campagne ON camp_envois (campagne_id);
-- Le jour et le mois de l'anniversaire d'un client, jamais l'année.
CREATE TABLE camp_anniversaires (
  fiche_id          uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  mois              integer NOT NULL CHECK (mois BETWEEN 1 AND 12),
  jour              integer NOT NULL CHECK (jour BETWEEN 1 AND 31),
  FOREIGN KEY (compte_id, fiche_id) REFERENCES client_fiches(compte_id, id)
);

-- Le client se désinscrit avec le lien de son message, sans compte : cette fonction dit quelle fiche et quel canal, et rien d'autre.
CREATE FUNCTION camp_desinscription_du_lien(p_empreinte text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, fiche_id uuid, canal text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT e.compte_id, e.etablissement_id, e.fiche_id, e.canal FROM camp_envois e WHERE e.lien_empreinte = p_empreinte $$;
-- Les campagnes à traiter maintenant, tous comptes confondus : programmées dont l'heure est venue, automatiques en route. Ne rend que des identifiants.
CREATE FUNCTION camp_a_traiter(p_maintenant timestamptz)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, campagne_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT c.compte_id, c.etablissement_id, c.id FROM camp_campagnes c
   WHERE ((c.etat = 'programmee' AND c.programmee_le <= p_maintenant) OR (c.etat = 'active' AND c.automatique))
     AND EXISTS (SELECT 1 FROM apps_actives a WHERE a.etablissement_id = c.etablissement_id AND a.app = 'campagnes')
   ORDER BY c.cree_le LIMIT 500 $$;

-- ===================================================================== Soirées à thème (A18)

CREATE TABLE soir_soirees (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  jeton             text NOT NULL UNIQUE,                          -- l'adresse de la page à partager
  titre             text NOT NULL,
  description       text NOT NULL DEFAULT '',
  debut             timestamptz NOT NULL,
  menu              text NOT NULL,
  prix              integer NOT NULL CHECK (prix >= 0),            -- par place, toutes taxes comprises, en centimes
  places            integer NOT NULL CHECK (places > 0),
  places_vendues    integer NOT NULL DEFAULT 0,
  fin_ventes        timestamptz NOT NULL,
  options           jsonb NOT NULL DEFAULT '[]',                   -- accord mets et vins, menu végétarien : { nom, supplement }
  regle             text NOT NULL DEFAULT 'remboursable' CHECK (regle IN ('remboursable', 'non-remboursable')),
  limite_annulation timestamptz,                                   -- jusqu'à quand un client peut annuler et être remboursé
  etat              text NOT NULL DEFAULT 'brouillon' CHECK (etat IN ('brouillon', 'publiee', 'annulee')),
  raison_annulation text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  -- règle A18-R1 : c'est la base qui garantit que les places vendues ne dépassent jamais les places
  CONSTRAINT soir_places_vendues_ok CHECK (places_vendues >= 0 AND places_vendues <= places),
  CHECK (fin_ventes <= debut)
);
CREATE TABLE soir_billets (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id           uuid NOT NULL,
  etablissement_id    uuid NOT NULL,
  soiree_id           uuid NOT NULL,
  empreinte           text NOT NULL UNIQUE,                        -- du lien du client
  code                text NOT NULL UNIQUE,                        -- à montrer à l'arrivée
  fiche_id            uuid,
  nom                 text NOT NULL,
  email               text,
  telephone           text,
  places              integer NOT NULL CHECK (places > 0),
  choix               jsonb NOT NULL DEFAULT '[]',                 -- les options prises : { nom, quantite, supplement }
  montant             integer NOT NULL CHECK (montant >= 0),
  etat                text NOT NULL CHECK (etat IN ('a-payer', 'paye', 'arrive', 'annule', 'expire')),
  rembourse           integer NOT NULL DEFAULT 0 CHECK (rembourse >= 0),
  reference_paiement  text,
  retenu_jusqu_au     timestamptz,                                 -- les places d'un billet à payer sont retenues un quart d'heure
  paye_le             timestamptz,
  arrive_le           timestamptz,
  annule_le           timestamptz,
  cree_le             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, soiree_id) REFERENCES soir_soirees(compte_id, id)
);
CREATE INDEX soir_billets_soiree ON soir_billets (soiree_id, etat);
CREATE FUNCTION soiree_du_jeton(p_jeton text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, soiree_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT s.compte_id, s.etablissement_id, s.id FROM soir_soirees s WHERE s.jeton = p_jeton AND s.etat <> 'brouillon' $$;
CREATE FUNCTION soiree_billet_du_lien(p_empreinte text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, billet_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT b.compte_id, b.etablissement_id, b.id FROM soir_billets b WHERE b.empreinte = p_empreinte $$;

-- ===================================================================== Événements (A35)

CREATE TABLE evt_reglages (
  etablissement_id    uuid PRIMARY KEY,
  compte_id           uuid NOT NULL,
  acompte_pourcent    integer NOT NULL DEFAULT 30 CHECK (acompte_pourcent BETWEEN 0 AND 100),
  validite_devis_jours integer NOT NULL DEFAULT 14 CHECK (validite_devis_jours BETWEEN 1 AND 120),
  conditions          text NOT NULL DEFAULT '',                    -- conditions d'acompte et d'annulation, reprises sur chaque devis
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE evt_evenements (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('groupe', 'privatisation', 'traiteur')),
  etat              text NOT NULL DEFAULT 'demande' CHECK (etat IN ('demande', 'devis-envoye', 'accepte', 'confirme', 'passe', 'annule')),
  fiche_id          uuid,
  nom               text NOT NULL,
  email             text,
  telephone         text,
  date_evenement    date NOT NULL,
  heure             text,
  convives          integer NOT NULL CHECK (convives > 0),
  lieu              text,                                          -- traiteur : l'adresse de livraison
  message           text,
  origine           text NOT NULL CHECK (origine IN ('equipe', 'en-ligne')),
  raison_annulation text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX evt_evenements_date ON evt_evenements (etablissement_id, date_evenement);
-- Règle A35-R1, pour la date : un devis accepté bloque la date. Deux privatisations ne tiennent pas le même jour.
CREATE UNIQUE INDEX evt_privatisation_par_date ON evt_evenements (etablissement_id, date_evenement) WHERE sorte = 'privatisation' AND etat IN ('accepte', 'confirme');
CREATE TABLE evt_devis (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  evenement_id      uuid NOT NULL,
  version           integer NOT NULL,
  lignes            jsonb NOT NULL,                                -- libellé, quantité, prix unitaire TTC, taux, plat de la carte éventuel
  tva               jsonb NOT NULL,
  total_ttc         integer NOT NULL,
  total_ht          integer NOT NULL,
  acompte_pourcent  integer NOT NULL CHECK (acompte_pourcent BETWEEN 0 AND 100),
  conditions        text NOT NULL DEFAULT '',
  etat              text NOT NULL DEFAULT 'brouillon' CHECK (etat IN ('brouillon', 'envoye', 'accepte', 'refuse', 'remplace')),
  empreinte         text UNIQUE,                                   -- du lien envoyé au client
  valable_jusqu_au  timestamptz,
  envoye_le         timestamptz,
  accepte_le        timestamptz,
  accepte_par       text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  UNIQUE (compte_id, id),
  UNIQUE (evenement_id, version),
  FOREIGN KEY (compte_id, evenement_id) REFERENCES evt_evenements(compte_id, id)
);
-- Un devis envoyé ne change plus : pour le modifier, on en fait une nouvelle version.
CREATE FUNCTION evt_devis_fige() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.etat <> 'brouillon' AND (NEW.lignes, NEW.tva, NEW.total_ttc, NEW.total_ht, NEW.acompte_pourcent, NEW.conditions) IS DISTINCT FROM (OLD.lignes, OLD.tva, OLD.total_ttc, OLD.total_ht, OLD.acompte_pourcent, OLD.conditions) THEN
    RAISE EXCEPTION 'Un devis envoyé ne se modifie pas : faites-en une nouvelle version.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER evt_devis_fige BEFORE UPDATE ON evt_devis FOR EACH ROW EXECUTE FUNCTION evt_devis_fige();
-- L'acompte : un modèle seulement, aucun paiement réel. L'équipe note quand elle l'a reçu.
CREATE TABLE evt_acomptes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  evenement_id      uuid NOT NULL,
  devis_id          uuid NOT NULL,
  montant           integer NOT NULL CHECK (montant >= 0),
  etat              text NOT NULL DEFAULT 'a-recevoir' CHECK (etat IN ('a-recevoir', 'recu')),
  moyen             text,
  recu_le           timestamptz,
  par               uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, evenement_id) REFERENCES evt_evenements(compte_id, id),
  FOREIGN KEY (compte_id, devis_id) REFERENCES evt_devis(compte_id, id)
);
-- Ce qu'il reste à faire avant le jour J, en plus de ce que Feedy déduit de l'état de l'événement.
CREATE TABLE evt_taches (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  evenement_id      uuid NOT NULL,
  libelle           text NOT NULL,
  echeance          date,
  fait_le           timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, evenement_id) REFERENCES evt_evenements(compte_id, id)
);
CREATE FUNCTION devis_du_lien(p_empreinte text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, devis_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT d.compte_id, d.etablissement_id, d.id FROM evt_devis d WHERE d.empreinte = p_empreinte $$;

-- ===================================================================== Séparation des restaurants et droits d'accès

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fid_reglages','fid_recompenses','fid_mouvements','fid_utilisations','fid_rattachements','fid_acces','fid_cartes','fid_cartes_mouvements',
                           'camp_reglages','camp_modeles','camp_campagnes','camp_envois','camp_anniversaires',
                           'soir_soirees','soir_billets','evt_reglages','evt_evenements','evt_devis','evt_acomptes','evt_taches'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON fid_reglages, fid_recompenses, fid_rattachements, fid_acces, fid_cartes, camp_reglages, camp_modeles, camp_campagnes, camp_anniversaires, evt_reglages, evt_taches TO feedy_app;
GRANT SELECT, INSERT, UPDATE ON soir_soirees, soir_billets, evt_evenements, evt_devis, evt_acomptes TO feedy_app;
-- ce qui ne se corrige pas : le registre des points, la trace des récompenses, les mouvements des cartes, les messages envoyés
GRANT SELECT, INSERT ON fid_mouvements, fid_utilisations, fid_cartes_mouvements, camp_envois TO feedy_app;
REVOKE ALL ON FUNCTION fid_acces_du_lien(text), camp_desinscription_du_lien(text), camp_a_traiter(timestamptz), soiree_du_jeton(text), soiree_billet_du_lien(text), devis_du_lien(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fid_acces_du_lien(text), camp_desinscription_du_lien(text), camp_a_traiter(timestamptz), soiree_du_jeton(text), soiree_billet_du_lien(text), devis_du_lien(text) TO feedy_app;
