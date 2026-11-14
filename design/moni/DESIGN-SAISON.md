## Design « Saison » (validé par Baptist le 5 nov. 2026, ne pas réinventer)

Référence : `UIUX/figma/maquettes.html` (publiée sur claude.ai), étude dans `UIUX/COMPTE-RENDU.md`, règles dans
`UIUX/references/regles-design-ios.md`.

- **Couleur du mois** : le haut de chaque écran prend la teinte du mois budgétaire en cours (`MonthPalette`, 12 teintes,
  claire et sombre ; figeable dans Profil › Apparence). Une **feuille blanche arrondie** (rayon 34) tombe dessus : composant
  `Screen { en-tête } content: { … }` ; listes et formulaires : `.saisonForm()`.
- Clair : fond blanc, blocs `MoniColor.card` `#F5F2EE`, texte `#1B1714` / `#6F6760`, action encre `#1B1714`.
  Sombre (« Nuit ») : `#0E0F12`, surfaces `#17191E`, **action ambre** `#FFB547`.
- **Vert et rouge uniquement pour les statuts** (dépassé, payé, entrée d'argent) ; orange `warning` pour « un peu vite » et
  « à pointer ». Pas de couleur de thème sur les enveloppes.
- **Gabarito 800** (titres, mois, montants, centimes entiers) + **Figtree** (texte). Chiffres tabulaires, Dynamic Type.
- Rayon **18** (blocs et boutons), marges 20, pas d'ombres sauf la barre d'onglets.
- Composants : `FloatingTabBar` (verre + « + » séparé), `ArcGauge`, `EnvelopeCard`, `PaceBar` / `CategoryPaceRow` (repère du
  jour, dépassement hachuré), `DayHeader`, `PendingDot`, `TintRoundButton`, `TintChip`, `TypeBadge` (emoji sur pastel de
  catégorie), `TransactionRow` (liste, point orange, balayage pour pointer), `EntryKeypad` (pavé de la saisie). Saisie iPhone en **deux étapes** (montant, puis « C’était pour quoi ? » et détails ; `EntryView.step`, `CategoryGridCell`) ; tests : `app.toDetails()` / `app.saveEntry` (`UITests/EntrySteps.swift`).
- En défilant, l'en-tête coloré reste en place et la feuille monte dessus (`stickyTintHeader`, `SheetSnap`) ; listes et
  formulaires : `.saisonForm()` (même feuille arrondie).
- **Icônes Lucide** (`LucideIcon`, SVG dans `App/Resources/Assets.xcassets/Lucide`, licence ISC) pour chevrons, flèches,
  croix ; jamais de caractère (▾ → ✕). Sélecteurs : `MoniPicker` (pas de `Picker` en menu, son double chevron système).
- Emojis de catégorie gardés (`CategoryEmoji.shown` : emoji du nom ou suggéré).
- Textes : typographie française (’ « » espaces insécables), pas de capitales décoratives ni de flèches « → », verbes
  d'action clairs.

