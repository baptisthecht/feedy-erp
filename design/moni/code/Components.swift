#if os(iOS)
import SwiftUI
import MoniCore

// MARK: - Surfaces

public struct CardBackground: ViewModifier {
    let color: Color
    let padding: CGFloat
    let radius: CGFloat
    public func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(color, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

extension View {
    /// Bloc Moni posé sur la feuille : fond discret, coins 18, aucune ombre.
    public func moniCard(_ color: Color = MoniColor.card, padding: CGFloat = MoniMetrics.cardPadding,
                         radius: CGFloat = MoniMetrics.cardRadius) -> some View {
        modifier(CardBackground(color: color, padding: padding, radius: radius))
    }

    public func moniScreen() -> some View {
        background(MoniColor.background.ignoresSafeArea())
    }
}

// MARK: - Boutons

/// Bouton principal : plein, encre (ambre en sombre), 54 pt, coins 18.
public struct PrimaryButtonStyle: ButtonStyle {
    public init() {}
    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(MoniFont.text(17, weight: .bold))
            .multilineTextAlignment(.center)
            .foregroundStyle(MoniColor.onAction)
            // Marges : aux grandes tailles le libellé passe sur deux lignes sans toucher les bords.
            .padding(.horizontal, 20).padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(MoniColor.action, in: RoundedRectangle(cornerRadius: MoniMetrics.buttonRadius, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .opacity(configuration.isPressed ? 0.88 : 1)
            .animation(.snappy(duration: 0.18), value: configuration.isPressed)
    }
}

/// Bouton secondaire pleine largeur : contour encre, 54 pt, coins 18.
public struct SecondaryButtonStyle: ButtonStyle {
    public init() {}
    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(MoniFont.text(17, weight: .bold))
            .multilineTextAlignment(.center)
            .foregroundStyle(MoniColor.textPrimary)
            .padding(.horizontal, 20).padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 54)
            .overlay(RoundedRectangle(cornerRadius: MoniMetrics.buttonRadius, style: .continuous).strokeBorder(MoniColor.textPrimary, lineWidth: 1.5))
            .contentShape(RoundedRectangle(cornerRadius: MoniMetrics.buttonRadius, style: .continuous))
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

/// Petit bouton secondaire (dans un bloc) : contour fin, coins 12.
public struct OutlineButtonStyle: ButtonStyle {
    public init() {}
    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(MoniFont.text(14, weight: .bold))
            .foregroundStyle(MoniColor.textPrimary)
            .padding(.horizontal, 14)
            .frame(minHeight: 40)
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(MoniColor.textPrimary, lineWidth: 1.2))
            .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

/// Pilule de sélection (période, type, catégorie) : noire si sélectionnée, blanche sinon.
public struct SelectablePill: View {
    @Environment(\.onTint) private var onTint
    @Environment(\.monthTone) private var tone
    @Environment(\.colorScheme) private var scheme
    let title: String
    let selected: Bool
    let selectedColor: Color
    let action: () -> Void
    public init(_ title: String, selected: Bool, selectedColor: Color = MoniColor.action, action: @escaping () -> Void) {
        self.title = title; self.selected = selected; self.selectedColor = selectedColor; self.action = action
    }
    public var body: some View {
        Button {
            if !selected { Haptics.selection() }
            withAnimation(.moni) { action() }
        } label: {
            Text(title)
                .font(MoniFont.text(14, weight: selected ? .bold : .semibold))
                .lineLimit(1).fixedSize()
                .foregroundStyle(onTint ? (selected ? MoniColor.month(tone: tone) : MoniColor.monthInk(tone: tone))
                                 : selected && selectedColor == MoniColor.action ? MoniColor.onAction
                                 : selected ? MoniColor.textPrimary : MoniColor.textSecondary)
                .padding(.horizontal, 14)
                .frame(minHeight: 36)
                .background(onTint ? (selected ? MoniColor.monthInk(tone: tone) : Color.white.opacity(scheme == .dark ? 0.12 : 0.55))
                            : selected ? selectedColor : MoniColor.card, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

// MARK: - Étiquettes

public enum TagStyle { case neutral, accent, warning, positive, alert, inverted }

public struct Tag: View {
    let text: String
    let style: TagStyle
    public init(_ text: String, style: TagStyle = .neutral) { self.text = text; self.style = style }
    public var body: some View {
        Text(text)
            .font(MoniFont.text(12, weight: .bold, relativeTo: .caption2))
            .lineLimit(1).minimumScaleFactor(0.7)   // jamais coupée en deux (« prin / cipal »), réduite si la place manque
            .foregroundStyle(foreground)
            .padding(.horizontal, 9).padding(.vertical, 4)
            .background(background, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
    }
    private var foreground: Color {
        switch style {
        case .neutral: MoniColor.textPrimary
        case .accent: MoniColor.accentInk
        case .warning: MoniColor.warning
        case .positive: MoniColor.positive
        case .alert: MoniColor.alert
        case .inverted: MoniColor.onAction
        }
    }
    private var background: Color {
        switch style {
        case .neutral: MoniColor.neutral
        case .accent: MoniColor.accent
        case .warning: MoniColor.warningBackground
        case .positive: MoniColor.positiveBackground
        case .alert: MoniColor.alertBackground
        case .inverted: MoniColor.action
        }
    }
}

// MARK: - Montants

extension Money {
    /// Lecture VoiceOver : « moins 86 euros 40 ».
    public var spokenFrench: String {
        let c = cents < 0 ? -cents : cents
        let sign = cents < 0 ? String(localized: "moins ") : ""
        let rest = c % 100
        // Anglais (H5) : VoiceOver lit très bien « €86.40 ».
        if AppLanguage.isEnglish { return (cents < 0 ? "minus " : "") + Money(cents: c).englishFormatted() }
        return sign + String(c / 100) + " euros" + (rest == 0 ? "" : " " + String(rest))
    }
}

/// Montant en chiffres tabulaires ; vert seulement pour l'argent qui entre (signe + doublé de la couleur).
public struct AmountText: View {
    let amount: Money
    let signed: Bool
    let incoming: Bool
    let font: Font
    let color: Color?
    let approximate: Bool
    /// `color` impose une couleur (rouge d'alerte, statut) à la place de la règle « vert si entrant ».
    /// `approximate` : montant estimé (récurrence à montant variable, C4), affiché « ≈ 74,00 € » et lu « environ… ».
    public init(_ amount: Money, signed: Bool = false, incoming: Bool = false, font: Font = MoniFont.bodyStrong, color: Color? = nil,
                approximate: Bool = false) {
        self.amount = amount; self.signed = signed; self.incoming = incoming; self.font = font; self.color = color
        self.approximate = approximate
    }
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    public var body: some View {
        let hidden = DiscreetMode.shared.isOn
        let approx = approximate && !hidden
        Text((approx ? "≈\u{00A0}" : "") + amount.shown(signed: signed))
            .font(font)
            .monospacedDigit()
            .lineLimit(1).minimumScaleFactor(0.5)   // un montant ne se coupe jamais (« 6 450, / 00 € »)
            // Retour TestFlight (5 nov.) : à côté d'un libellé long, c'est le libellé qui passe à la ligne ; le montant
            // garde sa taille au lieu de rétrécir.
            .layoutPriority(1)
            .foregroundStyle(color ?? (incoming && amount.isPositive ? MoniColor.positive : MoniColor.textPrimary))
            // Les chiffres roulent quand le montant change (F1) ; simple fondu si « Réduire les animations ».
            .contentTransition(reduceMotion || hidden ? .opacity : .numericText(value: Double(amount.cents)))
            .animation(.moni, value: amount)
            .accessibilityLabel(hidden ? String(localized: "montant masqué") : (approx ? String(localized: "environ ") : "") + amount.spokenFrench)
    }
}

// MARK: - Progression

public struct ProgressRing: View {
    let progress: Double
    let lineWidth: CGFloat
    let color: Color
    let label: String?
    public init(_ progress: Double, lineWidth: CGFloat = 8, color: Color = MoniColor.accentStrong, label: String? = nil) {
        self.progress = min(1, max(0, progress)); self.lineWidth = lineWidth; self.color = color; self.label = label
    }
    public var body: some View {
        ZStack {
            Circle().stroke(MoniColor.neutral, lineWidth: lineWidth)
            Circle().trim(from: 0, to: progress)
                .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.moni, value: progress)
            if let label { Text(label).font(MoniFont.heading(12, relativeTo: .caption)).monospacedDigit() }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityValue(String(Int((progress * 100).rounded())) + " %")
    }
}

public struct ProgressBar: View {
    let progress: Double
    let color: Color
    let height: CGFloat
    public init(_ progress: Double, color: Color = MoniColor.accentStrong, height: CGFloat = 8) {
        self.progress = min(1, max(0, progress)); self.color = color; self.height = height
    }
    public var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(MoniColor.neutral)
                Capsule().fill(color).frame(width: geo.size.width * progress)
                    .animation(.moni, value: progress)
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

/// Barres verticales en pilule (répartition budgétaire).
public struct PillBars: View {
    public struct Item: Identifiable {
        public let id = UUID()
        public let label: String
        public let share: Double?
        public init(label: String, share: Double?) { self.label = label; self.share = share }
    }
    let items: [Item]
    let height: CGFloat
    public init(_ items: [Item], height: CGFloat = 124) { self.items = items; self.height = height }
    public var body: some View {
        HStack(alignment: .bottom, spacing: 8) {
            ForEach(items) { item in
                VStack(spacing: 6) {
                    ZStack(alignment: .bottom) {
                        Capsule().fill(MoniColor.neutral)
                        Capsule().fill(MoniColor.accent)
                            .frame(height: max(26, height * min(1, max(0, item.share ?? 0))))
                            .overlay(alignment: .bottom) {
                                Text(item.share.map { String(Int(($0 * 100).rounded())) } ?? "—")
                                    .font(MoniFont.text(12, weight: .bold, relativeTo: .caption2))
                                    .foregroundStyle(MoniColor.accentInk)
                                    .padding(.bottom, 8)
                            }
                    }
                    .frame(maxWidth: 34, maxHeight: height)
                    Text(item.label).font(MoniFont.text(11, relativeTo: .caption2)).foregroundStyle(MoniColor.textSecondary)
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(item.label)
                .accessibilityValue(item.share.map { String(Int(($0 * 100).rounded())) + String(localized: " % des revenus") } ?? String(localized: "aucun revenu"))
            }
        }
    }
}

// MARK: - Pastilles et pointage

/// Pastille d'une transaction : l'emoji de la catégorie sur son pastel (coins 14). Sans emoji, le symbole du type
/// sur fond neutre.
public struct TypeBadge: View {
    let kind: TransactionKind
    let size: CGFloat
    let emoji: String?
    let key: String?
    /// `emoji` : celui de la catégorie (F5) ; `key` : identifiant stable de la catégorie, qui choisit son pastel.
    public init(_ kind: TransactionKind, size: CGFloat = 42, emoji: String? = nil, key: String? = nil) {
        self.kind = kind; self.size = size; self.emoji = emoji; self.key = key
    }
    public var body: some View {
        Group {
            if let emoji {
                Text(emoji).font(.system(size: size * 0.5))
            } else {
                Image(systemName: kind.symbol).font(.system(size: size * 0.4, weight: .semibold)).foregroundStyle(MoniColor.textPrimary)
            }
        }
        .frame(width: size, height: size)
        .background(emoji != nil ? MoniColor.pastel(key ?? emoji ?? "") : MoniColor.card,
                    in: RoundedRectangle(cornerRadius: size * 0.33, style: .continuous))
        .accessibilityHidden(true)
    }
}

extension TransactionKind {
    public var label: String {
        switch self {
        case .income: String(localized: "Revenu")
        case .bill: String(localized: "Facture")
        case .expense: String(localized: "Dépense")
        case .saving: String(localized: "Épargne")
        case .savingWithdrawal: String(localized: "Reprise")
        case .refund: String(localized: "Remboursement")
        case .transfer: String(localized: "Transfert")
        }
    }
    /// Symbole SF du type (pastille sans emoji).
    public var symbol: String {
        switch self {
        case .income: "arrow.down.left"
        case .bill: "doc.text"
        case .expense: "cart"
        case .saving: "banknote"
        case .savingWithdrawal: "arrow.uturn.backward"
        case .refund: "arrow.uturn.left"
        case .transfer: "arrow.left.arrow.right"
        }
    }
    public var initial: String {
        switch self {
        case .income: "R"
        case .bill: "F"
        case .expense: "D"
        case .saving: "É"
        case .savingWithdrawal: "P"
        case .refund: "R"
        case .transfer: "T"
        }
    }
}

/// Rond de pointage : vide = à pointer, plein noir coché = pointée.
public struct ClearToggle: View {
    let cleared: Bool
    let label: String
    let action: () -> Void
    public init(cleared: Bool, label: String, action: @escaping () -> Void) {
        self.cleared = cleared; self.label = label; self.action = action
    }
    public var body: some View {
        Button(action: action) {
            ZStack {
                Circle().strokeBorder(MoniColor.textPrimary, lineWidth: 2)
                    .background(Circle().fill(cleared ? MoniColor.textPrimary : .clear))
                if cleared {
                    Image(systemName: "checkmark").font(.system(size: 12, weight: .heavy)).foregroundStyle(MoniColor.surface)
                }
            }
            .frame(width: 26, height: 26)
            .frame(width: MoniMetrics.minTouch, height: MoniMetrics.minTouch)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(cleared ? String(localized: "Dépointer ") + label : String(localized: "Pointer ") + label)
        .accessibilityAddTraits(cleared ? .isSelected : [])
    }
}

// MARK: - En-têtes

public struct SectionHeader<Trailing: View>: View {
    let title: String
    let trailing: Trailing
    @Environment(\.dynamicTypeSize) private var typeSize
    public init(_ title: String, @ViewBuilder trailing: () -> Trailing) { self.title = title; self.trailing = trailing() }
    public var body: some View {
        // Tailles d'accessibilité : le lien passe sous le titre au lieu d'élargir la ligne.
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout())
        layout {
            Text(title).font(MoniFont.sectionTitle).foregroundStyle(MoniColor.textPrimary)
                .accessibilityAddTraits(.isHeader)
                .lineLimit(2)
            if !typeSize.isAccessibilitySize { Spacer() }
            trailing
        }
    }
}

extension SectionHeader where Trailing == EmptyView {
    public init(_ title: String) { self.init(title) { EmptyView() } }
}

/// Rangée qui passe en colonne aux tailles de texte d'accessibilité (AX1 à AX5) : les cartes côte à côte ne
/// débordent plus de l'écran (architecture, section 10).
public struct AdaptiveStack<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let spacing: CGFloat
    let alignment: VerticalAlignment
    let content: Content
    public init(spacing: CGFloat = 10, alignment: VerticalAlignment = .top, @ViewBuilder content: () -> Content) {
        self.spacing = spacing; self.alignment = alignment; self.content = content()
    }
    public var isColumn: Bool { typeSize.isAccessibilitySize }
    public var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: spacing))
            : AnyLayout(HStackLayout(alignment: alignment, spacing: spacing))
        layout { content }
    }
}
#endif
