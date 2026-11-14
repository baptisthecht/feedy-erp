#!/usr/bin/env bash
# audit-slop.sh — inventaire en lecture seule des tics d'interface « faite par une IA ».
#
#   bash audit-slop.sh <dossier-du-projet> [> rapport.txt]
#
# Ne modifie rien. Compte ce qui, dans le code, trahit une interface générée ou un système de design non tenu :
# tailles de texte, espacements et rayons dispersés, palettes par défaut, dégradés, emoji, « ✨ », capitales
# espacées, flèches et tirets dans les libellés, ombres partout, cartes empilées.
# Marche sur SwiftUI (.swift) et le web (.tsx .jsx .ts .js .vue .svelte .html .css .scss).
# Les seuils indiqués sont des repères, pas des lois : un chiffre élevé dit « regarder ici », pas « faux ».

set -u
ROOT="${1:-.}"
cd "$ROOT" || { echo "Dossier introuvable : $ROOT"; exit 1; }

EXCL='--exclude-dir=node_modules --exclude-dir=.git --exclude-dir=build --exclude-dir=dist --exclude-dir=.next --exclude-dir=DerivedData --exclude-dir=Pods --exclude-dir=.build --exclude-dir=vendor'
SWIFT="--include=*.swift"
WEB="--include=*.tsx --include=*.jsx --include=*.ts --include=*.js --include=*.vue --include=*.svelte --include=*.html --include=*.css --include=*.scss"

hr() { printf '\n== %s ==\n' "$1"; }
count() { grep -rEho $EXCL "$@" . 2>/dev/null | wc -l | tr -d ' '; }
top() { grep -rEho $EXCL "$@" . 2>/dev/null | sort | uniq -c | sort -rn | head -15; }

echo "Audit « slop » de : $(pwd)"
echo "Fichiers Swift : $(find . -name '*.swift' -not -path '*/.build/*' -not -path '*/DerivedData/*' 2>/dev/null | wc -l | tr -d ' ')"
echo "Fichiers web   : $(find . \( -name '*.tsx' -o -name '*.jsx' -o -name '*.vue' -o -name '*.svelte' -o -name '*.css' -o -name '*.scss' \) -not -path '*/node_modules/*' 2>/dev/null | wc -l | tr -d ' ')"

hr "1. Tailles de texte (repère : 5 à 7 valeurs distinctes au maximum)"
echo "-- SwiftUI .system(size:) / .font(... size) :"
top $SWIFT 'size: ?[0-9]+(\.[0-9]+)?'
echo "-- Web font-size / text-[..] :"
top $WEB 'font-size: ?[0-9.]+(px|rem|em)|text-\[[0-9.]+(px|rem)\]'

hr "2. Espacements (repère : une grille 4/8, soit 4 8 12 16 20 24 32)"
echo "-- SwiftUI .padding(n) / spacing: n :"
top $SWIFT '\.padding\(([.a-z]+, )?[0-9]+\)|spacing: ?[0-9]+'
echo "-- Web padding/margin/gap en px :"
top $WEB '(padding|margin|gap)(-[a-z]+)?: ?[0-9]+px'

hr "3. Rayons (repère : 3 valeurs ; cartes à 24-32 = tic d'IA fréquent)"
top $SWIFT 'cornerRadius: ?[0-9]+|RoundedRectangle\(cornerRadius: ?[0-9]+'
top $WEB 'border-radius: ?[0-9]+px|rounded-(2xl|3xl|\[[0-9]+px\])'

hr "4. Palettes par défaut des IA"
echo "-- Crème ~#F4F1EA / beige (cluster n° 1) :"
count -i '(#|0x)(F4F1EA|F4F2EC|F5F1E8|FAF7F2|F7F3EC|FDF8F0|F5F0E8)'
echo "-- Violet / lavande / indigo (« Purple problem ») :"
count -i '(#|0x)(6B5FCF|7C3AED|8B5CF6|6366F1|A78BFA|E3DDFB|4F46E5)|indigo-|violet-|purple-'
echo "-- Terracotta ~#D97757 :"
count -i '(#|0x)(D97757|E07A5F|C2410C)'
echo "-- Noir teinté au lieu de noir (#0B0B0B, #111) :"
count -i '(#|0x)(0B0B0B|111111|111)\b'

hr "5. Dégradés décoratifs (repère : 0 hors graphiques et photos)"
count $SWIFT 'LinearGradient|RadialGradient|AngularGradient|MeshGradient'
count $WEB 'linear-gradient|radial-gradient|bg-gradient-to-|from-[a-z]+-[0-9]+'

hr "6. Ombres (repère : seulement les éléments flottants)"
count $SWIFT '\.shadow\('
count $WEB 'box-shadow|shadow-(sm|md|lg|xl|2xl)'

hr "7. Cartes empilées (repère : la carte doit encoder une hiérarchie)"
echo "-- modificateurs ou classes « card » :"
count -i 'card\(|Card\b|\.card|class="[^"]*card'

hr "8. Symboles et caractères qui trahissent une IA"
echo "-- ✨ / sparkles / wand :"
count '✨|sparkles|wand\.and\.stars|Sparkles'
echo "-- Flèche « → » dans des libellés :"
count '→'
echo "-- Tiret cadratin « — » dans des libellés (garder pour « aucune valeur ») :"
count '"[^"]*—[^"]*"'
echo "-- Chevrons et croix en caractères (▾ ▸ › ✕ ×) au lieu d'icônes :"
count '"[^"]*(▾|▸|▼|›|✕|✖)[^"]*"'
echo "-- Emoji dans le code d'interface (à vérifier un par un) :"
grep -rEn $EXCL $SWIFT $WEB '[😀-🙏🚀-🛿🌀-🗿✅⭐️🔥💡📈📊🎯]' . 2>/dev/null | head -10

hr "9. Typographie de gabarit"
echo "-- Capitales forcées (textCase(.uppercase), uppercase, tracking large) :"
count $SWIFT 'textCase\(\.uppercase\)|\.tracking\([1-9]|\.kerning\([1-9]|uppercased\(\)'
count $WEB 'text-transform: ?uppercase|uppercase|tracking-(wide|wider|widest)|letter-spacing: ?0?\.[1-9]'
echo "-- Chaînes « A · B · C » :"
count '"[^"]*· [^"]*·[^"]*"'
echo "-- Polices par défaut (Inter, Space Grotesk, monospace pour des étiquettes) :"
count -i 'Inter\b|Space Grotesk|font-mono|\.monospaced\(\)'

hr "10. iOS : écarts au natif"
echo "-- Barre d'onglets ou bouton retour maison (à vérifier) :"
count $SWIFT 'TabBar|CustomTab|chevron\.left'
echo "-- Tailles en dur sans Dynamic Type (.system(size:) sans relativeTo) :"
count $SWIFT '\.system\(size:'
echo "-- Retours haptiques déclaratifs vs impératifs :"
echo "   sensoryFeedback: $(count $SWIFT 'sensoryFeedback')   UIImpactFeedbackGenerator: $(count $SWIFT 'FeedbackGenerator')"
echo "-- Effets de symboles / chiffres qui roulent :"
echo "   symbolEffect: $(count $SWIFT 'symbolEffect')   numericText: $(count $SWIFT 'numericText')"

hr "11. Web : accessibilité et comportements de gabarit"
echo "-- Focus supprimé (outline: none / outline-none sans remplacement visible) :"
count $WEB 'outline: ?(none|0)\b|outline-none'
echo "-- Éléments non interactifs rendus cliquables (div/span onClick) :"
count $WEB '<(div|span)[^>]*onClick'
echo "-- Images sans alt :"
grep -rEho $EXCL $WEB '<img[^>]*>' . 2>/dev/null | grep -vc 'alt=' | tr -d ' '
echo "-- Survol qui fait grossir, transition: all :"
count $WEB 'hover:scale-|transition: ?all|transition-all'
echo "-- Valeurs arbitraires Tailwind (contournent l'échelle) :"
count $WEB '(p|m|gap|w|h|text|rounded|top|left)-\[[0-9.]+(px|rem)\]'
echo "-- 100vh (coupé par la barre d'adresse mobile) :"
count $WEB '100vh|h-screen'
echo "-- z-index en escalade (≥ 999) :"
count $WEB 'z-index: ?[0-9]{3,}|z-\[[0-9]{3,}\]'
echo "-- Glassmorphism / flou de fond :"
count $WEB 'backdrop-filter|backdrop-blur'

hr "12. Textes d'interface à relire (verbes vagues)"
count -i '"(Submit|Click here|Learn more|Get started|Envoyer|Valider|Cliquez ici|En savoir plus)"'

echo
echo "Fin. Lire le rapport avec UNSLOP.md et checklists/catalogue-des-tics.md, puis regarder les captures."
