-- Exécuté une seule fois, à la création du serveur de base de données.
-- feedy      : propriétaire, sert aux migrations.
-- feedy_app  : rôle de l'application. Il n'est ni propriétaire ni super-utilisateur, donc la séparation des restaurants (RLS) s'applique à lui.
CREATE ROLE feedy_app LOGIN PASSWORD 'feedy_app';
CREATE DATABASE feedy_test OWNER feedy;
