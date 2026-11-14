-- Les Avis (A14) : demander un avis après la visite, le relier à la visite, y répondre.

CREATE TABLE avis_reglages (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL PRIMARY KEY,
  delai_jours       integer NOT NULL DEFAULT 1 CHECK (delai_jours BETWEEN 0 AND 7),     -- « le lendemain »
  heure             integer NOT NULL DEFAULT 10 CHECK (heure BETWEEN 0 AND 23),           -- « à 10 h », heure du restaurant
  canal             text NOT NULL DEFAULT 'email' CHECK (canal IN ('email')),             -- le SMS n'existe pas encore
  sujet             text,
  message           text,                                                                 -- {prenom} {restaurant} {lien}
  lien_google       text,                                                                 -- où le client peut publier son avis
  seuil_alerte      integer NOT NULL DEFAULT 2 CHECK (seuil_alerte BETWEEN 1 AND 4),      -- une note égale ou inférieure prévient le gérant
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Une demande par visite (règle A14-R3). Une visite écartée est notée avec sa raison : on ne la réexamine pas.
CREATE TABLE avis_demandes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  commande_id       uuid NOT NULL UNIQUE,
  fiche_id          uuid,
  email             text,                                    -- effacé dès que le client a répondu
  etat              text NOT NULL CHECK (etat IN ('envoyee', 'repondue', 'ecartee')),
  raison            text,                                    -- pour une visite écartée
  empreinte         text UNIQUE,                             -- le lien à usage unique : on ne garde que son empreinte
  cree_le           timestamptz NOT NULL DEFAULT now(),
  repondue_le       timestamptz,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX avis_demandes_etablissement ON avis_demandes (etablissement_id, cree_le);
-- L'avis, relié à la visite : la table, le serveur et les plats sont recopiés au moment de la réponse.
CREATE TABLE avis (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  demande_id        uuid NOT NULL UNIQUE,
  commande_id       uuid NOT NULL,
  fiche_id          uuid,
  note              integer NOT NULL CHECK (note BETWEEN 1 AND 5),
  commentaire       text,
  visite_le         timestamptz NOT NULL,
  table_nom         text,
  serveur_id        uuid,
  plats             jsonb NOT NULL DEFAULT '[]',
  reponse           text,                                    -- la réponse du restaurant, gardée chez Feedy
  reponse_le        timestamptz,
  reponse_par       uuid,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, demande_id) REFERENCES avis_demandes(compte_id, id)
);
CREATE INDEX avis_etablissement ON avis (etablissement_id, cree_le);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['avis_reglages','avis_demandes','avis'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON avis_reglages TO feedy_app;
GRANT SELECT, INSERT, UPDATE ON avis_demandes TO feedy_app;
GRANT SELECT, INSERT ON avis TO feedy_app;
GRANT UPDATE (reponse, reponse_le, reponse_par) ON avis TO feedy_app;     -- la note et le commentaire du client ne se modifient jamais

-- Le client arrive sans compte, avec le lien reçu par e-mail : cette fonction dit de quelle demande il s'agit, et rien d'autre.
CREATE FUNCTION avis_demande_du_lien(p_empreinte text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, demande_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT d.compte_id, d.etablissement_id, d.id FROM avis_demandes d WHERE d.empreinte = p_empreinte $$;

-- Les visites terminées depuis peu, sans demande, dans les établissements où l'app est active, tous restaurants confondus. Elle ne rend que des identifiants.
-- Le moment exact de l'envoi (le lendemain à 10 h, par défaut) se décide ensuite, établissement par établissement.
CREATE FUNCTION avis_visites_a_examiner()
RETURNS TABLE (compte_id uuid, commande_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT c.compte_id, c.id FROM commandes c
   JOIN apps_actives a ON a.etablissement_id = c.etablissement_id AND a.app = 'avis'
   WHERE c.fermee_le IS NOT NULL AND c.fermee_le > now() - interval '12 days'
     AND NOT EXISTS (SELECT 1 FROM avis_demandes d WHERE d.commande_id = c.id)
   ORDER BY c.fermee_le LIMIT 500 $$;
REVOKE ALL ON FUNCTION avis_demande_du_lien(text), avis_visites_a_examiner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION avis_demande_du_lien(text), avis_visites_a_examiner() TO feedy_app;
