-- Vendre hors de la table : Commande en ligne (A12), Écran commande prête (A17), Écran du passe (A23).
-- Une commande en ligne est une commande comme une autre (moteur Commande, M2) : elle porte seulement, en plus, son client, son créneau et ses étapes.

ALTER TABLE commandes
  ADD COLUMN jeton_suivi            text UNIQUE,                 -- le lien par lequel le client suit sa commande, sans compte
  ADD COLUMN client_nom             text,
  ADD COLUMN client_telephone       text,
  ADD COLUMN client_email           text,
  ADD COLUMN prevue_le              timestamptz,                 -- le créneau : l'heure du retrait ou de la livraison
  ADD COLUMN adresse_livraison      text,
  ADD COLUMN code_postal_livraison  text,
  ADD COLUMN frais_livraison        integer NOT NULL DEFAULT 0 CHECK (frais_livraison >= 0),
  ADD COLUMN payee_le               timestamptz,                 -- le prestataire a confirmé le paiement en ligne
  ADD COLUMN acceptee_le            timestamptz,
  ADD COLUMN refusee_le             timestamptz,
  ADD COLUMN raison_refus           text,
  ADD COLUMN remise_le              timestamptz,                 -- retirée par le client, ou partie en livraison
  ADD COLUMN etape_prevenue         text;                        -- la dernière étape dont le client a été prévenu : jamais deux fois le même message
CREATE INDEX commandes_prevues ON commandes (etablissement_id, prevue_le) WHERE prevue_le IS NOT NULL;

-- Les réglages de la vente hors de la table, un par établissement : le lien public de commande, le jeton de l'écran « commande prête », la pause.
CREATE TABLE vente_reglages (
  etablissement_id  uuid PRIMARY KEY,
  compte_id         uuid NOT NULL,
  lien_commande     text NOT NULL UNIQUE,          -- ce que porte l'adresse publique de commande : /c/<lien>
  jeton_ecran       text NOT NULL UNIQUE,          -- ce que porte l'adresse de l'écran « commande prête »
  en_ligne          jsonb NOT NULL DEFAULT '{}',   -- retrait, livraison, délais, créneaux, minimum, zones, acceptation
  ecran             jsonb NOT NULL DEFAULT '{}',   -- afficher le numéro ou le prénom, son à l'appel
  en_pause          boolean NOT NULL DEFAULT false,
  pause_jusqua      timestamptz,                   -- vide : en pause jusqu'à ce qu'on reprenne
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
ALTER TABLE vente_reglages ENABLE ROW LEVEL SECURITY;
ALTER TABLE vente_reglages FORCE ROW LEVEL SECURITY;
CREATE POLICY separation ON vente_reglages USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant());
GRANT SELECT, INSERT, UPDATE, DELETE ON vente_reglages TO feedy_app;

-- Le client arrive sans compte. Ces fonctions disent à quel établissement ou à quelle commande correspond ce qu'il présente, et rien d'autre.
CREATE FUNCTION etablissement_du_lien(p_lien text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT r.compte_id, r.etablissement_id FROM vente_reglages r WHERE r.lien_commande = p_lien $$;
CREATE FUNCTION etablissement_de_l_ecran(p_jeton text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT r.compte_id, r.etablissement_id FROM vente_reglages r WHERE r.jeton_ecran = p_jeton $$;
CREATE FUNCTION commande_du_suivi(p_jeton text)
RETURNS TABLE (compte_id uuid, etablissement_id uuid, commande_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT c.compte_id, c.etablissement_id, c.id FROM commandes c WHERE c.jeton_suivi = p_jeton $$;
-- Les commandes en ligne qui attendent quelque chose du serveur, tous restaurants confondus : un paiement à vérifier ou à abandonner,
-- ou une commande pour plus tard à envoyer en cuisine à l'heure. Elle ne rend que des identifiants.
CREATE FUNCTION commandes_en_ligne_a_suivre()
RETURNS TABLE (compte_id uuid, commande_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT c.compte_id, c.id FROM commandes c
   WHERE c.jeton_suivi IS NOT NULL AND c.fermee_le IS NULL AND c.refusee_le IS NULL AND c.remise_le IS NULL
     AND (c.payee_le IS NULL OR (c.acceptee_le IS NOT NULL AND EXISTS (SELECT 1 FROM commande_lignes l WHERE l.commande_id = c.id AND l.etat = 'a-envoyer')))
   ORDER BY c.prevue_le $$;

REVOKE ALL ON FUNCTION etablissement_du_lien(text), etablissement_de_l_ecran(text), commande_du_suivi(text), commandes_en_ligne_a_suivre() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION etablissement_du_lien(text), etablissement_de_l_ecran(text), commande_du_suivi(text), commandes_en_ligne_a_suivre() TO feedy_app;
