# Catalogue des tics d'interface « faite par une IA »

Pour chaque tic : comment le repérer (à l'œil, ou ce que remonte `scripts/audit-slop.sh`), pourquoi c'est un
problème, et quoi faire à la place. Sert à **nettoyer** un produit généré, et à **ne pas en introduire** quand on
construit ou améliore un projet existant.

Sources : `sources/skills/anthropic-skills/skills/frontend-design/SKILL.md`,
`sources/skills/avoid-ai-design/references/ai-tells-catalog.md`, `sources/skills/design-taste/reference/anti-slop.md`,
`sources/skills/taste-skill/`, `sources/skills/impeccable/skill/reference/`, `sources/skills/hallmark/`, et des
refontes réelles (`exemples/`).

Un tic n'est pas interdit par principe. Il le devient quand il est **un défaut, pas un choix** tiré du sujet. Une
décision explicite du porteur gagne toujours.

## Couleur

| Tic | Repérer | Pourquoi | À la place |
| --- | --- | --- | --- |
| Fond crème chaud (vers `#F4F1EA`) + accent terracotta (vers `#D97757`) | audit §4, œil | cluster IA n° 1 | un fond choisi pour le sujet ; blanc ou gris système pour un outil ; une teinte justifiée |
| Lavande, violet, indigo ; dégradé indigo vers violet | audit §4-5 | « the Purple Problem », le marqueur le plus reconnu | couleur d'action tirée de la marque ou neutre ; ambiance tirée du sujet |
| Noir presque pur + un seul néon (vert acide, vermillon) | œil | cluster IA n° 2 | sombre conçu : surfaces différenciées par la clarté, action unique et lisible |
| Vert, rouge, orange en décoration | œil | la couleur de statut perd son sens | statuts seulement (succès, erreur, attention) |
| Plusieurs couleurs d'accent | audit, œil | rien ne guide | une seule couleur d'action |
| Statut dit par la couleur seule | œil | invisible pour les daltoniens | couleur + icône ou mot |
| Dégradés de fond « pour faire riche », blobs flous | audit §5 | décor sans sens | aplat ; teinte de surface ; dégradé seulement dans une donnée ou une photo |
| Glassmorphism sur du contenu | œil | lisibilité, contraste variable | verre seulement sur une couche de navigation, si la plateforme le fait |
| Sombre = inversion du clair | capture en sombre | un élément devient le plus lumineux de l'écran ; contrastes faux | palette sombre conçue, jetons dédiés |
| Gris clair sur blanc « élégant » | mesure | contraste < 4,5:1 | mesurer chaque paire texte / fond |

## Typographie

| Tic | Repérer | Pourquoi | À la place |
| --- | --- | --- | --- |
| Inter (ou Space Grotesk) partout | audit §9 | police par défaut des générateurs | police système pour un outil, ou un accord choisi pour le sujet |
| Police d'affichage extra-grasse partout | œil | tout crie, plus de hiérarchie | affichage seulement pour les grands chiffres et les titres |
| PETITE ÉTIQUETTE EN CAPITALES ESPACÉES au-dessus du titre | audit §9 | cluster n° 5 | un seul titre ; l'étiquette seulement si elle dit autre chose |
| Un mot du titre en italique, en dégradé ou en couleur | œil | effet de gabarit | titre sobre ; l'emphase vient de la taille et du poids |
| 15 à 20 tailles de texte différentes | audit §1 | aucune échelle | 5 à 7 crans, relatifs |
| Tailles en dur, rien ne grandit avec le réglage du système ou le zoom | audit §10, test | inaccessible | `rem` / Dynamic Type / `sp` ; mise en page qui passe sur plusieurs lignes |
| Police à chasse fixe pour de petites étiquettes | audit §9 | cluster n° 5 | chiffres tabulaires de la police de texte |
| Lignes de 120 caractères | œil | lecture pénible | 45 à 75 caractères (`max-width: 65ch`) |

## Structure et mise en page

| Tic | Repérer | Pourquoi | À la place |
| --- | --- | --- | --- |
| Tout en cartes identiques (même rayon, même ombre) | audit §6-7, œil | kit de cartes SaaS, hiérarchie plate | lignes groupées avec en-têtes ; tableau pour comparer ; carte seulement pour un vrai objet |
| Cartes dans des cartes | œil | bruit | une seule surface par niveau |
| Rayons 24 à 32 sur des cartes ; 8 rayons différents | audit §3 | tic + absence d'échelle | 3 rayons, concentriques |
| Ombre sous chaque élément | audit §6 | décor | teinte de surface ; ombre pour ce qui flotte seulement |
| Trois cartes à icône côte à côte ; grille de tuiles identiques | œil | le motif le plus classé « IA » | liste groupée, ou grille avec une vraie hiérarchie |
| Hero générique (titre centré, deux boutons, capture en perspective, halo flou) | œil | gabarit par défaut | ouvrir sur ce qui est propre au produit ; vraie capture |
| Sections empilées toujours dans le même ordre (hero, logos, 3 cartes, témoignages, prix, FAQ) | œil | page de gabarit | une structure tirée du produit et de ce que le visiteur cherche |
| Numéros « 01 / 02 / 03 » sur un contenu qui n'est pas une suite | œil | structure décorative | numéros seulement pour une vraie séquence |
| Tout centré | œil | gabarit | aligné à gauche pour le texte ; centré pour un élément seul |
| Hiérarchie plate | plisser les yeux sur la capture | rien ne guide | une chose mémorable par écran |
| Espacements dispersés (15 valeurs) | audit §2 | rythme qui flotte | grille de 4, proximité |
| Tableau de données transformé en cartes | œil | on ne compare plus, on ne trie plus | un vrai tableau, adapté sur mobile |

## Composants et icônes

| Tic | Repérer | Pourquoi | À la place |
| --- | --- | --- | --- |
| ✨ / « sparkles » / baguette pour « intelligent » | audit §8 | le symbole de l'IA par excellence | des mots (« suggérée », « comme d'habitude ») |
| Caractères comme icônes (▾ › → ✕ ☰) | audit §8 | rendu approximatif, taille et graisse fausses, accessibilité | une famille d'icônes, graisse assortie au texte |
| Emoji comme icônes de structure | audit §8 | décor ; pas porteur de sens | icônes ; emoji seulement s'ils sont choisis par l'utilisateur |
| Badges « New », « Beta », « Pro », « AI » partout | œil | bruit, urgence factice | un badge seulement quand il change une décision |
| Pastille répétée sur chaque ligne qui n'apprend rien | œil | bruit | une icône porteuse de sens, ou rien |
| Navigation refaite à la main qui ignore la plateforme | audit §10, test | gestes, clavier, zones sûres, retour arrière cassés | navigation native, ou maison qui en reprend le comportement |
| `div` cliquables, liens qui sont des boutons et inversement | audit §12 | ni clavier ni lecteur d'écran, pas de clic du milieu | `button` pour agir, `a` pour aller |
| `outline: none` sans remplacement | audit §12 | navigation au clavier impossible | `:focus-visible` avec un anneau conçu |
| Placeholder utilisé comme libellé | œil | disparaît à la frappe, faible contraste | libellé visible au-dessus |
| Barres de progression décoratives | œil | remplissent sans informer | jauge qui répond à une question, ou rien |
| Graphiques décoratifs, non interactifs | œil | le graphique devrait être l'interface | lecture de la valeur au toucher ou au survol, axes lisibles |
| Spinner plein écran | œil | attente opaque | squelette à la forme du contenu |

## Mouvement

| Tic | Repérer | Pourquoi | À la place |
| --- | --- | --- | --- |
| Fondu et glissement à l'entrée de chaque bloc | œil | décor, ralentit l'accès au contenu | aucune animation d'entrée ; le mouvement répond à une action |
| Survol qui fait grossir chaque carte (`hover:scale-105`) | audit §12 | gabarit | retour discret sur ce qui est cliquable |
| `transition: all`, animations de `height` / `top` | audit §12 | saccades, effets de bord | `transform` et `opacity`, propriétés nommées |
| Animations longues (> 500 ms) sur des actions courantes | œil | tout traîne | 100 à 300 ms |
| Haptique partout ou nulle part (mobile) | audit §10 | bruit ou absence de retour | aux décisions seulement |
| Pas de respect de « Réduire les animations » | test | accessibilité | fondu à la place du glissement |

## Mots

| Tic | Repérer | Pourquoi | À la place |
| --- | --- | --- | --- |
| « Submit », « Valider », « En savoir plus », « Click here » | audit §11 | vague | le verbe exact et l'objet |
| « A · B · C » partout | audit §9 | habillage de gabarit | une info par ligne ; le point médian seulement dans les sous-titres de liste |
| « → » ajouté aux boutons ou aux libellés | audit §8 | cluster n° 5 | rien, ou une vraie icône |
| « MOT — fragment », tiret cadratin partout | audit §8 | marqueur d'écriture IA | phrase normale ; « — » pour « aucune valeur » seulement |
| Slogans, ton vendeur dans un outil | lecture | bruit | dire ce que fait la chose |
| Chiffres, témoignages, logos inventés | lecture | mensonge, perte de confiance | des faits vérifiables, ou rien |
| Erreur vague ou qui s'excuse | lecture | n'aide pas | ce qui s'est passé et quoi faire |
| Jargon maison, deux mots pour un même concept | lecture, retours | incompris | les mots que les gens connaissent ; un glossaire |
| Title Case et capitales décoratives en français | lecture | non idiomatique | majuscule en début de phrase seulement |
| Titre et sous-titre identiques | capture | redondant | un sous-titre qui apprend quelque chose |
