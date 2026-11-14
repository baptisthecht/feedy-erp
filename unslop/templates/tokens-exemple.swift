// Squelette de jetons SwiftUI. LES VALEURS SONT NEUTRES ET PROVISOIRES : elles montrent la structure, pas un style.
// Les remplacer par celles de la direction choisie pour le projet (tirée de son sujet).
// Règle : aucun écran n'écrit une couleur, une taille, un espacement ou un rayon littéral ; tout passe par ces jetons.
// La même logique vaut pour Jetpack Compose (MaterialTheme + objets de jetons) ou Flutter (ThemeData + extensions).

import SwiftUI
import UIKit

// MARK: Couleurs, nommées par rôle ; chaque jeton a sa valeur claire ET sa valeur sombre (sombre conçu, pas inversé).

enum AppColor {
    static let background    = dyn(0xFFFFFF, 0x111113)
    static let surface       = dyn(0xF4F4F5, 0x1A1A1D)   // bloc posé sur le fond (par la teinte)
    static let separator     = dyn(0xE4E4E7, 0x2E2E33)
    static let textPrimary   = dyn(0x18181B, 0xF4F4F5)
    static let textSecondary = dyn(0x52525B, 0xA1A1AA)   // vérifier ≥ 4,5:1 sur background et surface
    static let action        = dyn(0x18181B, 0xF4F4F5)   // UNE seule couleur d'action (à choisir pour le projet)
    static let onAction      = dyn(0xFFFFFF, 0x111113)
    // Statuts seulement : jamais en décoration, jamais seuls (toujours avec une icône ou un mot).
    static let positive      = dyn(0x15803D, 0x4ADE80)
    static let alert         = dyn(0xB91C1C, 0xF87171)
    static let warning       = dyn(0xB45309, 0xFBBF24)
    // Ambiance tirée du sujet, à UN seul endroit de l'écran.
    static let ambiance      = dyn(0xE4E4E7, 0x232327)
    static let ambianceInk   = dyn(0x18181B, 0xF4F4F5)

    static func dyn(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
                  blue: CGFloat(hex & 0xff) / 255, alpha: 1)
    }
}

// MARK: Typographie : la police système par défaut ; une police d'affichage seulement si la direction en choisit une,
// et seulement aux moments d'affichage. Toujours relative à un style (Dynamic Type), tester jusqu'à AX5.

enum AppFont {
    static let largeTitle = Font.largeTitle.weight(.bold)
    static let title      = Font.title2.weight(.semibold)
    static let heading    = Font.headline
    static let body       = Font.body
    static let callout    = Font.callout
    static let caption    = Font.caption
    // Police choisie : .custom("<Nom>", size: 17, relativeTo: .body)
}

// MARK: Espacements, rayons, mouvement.

enum AppMetrics {
    // Grille de 4.
    static let xs: CGFloat = 4, s: CGFloat = 8, m: CGFloat = 12, l: CGFloat = 16, xl: CGFloat = 20, xxl: CGFloat = 24, xxxl: CGFloat = 32
    static let screenPadding: CGFloat = 16
    // Trois rayons, toujours en style .continuous ; imbriqué = rayon du parent − marge.
    static let smallRadius: CGFloat = 8
    static let blockRadius: CGFloat = 12
    static let sheetRadius: CGFloat = 20
    static let minTouch: CGFloat = 44
}

extension Animation {
    /// Ressort court pour les changements d'état (bascule, sélection, ouverture).
    static let app = Animation.spring(response: 0.3, dampingFraction: 0.8)
}

// MARK: Exemple d'usage

struct ExampleRow: View {
    let title: String
    let value: String
    var body: some View {
        HStack(spacing: AppMetrics.m) {
            Text(title).font(AppFont.heading).foregroundStyle(AppColor.textPrimary)
            Spacer(minLength: AppMetrics.s)
            Text(value).font(AppFont.heading).monospacedDigit()           // chiffres tabulaires
                .contentTransition(.numericText())                        // le chiffre roule quand il change
        }
        .padding(.vertical, AppMetrics.m)
        .frame(minHeight: AppMetrics.minTouch)
        .accessibilityElement(children: .combine)                        // lu d'un bloc par VoiceOver
    }
}
