-- Quatre apps de métier : Livraison (A07), Borne de commande (A46), Hôtels (A48), Site du restaurant (A13).
-- Elles ne créent aucune autre sorte de commande : tout passe par la table « commandes » et le moteur commun.

-- La borne est une sorte d'appareil de plus (Matériel, A51).
ALTER TABLE appareils DROP CONSTRAINT appareils_sorte_check;
ALTER TABLE appareils ADD CONSTRAINT appareils_sorte_check CHECK (sorte IN ('imprimante', 'ecran-cuisine', 'tablette', 'telephone', 'terminal', 'borne'));

-- Les réglages des trois apps, un par établissement (le site a les siens, plus bas).
CREATE TABLE metiers_reglages (
  etablissement_id  uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  livraison         jsonb NOT NULL DEFAULT '{}',   -- commandes par tournée, délai par course
  borne             jsonb NOT NULL DEFAULT '{}',   -- suggestions, langues, délai d'inactivité, sur place / à emporter
  hotels            jsonb NOT NULL DEFAULT '{}',   -- logiciel de l'hôtel relié, plafond d'essais
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

-- ---------- Livraison (A07)
-- Un livreur est une fiche de l'équipe désignée pour livrer.
CREATE TABLE liv_livreurs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  fiche_id          uuid NOT NULL,
  vehicule          text,
  actif             boolean NOT NULL DEFAULT true,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, fiche_id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, fiche_id) REFERENCES equipe_fiches(compte_id, id)
);
-- Une tournée regroupe plusieurs commandes pour un livreur.
CREATE TABLE liv_tournees (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  livreur_id        uuid NOT NULL,
  etat              text NOT NULL DEFAULT 'preparation' CHECK (etat IN ('preparation', 'en-route', 'terminee')),
  cree_le           timestamptz NOT NULL DEFAULT now(),
  partie_le         timestamptz,
  terminee_le       timestamptz,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, livreur_id) REFERENCES liv_livreurs(compte_id, id)
);
-- Une course : une commande confiée à un livreur. Un échec garde sa ligne ; la commande peut être confiée de nouveau.
CREATE TABLE liv_courses (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  commande_id       uuid NOT NULL,
  livreur_id        uuid NOT NULL,
  tournee_id        uuid,
  rang              integer NOT NULL DEFAULT 0,    -- l'ordre dans la tournée
  etape             text NOT NULL DEFAULT 'attribuee' CHECK (etape IN ('attribuee', 'partie', 'livree', 'echec')),
  code              text NOT NULL,                 -- le code donné au client, que le livreur demande à la remise
  preuve            text CHECK (preuve IN ('code', 'note')),
  preuve_note       text,
  echec_raison      text,
  jeton             text NOT NULL UNIQUE,          -- le lien de suivi du client : il ne montre que cette course
  arrivee_estimee   timestamptz,
  arrivee_saisie    boolean NOT NULL DEFAULT false, -- saisie à la main : le départ ne la recalcule pas
  attribuee_le      timestamptz NOT NULL DEFAULT now(),
  partie_le         timestamptz,
  livree_le         timestamptz,
  echec_le          timestamptz,
  frais_dus         integer NOT NULL DEFAULT 0 CHECK (frais_dus >= 0),   -- frais de livraison à encaisser (commande pas payée en ligne)
  encaisse_moyen    text,
  encaisse_montant  integer NOT NULL DEFAULT 0,
  frais_encaisses   integer NOT NULL DEFAULT 0,
  par               uuid,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id),
  FOREIGN KEY (compte_id, livreur_id) REFERENCES liv_livreurs(compte_id, id),
  FOREIGN KEY (compte_id, tournee_id) REFERENCES liv_tournees(compte_id, id)
);
-- Une commande n'est confiée qu'à un livreur à la fois.
CREATE UNIQUE INDEX liv_courses_en_cours ON liv_courses (commande_id) WHERE etape IN ('attribuee', 'partie');
CREATE INDEX liv_courses_livreur ON liv_courses (livreur_id, etape);

-- ---------- Borne de commande (A46)
-- Une borne est une ligne de « appareils » (sorte « borne ») ; ceci garde son état de service.
CREATE TABLE bornes (
  appareil_id       uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  hors_service      boolean NOT NULL DEFAULT false,
  message           text,
  FOREIGN KEY (compte_id, appareil_id) REFERENCES appareils(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Ce qui rattache une commande à sa borne : la commande reste une commande comme les autres.
CREATE TABLE borne_commandes (
  commande_id       uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  appareil_id       uuid NOT NULL,
  lieu              text NOT NULL CHECK (lieu IN ('sur-place', 'emporter')),
  paiement_id       uuid,
  langue            text,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id),
  FOREIGN KEY (compte_id, appareil_id) REFERENCES appareils(compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

-- ---------- Hôtels (A48)
CREATE TABLE hotel_chambres (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  numero            text NOT NULL,
  jeton             text NOT NULL UNIQUE,          -- ce que porte le code QR de la chambre
  supprime_le       timestamptz,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX hotel_chambres_numero ON hotel_chambres (etablissement_id, lower(numero)) WHERE supprime_le IS NULL;
CREATE TABLE hotel_sejours (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  chambre_id        uuid NOT NULL,
  client_nom        text NOT NULL,
  arrivee           date NOT NULL,
  depart            date NOT NULL,
  formule           text NOT NULL DEFAULT 'chambre-seule' CHECK (formule IN ('chambre-seule', 'petit-dejeuner', 'demi-pension', 'pension-complete')),
  personnes         integer NOT NULL DEFAULT 1 CHECK (personnes >= 1),
  termine_le        timestamptz,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  CHECK (depart >= arrivee),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, chambre_id) REFERENCES hotel_chambres(compte_id, id)
);
CREATE INDEX hotel_sejours_chambre ON hotel_sejours (chambre_id, arrivee);
-- Une commande passée depuis une chambre.
CREATE TABLE hotel_commandes (
  commande_id       uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  chambre_id        uuid NOT NULL,
  sejour_id         uuid NOT NULL,
  lieu              text NOT NULL CHECK (lieu IN ('chambre', 'restaurant')),
  repas             text CHECK (repas IN ('petit-dejeuner', 'dejeuner', 'diner')),
  compris           boolean NOT NULL DEFAULT false,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id),
  FOREIGN KEY (compte_id, chambre_id) REFERENCES hotel_chambres(compte_id, id),
  FOREIGN KEY (compte_id, sejour_id) REFERENCES hotel_sejours(compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Ce qui est arrivé sur la chambre. On y ajoute, on n'y modifie rien : « porte » = une addition portée sur la chambre (une vente) ;
-- « compris » = un repas compris dans le séjour, suivi à part des ventes (règle A48-R2).
CREATE TABLE hotel_portees (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  sejour_id         uuid NOT NULL,
  commande_id       uuid NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('porte', 'compris')),
  montant           integer NOT NULL CHECK (montant >= 0),
  repas             text CHECK (repas IN ('petit-dejeuner', 'dejeuner', 'diner')),
  jour              date NOT NULL,
  libelle           text NOT NULL,
  reference         text,                          -- la référence rendue par le logiciel de l'hôtel
  envoye_le         timestamptz,                   -- vide : pas relié, la ligne n'est que sur la note de Feedy
  par               uuid,
  le                timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, sejour_id) REFERENCES hotel_sejours(compte_id, id),
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Un repas compris par séjour, par jour et par sorte de repas.
CREATE UNIQUE INDEX hotel_portees_compris ON hotel_portees (sejour_id, jour, repas) WHERE sorte = 'compris';
CREATE INDEX hotel_portees_sejour ON hotel_portees (sejour_id, le);
-- Les vérifications ratées : elles servent à limiter les essais de noms.
CREATE TABLE hotel_refus (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  chambre_id        uuid NOT NULL,
  le                timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, chambre_id) REFERENCES hotel_chambres(compte_id, id)
);

-- ---------- Site du restaurant (A13)
CREATE TABLE site_reglages (
  etablissement_id  uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  slug              text UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),   -- ce que porte l'adresse publique : /s/<slug>
  actif             boolean NOT NULL DEFAULT false,
  domaine           text,                          -- seulement enregistré : le branchement d'un vrai nom de domaine n'existe pas
  logo              text,
  presentation      text NOT NULL DEFAULT '',
  histoire          text NOT NULL DEFAULT '',
  equipe            jsonb NOT NULL DEFAULT '[]',   -- [{ nom, role, photo }]
  photos            jsonb NOT NULL DEFAULT '[]',   -- [{ url, legende }] : des fichiers déjà déposés
  pages             jsonb NOT NULL DEFAULT '["accueil","carte","horaires","contact"]',
  langues           jsonb NOT NULL DEFAULT '[]',
  traductions       jsonb NOT NULL DEFAULT '{}',   -- { en: { presentation, histoire, description } }
  cuisine           text,                          -- « cuisine bistronomique » : lu par les moteurs de recherche
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX site_reglages_domaine ON site_reglages (lower(domaine)) WHERE domaine IS NOT NULL;
CREATE TABLE site_annonces (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  sorte             text NOT NULL DEFAULT 'info' CHECK (sorte IN ('fermeture', 'soiree', 'menu', 'info')),
  titre             text NOT NULL,
  texte             text NOT NULL DEFAULT '',
  debut             date,                          -- vide : visible tout de suite
  fin               date,                          -- vide : visible jusqu'à ce qu'on la retire
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['metiers_reglages','liv_livreurs','liv_tournees','liv_courses','bornes','borne_commandes','hotel_chambres','hotel_sejours','hotel_commandes','hotel_portees','hotel_refus','site_reglages','site_annonces'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON metiers_reglages, bornes, site_reglages, site_annonces TO feedy_app;
GRANT SELECT, INSERT, UPDATE ON liv_livreurs, liv_tournees, liv_courses, borne_commandes, hotel_chambres, hotel_sejours TO feedy_app;   -- on désactive, on ne supprime pas
GRANT SELECT, INSERT ON hotel_commandes, hotel_portees, hotel_refus TO feedy_app;                                                       -- ni modification ni suppression
GRANT DELETE ON hotel_refus TO feedy_app;                                                                                              -- sauf le nettoyage des essais anciens

-- Le client arrive sans compte. Ces fonctions disent de quoi il s'agit, et rien d'autre.
CREATE FUNCTION borne_du_jeton(p_jeton text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, appareil_id uuid, nom text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT a.compte_id, a.etablissement_id, a.id, a.nom FROM appareils a WHERE a.jeton = p_jeton AND a.sorte = 'borne' AND a.supprime_le IS NULL $$;
CREATE FUNCTION chambre_du_jeton(p_jeton text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, chambre_id uuid, numero text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT c.compte_id, c.etablissement_id, c.id, c.numero FROM hotel_chambres c WHERE c.jeton = p_jeton AND c.supprime_le IS NULL $$;
CREATE FUNCTION site_du_slug(p_slug text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, actif boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT s.compte_id, s.etablissement_id, s.actif FROM site_reglages s WHERE s.slug = p_slug $$;
CREATE FUNCTION course_du_jeton(p_jeton text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, course_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT c.compte_id, c.etablissement_id, c.id FROM liv_courses c WHERE c.jeton = p_jeton $$;
REVOKE ALL ON FUNCTION borne_du_jeton(text), chambre_du_jeton(text), site_du_slug(text), course_du_jeton(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION borne_du_jeton(text), chambre_du_jeton(text), site_du_slug(text), course_du_jeton(text) TO feedy_app;
