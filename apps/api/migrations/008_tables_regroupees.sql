-- Regrouper des tables (Plan de salle, A02-F3) : une commande peut occuper plusieurs tables.
-- commandes.table_id reste la table principale ; les tables ajoutées sont ici, le temps de la commande.
CREATE TABLE commande_tables (
  compte_id    uuid NOT NULL,
  commande_id  uuid NOT NULL,
  table_id     uuid NOT NULL PRIMARY KEY,      -- une table ne peut être jointe qu'à une commande à la fois
  FOREIGN KEY (compte_id, commande_id) REFERENCES commandes(compte_id, id) ON DELETE CASCADE,
  FOREIGN KEY (compte_id, table_id) REFERENCES plan_tables(compte_id, id)
);
ALTER TABLE commande_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE commande_tables FORCE ROW LEVEL SECURITY;
CREATE POLICY separation ON commande_tables USING (compte_id = compte_courant()) WITH CHECK (compte_id = compte_courant());
GRANT SELECT, INSERT, UPDATE, DELETE ON commande_tables TO feedy_app;
-- Les paiements suivent leur commande quand deux tables sont réunies.
GRANT UPDATE ON paiements TO feedy_app;
