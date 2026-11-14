# Avant de livrer un écran (ou une page, ou une fonction)

À cocher pour ce qui a été touché, quel que soit le mode. Un « non » se corrige ou se signale explicitement au porteur.

## Voir
- [ ] Captures faites : clair, sombre, plus grande taille de texte (ou zoom 200 %).
- [ ] Web : 320, 768, 1280 et 1920 px de large. Mobile : petit et grand téléphone, tablette si l'app y tourne.
- [ ] Capture **pendant le défilement** et **pendant l'interaction** (menu ouvert, erreur affichée, clavier ouvert).
- [ ] Données fictives réalistes (noms et nombres longs inclus), jamais les vraies.

## Cohérence avec le système
- [ ] Construit avec les composants et les jetons du projet ; aucune nouvelle police, aucun nouveau style de carte,
      de bouton ou d'icône sans décision.
- [ ] Toutes les tailles de texte viennent de l'échelle, tous les espacements de la grille, tous les rayons des 3
      valeurs, toutes les ombres de l'échelle d'élévation.
- [ ] Aucune couleur littérale : uniquement des jetons, définis en clair **et** en sombre.
- [ ] Même structure, même vocabulaire et mêmes états que les écrans comparables.

## Hiérarchie et mise en page
- [ ] Au plissement d'yeux, **une** chose ressort, et c'est la bonne.
- [ ] Pas de cartes dans des cartes ; les cartes restantes sont de vrais objets.
- [ ] Rien n'est coupé, rien ne se chevauche, rien ne passe sous une barre, le clavier ou une encoche.
- [ ] Pas de défilement horizontal de la page ; longueur de ligne raisonnable pour le texte.

## Couleur
- [ ] Une seule couleur d'action ; vert, rouge et orange seulement pour des statuts.
- [ ] Aucun statut dit par la couleur seule.

## Interaction
- [ ] Cibles ≥ 44 × 44 pt (mobile), ≥ 24 × 24 px (web), avec de l'espace entre elles ; un retour visible à l'appui.
- [ ] Tous les états du composant : repos, survol, appui, focus visible, désactivé (avec la raison), chargement.
- [ ] États de l'écran : vide (avec quoi faire), chargement (squelette), erreur (quoi faire), hors ligne, succès.
- [ ] Le bouton dit exactement ce qu'il fait ; le même mot de bout en bout ; l'irréversible se confirme ou s'annule.
- [ ] Formulaires : libellés visibles, bon type de champ, erreurs sous le champ qui disent quoi faire, saisie gardée.
- [ ] Mouvement : répond à une action, court, interruptible ; « Réduire les animations » respecté.
- [ ] Haptique (mobile) seulement aux décisions.

## Accessibilité
- [ ] Contraste mesuré : texte ≥ 4,5:1 (grand texte ≥ 3:1), icônes et bordures porteuses de sens ≥ 3:1.
- [ ] Tout se fait au clavier, dans un ordre logique, focus toujours visible (web).
- [ ] Sémantique : vrais boutons, vrais liens, titres dans l'ordre, `label` pour chaque champ.
- [ ] Lecteur d'écran : chaque contrôle a un nom ; les images ont un `alt` utile ou vide ; les groupes se lisent d'un
      bloc ; les changements importants sont annoncés.
- [ ] Grandes tailles et zoom : rien de tronqué, la mise en page passe sur plusieurs lignes.

## Mots
- [ ] Pas de « → », de « — » décoratif, de CAPITALES espacées, de ✨, de slogans, de chiffres inventés.
- [ ] Typographie de la langue (français : « », ’, espaces insécables, abréviations usuelles).
- [ ] Toutes les chaînes traduites si le produit est multilingue ; textes plus longs supportés.

## Performance perçue
- [ ] Aucun saut de mise en page au chargement (images, polices, contenu tardif).
- [ ] Retour immédiat à chaque action (interface optimiste ou indicateur local).

## Tests
- [ ] Tests unitaires, d'interface et d'accessibilité verts ; les tests cassés par la refonte sont corrigés et la
      cause vérifiée.
- [ ] Aucune valeur calculée n'a changé (sinon c'est un bug).

## Question finale
- [ ] Quelqu'un pourrait-il dire **sans hésiter** qu'une IA a fait cet écran ? Si oui, ce n'est pas fini.
- [ ] Un nouvel utilisateur comprend-il en 5 secondes ce qu'il peut faire ici ?
