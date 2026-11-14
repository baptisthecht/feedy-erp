# Exemples réels : avant, problème, après, leçon

> **Ces exemples sont des leçons, pas des modèles.** Ils viennent de refontes réelles. Ce qui compte est le
> raisonnement (pourquoi c'était un problème, comment on l'a résolu). Les solutions concrètes (couleurs, polices,
> rayons, noms) appartenaient à ces projets et à leurs sujets : **ne pas les reproduire ailleurs**. Un autre produit
> doit trouver sa propre direction, tirée de son propre sujet.

---

## Cas 1 : une app mobile de budget, générée en grande partie par une IA

**Contexte.** App iOS de budget mensuel en saisie manuelle. Fonctionnellement complète, mais elle ressemblait à « une
maquette Dribbble rendue en code ». Refonte en deux jours, puis plusieurs semaines de retours sur appareil.

### Ce que l'audit a trouvé

| Constat | Preuve | Gravité |
| --- | --- | --- |
| Fond crème presque à la valeur exacte du cluster n° 1 | une seule couleur de fond, partout | forte |
| Violet / lavande partout, jusque dans les barres ; écran de bilan en dégradé violet plein écran | deux teintes violettes répétées | forte |
| Étiquette en capitales espacées au-dessus d'un titre qui disait la même chose | « VOTRE BILAN » au-dessus de « Votre novembre » | forte |
| Tout le contenu en cartes blanches empilées | 123 utilisations du même modificateur de carte | forte |
| Rayons trop grands et dispersés | cartes à 24, lignes à 20, plus 8 rayons ad hoc | moyenne |
| Police d'affichage extra-grasse jusque dans les libellés | — | moyenne |
| 20 tailles de texte (de 9 à 48), 15 valeurs d'espacement | audit | moyenne |
| ✨ pour la page « Analyse » | — | faible mais très visible |
| Barre d'onglets maison : le « + » débordait, le contenu passait dessous, et elle devenait blanche en sombre | captures | forte |
| Écran de saisie qui se chevauchait : le bouton recouvrait les catégories, un avertissement était caché sous le pavé | captures | forte (l'écran le plus utilisé) |
| Grille de 11 tuiles identiques « icône + mot » pour le menu « Plus » | capture | forte |

**Leçon.** Les couleurs n'étaient pas « moches ». Le vrai problème était **l'ossature** (tout en cartes, navigation
maison, aucune échelle tenue) et **les choix par défaut** (crème, lavande, dégradé). On ne règle pas ça en changeant
la palette : il faut des jetons, des composants, une hiérarchie.

### Ce qui a été fait, et pourquoi

- **Une idée forte tirée du sujet.** L'unité réelle d'un budget, c'est la période budgétaire (du 5 au 4, du 25 au
  24…). La couleur d'ambiance a été liée à cette période, à un seul endroit (le haut de l'écran), et change toute
  seule au début de chaque période. *Leçon : chercher l'unité propre au sujet ; elle donne une identité utile, pas
  décorative.*
- **Des lignes groupées au lieu de piles de cartes.** Transactions groupées par jour, montants alignés à droite en
  chiffres tabulaires, la carte réservée aux vrais objets (une enveloppe, un résumé). *Leçon : la carte est un rôle,
  pas une mise en page.*
- **La couleur porte du sens.** Une seule couleur d'action ; vert, rouge et orange réservés aux statuts (payé,
  dépassé, « un peu vite ») ; aucune couleur de thème sur les catégories. *Leçon : sinon on ne sait plus ce qui est un
  statut.*
- **Le rythme plutôt que le pourcentage.** « 80 % du budget Courses » ne dit pas si c'est grave : le 28 du mois c'est
  bien, le 5 c'est inquiétant. Chaque jauge a reçu un trait « aujourd'hui » ; ce qui le dépasse passe en orange, ce
  qui dépasse le budget en rouge. Une aide animée l'explique la première fois. *Leçon : une visualisation répond à la
  vraie question de l'utilisateur (« est-ce que ça va ? »), pas à « combien ».*
- **La saisie en deux étapes.** L'écran unique (montant, pavé, catégories, options) a été coupé selon l'ordre dans
  lequel on pense : « combien ? » (le montant seul, en grand, avec le pavé), puis « c'était pour quoi ? » (les
  catégories avec ce qu'il reste dans chacune, puis les détails). Le bouton dit où va la dépense (« Enregistrer dans
  Courses »). Un favori ouvre directement la deuxième étape. *Leçon : quand un écran essaie de tout montrer, le
  découper selon l'ordre mental de l'utilisateur.*
- **Des suggestions avec leur pourquoi, et corrigeables.** « Rangée dans Courses comme d'habitude » ; un écran pour
  corriger ce qui a été appris ou « ne plus deviner ». *Leçon : une automatisation qu'on ne peut pas corriger détruit
  la confiance.*
- **Le sombre conçu**, pas inversé : la barre noire qui devenait blanche en sombre (l'élément le plus lumineux de
  l'écran) a disparu avec des jetons sombres dédiés.
- **Toutes les surfaces** (tablette, montre, widgets) dans la même direction. *Leçon : une surface oubliée garde
  l'ancienne patte.*
- **Des choix du porteur qui contredisaient les « règles »** et qui ont été gardés : des emoji de catégorie (choisis
  par l'utilisateur, une seule fois par ligne), une barre d'onglets maison, une police d'affichage pour les montants.
  *Leçon : un « tic » choisi et cohérent n'est plus un tic.*

### Ce que seuls les retours sur appareil ont montré

- Un en-tête coloré qui défilait avec le contenu faisait une coupure nette en haut : il est devenu fixe, avec le
  contenu qui monte par-dessus.
- Une bande horizontale de mois qui se centrait sur le mois courant faisait aussi défiler la liste parente : décalage
  de tout l'écran (piège technique, voir `UNSLOP.md` §9.2).
- Un point d'état « à pointer » réservait sa place sur toutes les lignes et désalignait les montants : il a été posé
  sur le coin de l'icône.
- Un emoji apparaissait deux fois (dans le nom et dans la pastille).
- Des abréviations de mois tronquées à la main (« Avri. », « Mars. ») au lieu de celles du système.
- Le titre et le sous-titre d'une ligne étaient identiques (« Fast food / Fast food »).

**Leçon.** La plupart des défauts visibles ne se voient **qu'avec de vraies données sur un vrai appareil**. Une boucle
courte de retours vaut plus qu'une semaine de plus en simulateur.

### Méthode qui a marché

1. Un compte rendu sans une ligne de code (captures, tics avec preuves, ce qu'on garde, questions).
2. Sept directions appliquées au même écran d'accueil, plus des variantes de composants, en HTML ; 46 commentaires du
   porteur ; un deuxième tour qui combinait ce qu'il aimait dans chaque piste.
3. Les décisions consignées dans un journal qui primait sur tout le reste.
4. Une maquette HTML avant chaque nouveau pattern visible (vingt minutes qui évitent de coder la mauvaise chose).
5. Un build de test par lot de corrections, les retours suivis sans données personnelles.

---

## Patterns de bonne et de mauvaise pratique tirés de ces refontes

| Mauvais (vu en vrai) | Pourquoi | Mieux |
| --- | --- | --- |
| Un menu « Plus » en grille de tuiles identiques | aucune hiérarchie, on cherche | une liste groupée par thème, l'usage le plus fréquent en haut |
| Une pastille de lettre (« D » pour Dépense) sur chaque ligne | n'apprend rien | l'icône de la catégorie, ou rien |
| Des barres de progression sur chaque bloc | remplissent sans informer | une jauge seulement là où elle répond à une question |
| « Qui me doit quoi » (jargon inventé) | incompris | les mots des apps que les gens connaissent (« À récupérer ») |
| « Courses → Sorties » | tic de gabarit | « Courses vers Sorties » |
| « Oops, une erreur est survenue » | n'aide pas | « L'icône n'a pas pu être changée. Réessayez dans un instant. » |
| Un sélecteur système en menu avec un double chevron | bruit | un sélecteur sobre avec une seule icône |
| Des caractères ▾ ✕ → comme icônes | rendu approximatif | une famille d'icônes |
| Une animation d'entrée sur chaque bloc | ralentit, fait « démo » | le mouvement seulement en réponse à une action |
| Un réglage d'apparence en liste de mots | on ne voit pas ce qu'on choisit | des vignettes d'aperçu |
| Un état vide « Rien ici » | on ne sait pas quoi faire | « Aucune transaction ce mois-ci. » et le bouton pour en ajouter une |
