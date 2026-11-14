#if os(iOS)
import SwiftUI
import UIKit
import AudioToolbox
import CoreHaptics
import AVFoundation
import Observation
import MoniCore

// MARK: - Retours haptiques (ticket F1)

/// Point d'entrée unique des vibrations : une intention par geste, jamais deux vibrations pour une action.
/// iOS respecte de lui-même le réglage « Vibrations système » de l'utilisateur.
@MainActor
public enum Haptics {
    private static let light = UIImpactFeedbackGenerator(style: .light)
    private static let rigid = UIImpactFeedbackGenerator(style: .rigid)
    private static let notify = UINotificationFeedbackGenerator()
    private static let select = UISelectionFeedbackGenerator()

    /// Pointer, dépointer, toucher une carte.
    public static func tap() { light.impactOccurred() }
    /// Choisir un mois, une pastille, un point de graphique.
    public static func selection() { select.selectionChanged() }
    /// Enregistrement réussi.
    public static func success() { notify.notificationOccurred(.success) }
    /// Suppression, action destructive confirmée.
    public static func warning() { notify.notificationOccurred(.warning) }
    /// Erreur bloquante (validation refusée).
    public static func error() { notify.notificationOccurred(.error) }
    /// Saisie enregistrée (retour du 8 nov. : « comme Apple Pay ») : deux tapes nettes, calées sur les deux notes du
    /// son `moni-saved` (0 et 75 ms). Core Haptics quand l'iPhone le permet, sinon la vibration « succès » d'iOS.
    public static func saved() {
        guard let engine = hapticEngine() else { return success() }
        do {
            let events = [
                CHHapticEvent(eventType: .hapticTransient, parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: 0.75),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.55)], relativeTime: 0),
                CHHapticEvent(eventType: .hapticTransient, parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: 1.0),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.75)], relativeTime: 0.075),
            ]
            try engine.start()
            try engine.makePlayer(with: CHHapticPattern(events: events, parameters: [])).start(atTime: CHHapticTimeImmediate)
        } catch { success() }
    }

    private static var engine: CHHapticEngine?
    private static func hapticEngine() -> CHHapticEngine? {
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return nil }
        if let engine { return engine }
        guard let e = try? CHHapticEngine() else { return nil }
        e.isAutoShutdownEnabled = true   // s'arrête seul entre deux saisies (batterie)
        e.resetHandler = { [weak e] in try? e?.start() }
        engine = e
        return e
    }

    /// Moment fort : objectif atteint, défi réussi.
    public static func celebrate() {
        notify.notificationOccurred(.success)
        Task { try? await Task.sleep(for: .milliseconds(140)); rigid.impactOccurred(intensity: 0.7) }
    }
}

// MARK: - Sons discrets (V2-51)

/// Un son court à l'enregistrement et au pointage, comme Apple Pay. Sons système : muets en mode silencieux,
/// au volume du système, sans couper la musique. Réglage « Sons » (Profil › Apparence), actif par défaut.
@MainActor
public enum Sounds {
    public static let key = "moni.sounds"
    public static var isOn: Bool {
        get { UserDefaults.standard.object(forKey: key) as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }
    private static var loaded: [String: SystemSoundID] = [:]

    /// Saisie enregistrée : « ding » à deux notes.
    public static func saved() { play("moni-saved") }
    /// Transaction pointée : « tic » bref (rien au dépointage).
    public static func cleared() { play("moni-cleared") }

    private static func play(_ name: String) {
        guard isOn else { return }
        if loaded[name] == nil {
            guard let url = Bundle.main.url(forResource: name, withExtension: "wav") else { return }
            var id: SystemSoundID = 0
            guard AudioServicesCreateSystemSoundID(url as CFURL, &id) == kAudioServicesNoError else { return }
            loaded[name] = id
        }
        if let id = loaded[name] { AudioServicesPlaySystemSound(id) }
    }
}

// MARK: - Musique du bilan (8 nov. 2026)

/// Boucle « Doux » des bilans du mois et de l'année (tools/make_recap_music.py, composée pour Moni, sans droits).
/// Muette avec le bouton silencieux de l'iPhone (catégorie « ambiant »), ne coupe pas la musique de l'utilisateur :
/// si une autre app joue déjà, rien. Coupable depuis la story, choix retenu.
@MainActor
public enum RecapMusic {
    public static let key = "moni.recapMusic"
    public static var isOn: Bool {
        get { UserDefaults.standard.object(forKey: key) as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: key); if newValue { start() } else { stop() } }
    }
    private static var player: AVAudioPlayer?

    public static func start() {
        guard isOn, player?.isPlaying != true else { return }
        let session = AVAudioSession.sharedInstance()
        guard !session.isOtherAudioPlaying,
              let url = Bundle.main.url(forResource: "moni-recap", withExtension: "m4a") else { return }
        try? session.setCategory(.ambient, mode: .default)
        try? session.setActive(true)
        guard let p = try? AVAudioPlayer(contentsOf: url) else { return }
        p.numberOfLoops = -1
        p.volume = 0
        p.play()
        p.setVolume(0.6, fadeDuration: 1.2)
        player = p
    }

    public static func stop() {
        guard let p = player else { return }
        player = nil
        p.setVolume(0, fadeDuration: 0.5)
        Task { try? await Task.sleep(for: .milliseconds(550)); p.stop() }
    }
}

// MARK: - Mode discret (ticket G1)

/// Montants masqués d'un geste. Observable : toute vue qui affiche un montant via `shown()` se redessine seule.
@MainActor
@Observable
public final class DiscreetMode {
    public static let shared = DiscreetMode()
    static let key = "moni.discreet"
    static let atLaunchKey = "moni.discreetAtLaunch"

    public var isOn: Bool {
        didSet { UserDefaults.standard.set(isOn, forKey: Self.key) }
    }
    /// « Masquer les montants à l'ouverture » (Profil).
    public var hideAtLaunch: Bool {
        didSet { UserDefaults.standard.set(hideAtLaunch, forKey: Self.atLaunchKey) }
    }

    /// « Siri ne lit pas les montants » (A2) : Siri répond sans chiffres.
    public var hideForSiri: Bool {
        didSet { UserDefaults.standard.set(hideForSiri, forKey: Self.siriKey) }
    }
    public static let siriKey = "moni.discreetSiri"

    private init() {
        let d = UserDefaults.standard
        hideForSiri = d.bool(forKey: Self.siriKey)
        hideAtLaunch = d.bool(forKey: Self.atLaunchKey)
        isOn = d.bool(forKey: Self.atLaunchKey) || d.bool(forKey: Self.key)
    }

    public func toggle() {
        withAnimation(.snappy(duration: 0.25)) { isOn.toggle() }
        Haptics.selection()
    }

    /// Texte de remplacement : longueur fixe, pour ne pas laisser deviner l'ordre de grandeur.
    public static let mask = "••• €"
}

extension Money {
    /// Montant affiché à l'écran : masqué en mode discret. À utiliser dans les vues à la place de `formatted()`.
    @MainActor public func shown(signed: Bool = false) -> String {
        DiscreetMode.shared.isOn ? (signed && isNegative ? "−" : "") + DiscreetMode.mask : formatted(signed: signed)
    }
    /// Variante sans centimes (`formattedEuros`).
    @MainActor public func shownEuros(signed: Bool = false) -> String {
        DiscreetMode.shared.isOn ? (signed && isNegative ? "−" : "") + DiscreetMode.mask : formattedEuros(signed: signed)
    }
}

extension String {
    /// Texte calculé par le moteur (analyse, aide) : ses montants sont masqués en mode discret.
    @MainActor public var discreetMasked: String {
        guard DiscreetMode.shared.isOn else { return self }
        let pattern = #"[−-]?\d{1,3}(?:[   ]\d{3})*(?:,\d{1,2})?[  ]?€"#
        return replacingOccurrences(of: pattern, with: DiscreetMode.mask, options: .regularExpression)
    }
}

// MARK: - Animations (ticket F1)

extension Animation {
    /// Courbe commune de Moni : courte, sans rebond appuyé.
    public static let moni = Animation.snappy(duration: 0.3)
}

/// Apparition douce, une seule fois, d'une carte ou d'une section ; simple fondu si « Réduire les animations ».
struct MoniAppear: ViewModifier {
    let delay: Double
    @State private var visible = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .opacity(visible ? 1 : 0)
            .offset(y: visible || reduceMotion ? 0 : 10)
            .onAppear {
                guard !visible else { return }
                withAnimation(.easeOut(duration: reduceMotion ? 0.2 : 0.35).delay(delay)) { visible = true }
            }
    }
}

/// Carte ou ligne tappable : léger enfoncement au toucher.
public struct MoniPressStyle: ButtonStyle {
    public init() {}
    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .hoverEffect(.highlight)   // pointeur (iPad, Mac ; H1)
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.snappy(duration: 0.18), value: configuration.isPressed)
    }
}

extension View {
    public func moniAppear(delay: Double = 0) -> some View { modifier(MoniAppear(delay: delay)) }
}
#endif

#if os(iOS)
// MARK: - États vides (ticket F8)

/// État vide : symbole dans un cercle d'accent, titre, phrase qui dit quoi faire, action facultative.
public struct EmptyState: View {
    let symbol: String
    let title: String
    let message: String
    let actionTitle: String?
    let action: (() -> Void)?
    var compact: Bool

    public init(_ title: String, symbol: String, message: String, actionTitle: String? = nil, compact: Bool = false,
                action: (() -> Void)? = nil) {
        self.title = title; self.symbol = symbol; self.message = message; self.actionTitle = actionTitle
        self.action = action; self.compact = compact
    }

    public var body: some View {
        VStack(spacing: compact ? 8 : 12) {
            Image(systemName: symbol)
                .font(.system(size: compact ? 20 : 26, weight: .semibold))
                .foregroundStyle(MoniColor.accentInk)
                .frame(width: compact ? 48 : 64, height: compact ? 48 : 64)
                .background(MoniColor.accent, in: Circle())
                .accessibilityHidden(true)
            Text(title).font(MoniFont.heading(compact ? 15 : 17)).multilineTextAlignment(.center)
            Text(message).font(MoniFont.text(14)).foregroundStyle(MoniColor.textSecondary).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if let actionTitle, let action {
                Button(actionTitle, action: action).buttonStyle(OutlineButtonStyle()).padding(.top, 4)
            }
        }
        .padding(.vertical, compact ? 16 : 28).padding(.horizontal, 20)
        .frame(maxWidth: .infinity)
        .moniCard()
        .accessibilityElement(children: .contain)
    }
}
#endif
