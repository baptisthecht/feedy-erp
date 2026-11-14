-- L'Abonnement (A54) : l'abonnement du restaurant à Feedy. Aucun prélèvement réel : il n'y a pas encore de prestataire de paiement.

-- L'état courant, par établissement (facturation par établissement, A54-F10).
CREATE TABLE abonnements (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL PRIMARY KEY,
  etat              text NOT NULL CHECK (etat IN ('essai', 'actif', 'impaye', 'resilie')),
  formule           text CHECK (formule IN ('forfait', 'carte')),          -- vide tant qu'on n'a rien choisi pendant l'essai
  forfait           text,                                                  -- la clé du forfait, pour la formule « forfait »
  apps              text[] NOT NULL DEFAULT '{}',                          -- les apps choisies une à une, pour la formule « carte »
  essai_fin         date,                                                  -- dernier jour de l'essai
  impaye_depuis     timestamptz,
  impaye_limite     timestamptz,                                           -- avant ce moment, rien n'est coupé (règle A54-R2)
  resilie_le        timestamptz,
  acces_jusqu_au    date,                                                  -- dernier jour d'accès après une résiliation
  cree_le           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Tout ce qui est arrivé à l'abonnement. On y ajoute, on ne modifie jamais. Les lignes « tarifaire » donnent le prix mensuel à partir d'un jour :
-- le prix est figé à ce moment-là, un changement de tarif ne réécrit pas le passé.
CREATE TABLE abonnement_historique (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  sorte             text NOT NULL,                                         -- essai, forfait, carte, apps, resiliation, impaye, paye, coupure
  tarifaire         boolean NOT NULL DEFAULT false,
  depuis            date NOT NULL,
  mensuel           integer CHECK (mensuel >= 0),                          -- en centimes, pour le mois entier
  detail            jsonb NOT NULL DEFAULT '{}',
  le                timestamptz NOT NULL DEFAULT now(),
  par               uuid,
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE INDEX abonnement_historique_etablissement ON abonnement_historique (etablissement_id, id);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['abonnements','abonnement_historique'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON abonnements TO feedy_app;
GRANT SELECT, INSERT ON abonnement_historique TO feedy_app;

-- Les abonnements dont le délai est passé, tous restaurants confondus : un essai fini sans choix, un impayé échu, une résiliation arrivée à son terme.
-- Elle ne rend que des identifiants, et large d'un jour (le fuseau de chaque restaurant décide ensuite) ; la décision et ses garde-fous sont pris établissement par établissement.
CREATE FUNCTION abonnements_a_suivre(p_maintenant timestamptz)
RETURNS TABLE (compte_id uuid, etablissement_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT a.compte_id, a.etablissement_id FROM abonnements a
   WHERE (a.etat = 'essai' AND a.formule IS NULL AND a.essai_fin < p_maintenant::date + 1)
      OR (a.etat = 'impaye' AND a.impaye_limite < p_maintenant)
      OR (a.etat = 'resilie' AND a.acces_jusqu_au < p_maintenant::date + 1) $$;
REVOKE ALL ON FUNCTION abonnements_a_suivre(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION abonnements_a_suivre(timestamptz) TO feedy_app;
