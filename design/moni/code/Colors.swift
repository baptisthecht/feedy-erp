#if os(iOS)
import SwiftUI
import UIKit
import Observation
import MoniCore

/// Direction « Saison » (refonte UI validée par Baptist le 5 nov. 2026, maquettes `UIUX/figma/maquettes.html`) :
/// le haut de chaque écran prend la couleur du mois budgétaire en cours ; une feuille blanche arrondie tombe dessus.
/// Douze teintes douces, une version claire et une sombre ; aucune ne se confond avec le vert et le rouge des statuts.
public enum MonthPalette {
    /// (teinte claire, encre sur la teinte claire, teinte sombre, encre sur la teinte sombre), de janvier à décembre.
    static let tones = MonthTones.all

    /// Nom du mois pour le sélecteur d'apparence.
    public static func name(_ month: Int) -> String {
        let names = [String(localized: "Janvier"), String(localized: "Février"), String(localized: "Mars"), String(localized: "Avril"),
                     String(localized: "Mai"), String(localized: "Juin"), String(localized: "Juillet"), String(localized: "Août"),
                     String(localized: "Septembre"), String(localized: "Octobre"), String(localized: "Novembre"), String(localized: "Décembre")]
        return names[(max(1, min(12, month))) - 1]
    }

    /// Abréviation usuelle du mois (« janv. », « mars », « juil. ») dans la langue de l'app.
    public static func shortName(_ month: Int) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "fr")
        let names = f.shortStandaloneMonthSymbols ?? []
        let i = max(1, min(12, month)) - 1
        guard i < names.count else { return name(month) }
        return names[i].prefix(1).uppercased() + names[i].dropFirst()
    }

    /// Teinte et encre d'un mois donné (aperçus du sélecteur), indépendantes du thème courant.
    public static func swatch(_ month: Int) -> (tint: Color, ink: Color) {
        let t = tones[max(1, min(12, month)) - 1]
        return (Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: t.2) : UIColor(hex: t.0) }),
                Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: t.3) : UIColor(hex: t.1) }))
    }
}

/// Ancienne couleur d'accent au choix (F4). Gardée pour lire les réglages et les widgets existants ; la couleur
/// d'accent suit désormais le mois (`MonthPalette`).
public enum AccentTheme: String, CaseIterable, Identifiable, Sendable {
    case lavande, sauge, peche, bleu, sable
    public var id: String { rawValue }
    public var name: String {
        switch self { case .lavande: String(localized: "Lavande"); case .sauge: String(localized: "Sauge"); case .peche: String(localized: "Pêche"); case .bleu: String(localized: "Bleu"); case .sable: String(localized: "Sable") }
    }
}

/// Mode d'affichage (ticket F7) : automatique, clair ou sombre.
public enum AppearanceMode: String, CaseIterable, Identifiable, Sendable {
    case system, light, dark
    public var id: String { rawValue }
    public var name: String { switch self { case .system: String(localized: "Automatique"); case .light: String(localized: "Clair"); case .dark: String(localized: "Sombre") } }
    public var colorScheme: ColorScheme? { switch self { case .system: nil; case .light: .light; case .dark: .dark } }
}

/// Réglages d'apparence (par appareil). Les couleurs dynamiques lisent `ThemeStore` au moment de s'afficher ;
/// `version` change à chaque réglage pour reconstruire l'écran (SwiftUI garde sinon les couleurs déjà résolues).
@MainActor
@Observable
public final class Appearance {
    public static let shared = Appearance()

    public var accent: AccentTheme { didSet { save(); version += 1 } }
    public var mode: AppearanceMode { didSet { save(); version += 1 } }
    public var pureBlack: Bool { didSet { ThemeStore.pureBlack = pureBlack; save(); version += 1 } }
    /// Couleur figée (1…12), ou 0 : la couleur suit le mois budgétaire en cours.
    public var frozenMonth: Int { didSet { ThemeStore.frozenMonth = frozenMonth; save(); version += 1 } }
    /// Mois budgétaire en cours (1…12), fixé par l'app à chaque chargement.
    public var currentMonth: Int {
        didSet { guard currentMonth != oldValue else { return }; ThemeStore.currentMonth = currentMonth; save(); version += 1 }
    }
    public private(set) var version = 0

    /// Mois dont la couleur est affichée.
    public var shownMonth: Int { frozenMonth > 0 ? frozenMonth : currentMonth }

    private init() {
        let d = UserDefaults.standard
        accent = AccentTheme(rawValue: d.string(forKey: "moni.accent") ?? "") ?? .lavande
        mode = AppearanceMode(rawValue: d.string(forKey: "moni.appearance") ?? "") ?? .system
        pureBlack = d.bool(forKey: "moni.pureBlack")
        frozenMonth = d.integer(forKey: "moni.frozenMonth")
        let m = d.integer(forKey: "moni.currentMonth")
        currentMonth = (1...12).contains(m) ? m : Calendar.current.component(.month, from: Date())
        ThemeStore.pureBlack = pureBlack; ThemeStore.frozenMonth = frozenMonth; ThemeStore.currentMonth = currentMonth
    }

    private func save() {
        let d = UserDefaults.standard
        d.set(accent.rawValue, forKey: "moni.accent"); d.set(mode.rawValue, forKey: "moni.appearance"); d.set(pureBlack, forKey: "moni.pureBlack")
        d.set(frozenMonth, forKey: "moni.frozenMonth"); d.set(currentMonth, forKey: "moni.currentMonth")
    }
}

/// Copie des réglages lisible depuis n'importe quel fil (les couleurs dynamiques d'UIKit peuvent être résolues
/// hors du fil principal). Écrite seulement par `Appearance`, sur le fil principal, ou par les extensions.
/// Mois affiché par un écran (1…12) : sa teinte remplace celle du mois en cours, avec un fondu (V2-49). `nil` = le
/// mois en cours. Ignoré quand la couleur est figée (Profil › Apparence).
private struct MonthToneKey: EnvironmentKey { static let defaultValue: Int? = nil }
extension EnvironmentValues {
    public var monthTone: Int? {
        get { self[MonthToneKey.self] }
        set { self[MonthToneKey.self] = newValue }
    }
}

extension MoniColor {
    public static func month(tone: Int?) -> Color {
        guard let tone, ThemeStore.frozenMonth == 0, (1 ... 12).contains(tone) else { return month }
        return MonthPalette.swatch(tone).tint
    }
    public static func monthInk(tone: Int?) -> Color {
        guard let tone, ThemeStore.frozenMonth == 0, (1 ... 12).contains(tone) else { return monthInk }
        return MonthPalette.swatch(tone).ink
    }
}

public enum ThemeStore {
    /// Extensions (widgets) : applique le thème publié par l'app. `accent` vaut « m11 » pour la couleur de novembre.
    public static func use(accent: String?, pureBlack: Bool?) {
        if let a = accent, a.hasPrefix("m"), let m = Int(a.dropFirst()), (1...12).contains(m) { currentMonth = m; frozenMonth = 0 }
        if let p = pureBlack { Self.pureBlack = p }
    }
    /// Identifiant publié pour les widgets.
    public static var widgetAccent: String { "m\(month)" }
    nonisolated(unsafe) static var pureBlack: Bool = UserDefaults.standard.bool(forKey: "moni.pureBlack")
    nonisolated(unsafe) static var frozenMonth: Int = UserDefaults.standard.integer(forKey: "moni.frozenMonth")
    nonisolated(unsafe) static var currentMonth: Int = {
        let m = UserDefaults.standard.integer(forKey: "moni.currentMonth")
        return (1...12).contains(m) ? m : Calendar.current.component(.month, from: Date())
    }()
    static var month: Int { frozenMonth > 0 ? frozenMonth : currentMonth }
}

/// Palette Moni « Saison ». Clair : blanc, encre brun très sombre. Sombre : couleurs de la direction « Nuit »
/// (fond presque noir, surfaces par la teinte, ambre pour l'action). Vert et rouge réservés aux statuts.
public enum MoniColor {
    /// Fond des écrans (la feuille blanche).
    public static let background = neutralDynamic(0xFFFFFF, 0x0E0F12, pure: 0x000000)
    /// Surface posée sur le fond quand elle doit se détacher (feuilles système, menus).
    public static let surface = neutralDynamic(0xFFFFFF, 0x17191E, pure: 0x0E0E0E)
    /// Bloc discret sur la feuille (enveloppes, encadrés, touches du clavier) : jamais d'ombre.
    public static let card = neutralDynamic(0xF5F2EE, 0x17191E, pure: 0x111111)
    /// Feuille des listes et formulaires : chaude en clair (lignes blanches dessus), fond Nuit en sombre.
    public static let formSheet = neutralDynamic(0xF5F2EE, 0x0E0F12, pure: 0x000000)
    /// Pastilles, pistes de jauge, fonds d'étiquettes neutres.
    public static let neutral = neutralDynamic(0xECE6DE, 0x262930, pure: 0x1E1E1E)
    public static let separator = neutralDynamic(0xEEE8E2, 0x262930, pure: 0x1A1A1A)
    public static let textPrimary = dynamic(0x1B1714, 0xF4F4F6)
    public static let textSecondary = dynamic(0x6F6760, 0x9B9DA6)
    /// Bouton principal, sélection, bouton « + ».
    public static let action = dynamic(0x1B1714, 0xFFB547)
    public static let onAction = dynamic(0xFFFFFF, 0x141414)
    /// Couleur du mois (haut des écrans) et son encre.
    public static let month = monthDynamic(ink: false)
    public static let monthInk = monthDynamic(ink: true)
    /// L'accent suit le mois : fond doux = teinte, encre = encre du mois, soutenu = encre des données (barres, courbes).
    public static let accent = month
    public static let accentInk = monthInk
    public static let accentStrong = dynamic(0x1B1714, 0xFFB547)
    public static let positive = dynamic(0x13734A, 0x4BD48B)
    public static let positiveBackground = dynamic(0xDCEFE2, 0x163024)
    public static let alert = dynamic(0xB42318, 0xFF7A6B)
    public static let alertBackground = dynamic(0xFDE3DF, 0x3A1C19)
    /// « Un peu vite », « à pointer ».
    public static let warning = dynamic(0xC2760C, 0xFFB547)
    public static let warningBackground = dynamic(0xFFF0D6, 0x3A2E17)

    /// Pastels des catégories (fond de l'emoji dans les listes) : une teinte stable par catégorie.
    static let pastels: [(UInt32, UInt32)] = [
        (0xE4F1DC, 0x24361C), (0xFDE7D6, 0x3E2412), (0xFFF1C9, 0x3A2E10), (0xF3E1F1, 0x3A2038),
        (0xDDEBF7, 0x1C2C3A), (0xFBE0E0, 0x3E1D1D), (0xE3EEE6, 0x1D3324), (0xECE7F6, 0x2A2440),
    ]
    public static func pastel(_ key: String) -> Color {
        var h: UInt64 = 5381
        for b in key.utf8 { h = (h &* 33) &+ UInt64(b) }
        let p = pastels[Int(h % UInt64(pastels.count))]
        return dynamic(p.0, p.1)
    }

    static func dynamic(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { traits in UIColor(hex: traits.userInterfaceStyle == .dark ? dark : light) })
    }

    static func neutralDynamic(_ light: UInt32, _ dark: UInt32, pure: UInt32) -> Color {
        Color(UIColor { traits in
            UIColor(hex: traits.userInterfaceStyle == .dark ? (ThemeStore.pureBlack ? pure : dark) : light)
        })
    }

    static func monthDynamic(ink: Bool) -> Color {
        Color(UIColor { traits in
            let t = MonthPalette.tones[ThemeStore.month - 1]
            let dark = traits.userInterfaceStyle == .dark
            return UIColor(hex: ink ? (dark ? t.3 : t.1) : (dark ? t.2 : t.0))
        })
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
                  blue: CGFloat(hex & 0xff) / 255, alpha: 1)
    }
}

extension View {
    /// Reconstruit la vue quand la couleur du mois ou le noir pur changent (à poser sur les contenus, pas sur une vue
    /// qui présente une feuille : la feuille se fermerait).
    @MainActor public func moniThemed() -> some View { id(Appearance.shared.version) }
}
#endif
