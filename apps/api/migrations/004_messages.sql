-- Le moteur de notifications (M8), pour commencer : les e-mails à envoyer, les liens à usage unique, et la limite d'essais de connexion.

-- Les messages à envoyer. L'application ne peut qu'en ajouter : elle ne peut pas les relire (un message peut porter un lien secret).
CREATE TABLE messages (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id     uuid,
  canal         text NOT NULL CHECK (canal IN ('email', 'sms')),
  destinataire  text NOT NULL,
  expediteur    text NOT NULL,            -- le nom affiché : Feedy pour l'équipe, le restaurant pour ses clients
  sujet         text NOT NULL,
  corps         text NOT NULL,
  modele        text NOT NULL,
  etat          text NOT NULL DEFAULT 'a-envoyer' CHECK (etat IN ('a-envoyer', 'envoye', 'echec')),
  tentatives    integer NOT NULL DEFAULT 0,
  erreur        text,
  cree_le       timestamptz NOT NULL DEFAULT now(),
  envoye_le     timestamptz
);
GRANT INSERT ON messages TO feedy_app;
CREATE FUNCTION messages_a_envoyer(p_limite integer)
RETURNS TABLE (id bigint, canal text, destinataire text, expediteur text, sujet text, corps text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS
$$ SELECT m.id, m.canal, m.destinataire, m.expediteur, m.sujet, m.corps FROM messages m WHERE m.etat = 'a-envoyer' AND m.tentatives < 5 ORDER BY m.id LIMIT p_limite FOR UPDATE SKIP LOCKED $$;
CREATE FUNCTION message_traite(p_id bigint, p_erreur text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS
$$ UPDATE messages SET tentatives = tentatives + 1, erreur = p_erreur,
     etat = CASE WHEN p_erreur IS NULL THEN 'envoye' WHEN tentatives + 1 >= 5 THEN 'echec' ELSE 'a-envoyer' END,
     envoye_le = CASE WHEN p_erreur IS NULL THEN now() END
   WHERE id = p_id $$;
REVOKE ALL ON FUNCTION messages_a_envoyer(integer), message_traite(bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION messages_a_envoyer(integer), message_traite(bigint, text) TO feedy_app;

-- Les liens à usage unique : invitation, mot de passe oublié. On ne garde que l'empreinte du jeton.
CREATE TABLE liens (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur_id  uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  sorte           text NOT NULL CHECK (sorte IN ('invitation', 'mot-de-passe')),
  empreinte       text NOT NULL UNIQUE,
  expire_le       timestamptz NOT NULL,
  utilise_le      timestamptz,
  cree_le         timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON liens TO feedy_app;

-- Les essais de connexion ratés, pour ralentir quelqu'un qui devine un mot de passe.
CREATE TABLE connexions_ratees (
  email  citext NOT NULL,
  le     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX connexions_ratees_email ON connexions_ratees (email, le);
GRANT SELECT, INSERT, DELETE ON connexions_ratees TO feedy_app;
