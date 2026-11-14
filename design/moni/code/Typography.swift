#if os(iOS)
import SwiftUI

/// Gabarito (800) pour les titres, noms de mois et montants ; Figtree pour le texte (refonte « Saison », 5 nov. 2026).
/// Les deux polices sont variables (axe de graisse) et suivent Dynamic Type via `relativeTo`.
/// Fichiers embarqués : Gabarito-Variable.ttf et Figtree-Variable.ttf (déclarés dans UIAppFonts).
public enum MoniFont {
    public static func display(_ size: CGFloat, relativeTo style: Font.TextStyle = .largeTitle) -> Font {
        .custom("Gabarito", size: size, relativeTo: style).weight(.heavy)
    }
    public static func heading(_ size: CGFloat, relativeTo style: Font.TextStyle = .headline) -> Font {
        .custom("Gabarito", size: size, relativeTo: style).weight(.heavy)
    }
    public static func text(_ size: CGFloat, weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        .custom("Figtree", size: size, relativeTo: style).weight(weight == .regular ? .medium : weight)
    }

    /// Échelle : grand chiffre 44, titre d'écran 32, montant 30 / 22, titre de section 21, texte 16, libellé 14, légende 13.
    public static let hero = display(44)
    public static let balance = display(30, relativeTo: .title)
    public static let screenTitle = display(32, relativeTo: .title)
    public static let navTitle = heading(18)
    public static let cardAmount = display(22, relativeTo: .title2)
    public static let sectionTitle = heading(21, relativeTo: .title3)
    public static let cardTitle = heading(17)
    public static let body = text(16)
    public static let bodyStrong = text(16, weight: .semibold)
    public static let label = text(14, weight: .semibold, relativeTo: .subheadline)
    public static let caption = text(13, relativeTo: .caption)
    public static let captionStrong = text(13, weight: .bold, relativeTo: .caption)
}

public enum MoniMetrics {
    public static let screenPadding: CGFloat = 20
    /// Rayon des blocs et des boutons (« 18 », choisi par Baptist).
    public static let cardRadius: CGFloat = 18
    public static let rowRadius: CGFloat = 14
    public static let buttonRadius: CGFloat = 18
    /// Coin de la feuille blanche posée sur la couleur du mois.
    public static let sheetRadius: CGFloat = 34
    public static let cardPadding: CGFloat = 16
    public static let blockSpacing: CGFloat = 16
    public static let minTouch: CGFloat = 44
    /// Largeur maximale du contenu d'un écran sur iPad et Mac (H1).
    public static let readableWidth: CGFloat = 720
}
#endif

#if os(iOS)
import UIKit

extension MoniFont {
    /// Police UIKit d'une graisse donnée pour une police variable embarquée (axe « wght »).
    public static func uiFont(_ family: String, size: CGFloat, weight: CGFloat) -> UIFont {
        let d = UIFontDescriptor(fontAttributes: [.family: family,
                                                  UIFontDescriptor.AttributeName(rawValue: kCTFontVariationAttribute as String): [0x77676874: weight]])
        return UIFont(descriptor: d, size: size)
    }

    /// Barres de navigation « Saison » : fond transparent (la couleur du mois passe dessous), titres Gabarito 800 à
    /// l'encre du mois. À appeler une fois au lancement.
    @MainActor public static func installNavigationAppearance() {
        let a = UINavigationBarAppearance()
        a.configureWithTransparentBackground()
        let ink = UIColor(MoniColor.monthInk)
        a.titleTextAttributes = [.font: UIFontMetrics(forTextStyle: .headline).scaledFont(for: uiFont("Gabarito", size: 18, weight: 800)), .foregroundColor: ink]
        a.largeTitleTextAttributes = [.font: UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: uiFont("Gabarito", size: 32, weight: 800)), .foregroundColor: ink]
        UINavigationBar.appearance().standardAppearance = a
        UINavigationBar.appearance().scrollEdgeAppearance = a
        UINavigationBar.appearance().compactAppearance = a
    }
}
#endif
