-- Le logo de l'établissement : l'adresse d'un fichier déposé (« /fichiers/<id> »). Il s'affiche en haut des pages des clients, à la place des initiales.
ALTER TABLE etablissements ADD COLUMN logo text;
