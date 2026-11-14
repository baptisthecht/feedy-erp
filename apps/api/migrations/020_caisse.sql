-- La Caisse (A05) : sessions, tickets numérotés sans trou et inaltérables, mouvements d'espèces, duplicata, clôtures Z.
-- ATTENTION : rien ici n'est certifié (NF525, boîte noire belge). Les tickets portent leur état de certification.

CREATE TABLE caisse_reglages (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  reglages          jsonb NOT NULL DEFAULT '{}',   -- moyens acceptés, fond de caisse, heure de clôture, textes du ticket
  PRIMARY KEY (etablissement_id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
-- Le dernier numéro donné, par établissement et par suite (« ticket », « z »). Verrouillé le temps de numéroter : pas de trou, pas de doublon.
CREATE TABLE caisse_compteurs (
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  suite             text NOT NULL CHECK (suite IN ('ticket', 'z')),
  dernier           integer NOT NULL DEFAULT 0,
  PRIMARY KEY (etablissement_id, suite),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id) ON DELETE CASCADE
);
CREATE TABLE caisse_sessions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  poste             text,                          -- « Comptoir », « Terrasse » : null quand la session est celle d'une personne
  membre_id         uuid,
  fond              integer NOT NULL CHECK (fond >= 0),
  ouverte_le        timestamptz NOT NULL DEFAULT now(),
  fermee_le         timestamptz,
  fermee_par        uuid,
  compte_especes    integer,                       -- ce qui a été compté dans le tiroir
  attendu           integer,                       -- ce que le tiroir devait contenir
  ecart             integer,                       -- compté moins attendu
  note              text,
  UNIQUE (compte_id, id),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id)
);
-- Une seule session ouverte par personne (sans poste) et par poste.
CREATE UNIQUE INDEX caisse_session_membre ON caisse_sessions (etablissement_id, membre_id) WHERE fermee_le IS NULL AND poste IS NULL AND membre_id IS NOT NULL;
CREATE UNIQUE INDEX caisse_session_poste ON caisse_sessions (etablissement_id, poste) WHERE fermee_le IS NULL AND poste IS NOT NULL;

CREATE TABLE caisse_tickets (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  numero            integer NOT NULL,
  sorte             text NOT NULL CHECK (sorte IN ('vente', 'annulation', 'remboursement')),
  session_id        uuid,
  commande_id       uuid,
  corrige           uuid,                          -- pour une annulation ou un remboursement : le ticket d'origine
  lignes            jsonb NOT NULL,                -- ce qui a été vendu, figé
  remise            integer NOT NULL DEFAULT 0,
  tva               jsonb NOT NULL,                -- par taux : toutes taxes comprises, hors taxes, TVA
  total             integer NOT NULL,              -- négatif pour une annulation ou un remboursement
  pourboire         integer NOT NULL DEFAULT 0,
  paiements         jsonb NOT NULL,                -- moyen, montant, pourboire, remis, rendu
  paiement_ids      uuid[] NOT NULL DEFAULT '{}',
  certification     jsonb NOT NULL,                -- état fiscal : « non certifié » tant qu'aucun module n'est branché
  precedente        text NOT NULL DEFAULT '',      -- empreinte du ticket d'avant : toute modification casse la chaîne
  empreinte         text NOT NULL,
  raison            text,
  conserver_jusqu_au date NOT NULL,                -- durée légale d'archivage du pays
  emis_le           timestamptz NOT NULL,
  par               uuid,
  UNIQUE (compte_id, id),
  UNIQUE (etablissement_id, numero),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id)
);
CREATE INDEX caisse_tickets_commande ON caisse_tickets (commande_id);
CREATE INDEX caisse_tickets_session ON caisse_tickets (session_id);
CREATE TABLE caisse_duplicatas (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte_id   uuid NOT NULL,
  ticket_id   uuid NOT NULL,
  rang        integer NOT NULL,                    -- 1er duplicata, 2e duplicata…
  le          timestamptz NOT NULL DEFAULT now(),
  par         uuid,
  FOREIGN KEY (compte_id, ticket_id) REFERENCES caisse_tickets(compte_id, id),
  UNIQUE (ticket_id, rang)
);
CREATE TABLE caisse_mouvements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id   uuid NOT NULL,
  session_id  uuid NOT NULL,
  sorte       text NOT NULL CHECK (sorte IN ('apport', 'retrait')),
  montant     integer NOT NULL CHECK (montant > 0),
  raison      text NOT NULL,
  le          timestamptz NOT NULL DEFAULT now(),
  par         uuid,
  FOREIGN KEY (compte_id, session_id) REFERENCES caisse_sessions(compte_id, id)
);
CREATE TABLE caisse_clotures (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id         uuid NOT NULL,
  etablissement_id  uuid NOT NULL,
  numero            integer NOT NULL,              -- ticket Z n° 1, 2, 3… sans trou
  journee           date NOT NULL,
  premier_ticket    integer,
  dernier_ticket    integer NOT NULL,              -- tout ticket de numéro supérieur appartient à la journée suivante
  rapport           jsonb NOT NULL,                -- figé : une journée clôturée ne bouge plus
  cumul             bigint NOT NULL,               -- total général depuis le début, jamais remis à zéro
  certification     jsonb NOT NULL,
  precedente        text NOT NULL DEFAULT '',
  empreinte         text NOT NULL,
  cree_le           timestamptz NOT NULL,
  par               uuid,
  UNIQUE (etablissement_id, numero),
  FOREIGN KEY (compte_id, etablissement_id) REFERENCES etablissements(compte_id, id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['caisse_reglages','caisse_compteurs','caisse_sessions','caisse_tickets','caisse_duplicatas','caisse_mouvements','caisse_clotures'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY separation ON %I USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON caisse_reglages, caisse_compteurs, caisse_sessions TO feedy_app;
-- En ajout seul : ni modification ni suppression (règles A05-R1 et A05-R2)
GRANT SELECT, INSERT ON caisse_tickets, caisse_duplicatas, caisse_mouvements, caisse_clotures TO feedy_app;
