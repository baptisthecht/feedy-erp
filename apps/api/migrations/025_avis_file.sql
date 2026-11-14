-- Les visites à examiner pour une demande d'avis, lues par pages.
-- Avant, la fonction ne rendait que les 500 plus anciennes : tant que celles-ci n'étaient pas encore dues (l'envoi se fait le lendemain),
-- les suivantes n'étaient jamais examinées. Dès 500 additions fermées en attente, tous restaurants confondus, plus aucune demande ne partait.
CREATE FUNCTION avis_visites_a_examiner(p_apres timestamptz, p_apres_id uuid)
RETURNS TABLE (compte_id uuid, commande_id uuid, fermee_le timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT c.compte_id, c.id, c.fermee_le FROM commandes c
   JOIN apps_actives a ON a.etablissement_id = c.etablissement_id AND a.app = 'avis'
   WHERE c.fermee_le IS NOT NULL AND c.fermee_le > now() - interval '12 days'
     AND (p_apres IS NULL OR (c.fermee_le, c.id) > (p_apres, p_apres_id))
     AND NOT EXISTS (SELECT 1 FROM avis_demandes d WHERE d.commande_id = c.id)
   ORDER BY c.fermee_le, c.id LIMIT 500 $$;
REVOKE ALL ON FUNCTION avis_visites_a_examiner(timestamptz, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION avis_visites_a_examiner(timestamptz, uuid) TO feedy_app;
