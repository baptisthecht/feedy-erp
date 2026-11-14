#if os(iOS)
import SwiftUI
import MoniCore

// Composants de la direction « Saison » (maquettes `UIUX/figma/maquettes.html`, validées le 5 nov. 2026).

// MARK: - Sur la couleur du mois

extension EnvironmentValues {
    /// Vrai dans le haut coloré d'un écran : les pastilles prennent l'encre du mois.
    @Entry public var onTint: Bool = false
}

// MARK: - Arc (jauge de 240°)

/// Un arc ouvert en bas : le plein = la part consommée ; au-delà de 100 %, le dépassement se prolonge en rouge ;
/// un petit trait (`marker`) montre où l'on devrait être aujourd'hui.
public struct ArcGauge: View {
    let progress: Double
    let lineWidth: CGFloat
    let color: Color
    let track: Color
    let marker: Double?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown: Double = 0

    public init(_ progress: Double, lineWidth: CGFloat = 7, color: Color = MoniColor.textPrimary, track: Color = MoniColor.neutral, marker: Double? = nil) {
        self.progress = max(0, progress); self.lineWidth = lineWidth; self.color = color; self.track = track; self.marker = marker
    }

    static let start: Double = 150, span: Double = 240

    /// Rouge au-delà du prévu ; orange quand l'arc a passé le trait du jour (« un peu vite », comme les barres de
    /// Budget, validé le 6 nov.) ; sinon la couleur demandée.
    var fillColor: Color {
        if shown > 1 { return MoniColor.alert }
        if let marker, shown > marker + 0.001 { return MoniColor.warning }
        return color
    }

    public var body: some View {
        let over = max(0, shown - 1)
        ZStack {
            ArcShape(from: 0, to: 1).stroke(track, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
            ArcShape(from: 0, to: min(1, shown)).stroke(fillColor, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
            if over > 0 {
                // Le dépassement déborde de l'arc (jusqu'à 100° de plus), en rouge.
                ArcShape(from: 0.985, to: 0.985 + min(100 / Self.span, over)).stroke(MoniColor.alert, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
            }
            if let marker {
                MarkerTick(at: marker, width: lineWidth).stroke(MoniColor.textSecondary, style: StrokeStyle(lineWidth: 2.2, lineCap: .round))
            }
        }
        .padding(lineWidth / 2)
        .onAppear { withAnimation(reduceMotion ? nil : .smooth(duration: 0.9)) { shown = progress } }
        .onChange(of: progress) { _, p in withAnimation(.moni) { shown = p } }
        .accessibilityElement(children: .ignore)
        .accessibilityValue(String(Int((progress * 100).rounded())) + " %")
    }

    struct ArcShape: Shape {
        var from: Double
        var to: Double
        var animatableData: AnimatablePair<Double, Double> { get { .init(from, to) } set { from = newValue.first; to = newValue.second } }
        func path(in rect: CGRect) -> Path {
            var p = Path()
            let r = min(rect.width, rect.height) / 2
            p.addArc(center: CGPoint(x: rect.midX, y: rect.midY), radius: r,
                     startAngle: .degrees(ArcGauge.start + ArcGauge.span * from), endAngle: .degrees(ArcGauge.start + ArcGauge.span * max(from, to)), clockwise: false)
            return p
        }
    }

    struct MarkerTick: Shape {
        let at: Double
        let width: CGFloat
        func path(in rect: CGRect) -> Path {
            let r = min(rect.width, rect.height) / 2
            let a = Angle.degrees(ArcGauge.start + ArcGauge.span * min(1, max(0, at))).radians
            let c = CGPoint(x: rect.midX, y: rect.midY)
            var p = Path()
            p.move(to: CGPoint(x: c.x + (r - width) * cos(a), y: c.y + (r - width) * sin(a)))
            p.addLine(to: CGPoint(x: c.x + (r + width) * cos(a), y: c.y + (r + width) * sin(a)))
            return p
        }
    }
}

// MARK: - Enveloppe (petite carte avec arc)

/// Petite carte d'enveloppe : arc autour de l'emoji, nom, reste. Couleurs de statut seulement (rouge si dépassé).
public struct EnvelopeCard: View {
    let emoji: String
    let name: String
    let remaining: Money
    let progress: Double
    let marker: Double?
    public init(emoji: String, name: String, remaining: Money, progress: Double, marker: Double? = nil) {
        self.emoji = emoji; self.name = name; self.remaining = remaining; self.progress = progress; self.marker = marker
    }
    public var body: some View {
        let over = remaining.cents < 0
        VStack(alignment: .leading, spacing: 0) {
            ZStack {
                ArcGauge(progress, lineWidth: 5.5, color: MoniColor.textPrimary, track: over ? MoniColor.alert.opacity(0.2) : MoniColor.neutral, marker: marker)
                Text(emoji).font(.system(size: 19))
            }
            .frame(width: 48, height: 48)
            Text(name).font(MoniFont.text(14, weight: .semibold)).foregroundStyle(MoniColor.textPrimary)
                .lineLimit(1).padding(.top, 8)
            AmountText(remaining, font: MoniFont.display(19, relativeTo: .headline), color: over ? MoniColor.alert : MoniColor.textPrimary)
            Text(over ? String(localized: "dépassé") : String(localized: "restant"))
                .font(MoniFont.text(12, weight: .medium)).foregroundStyle(over ? MoniColor.alert : MoniColor.textSecondary)
        }
        .padding(13)
        .frame(width: 124, alignment: .leading)
        .background(over ? MoniColor.alertBackground : MoniColor.card, in: RoundedRectangle(cornerRadius: MoniMetrics.cardRadius, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Barre de rythme (reste d'une catégorie)

/// Barre d'une catégorie : rempli = dépensé ; trait noir = où l'on devrait être aujourd'hui (`dayProgress`) ;
/// orange si l'on va plus vite que le mois, rouge et hachuré au-delà du prévu.
public struct PaceBar: View {
    let spent: Money
    let planned: Money
    let dayProgress: Double
    let height: CGFloat
    public init(spent: Money, planned: Money, dayProgress: Double, height: CGFloat = 10) {
        self.spent = spent; self.planned = planned; self.dayProgress = dayProgress; self.height = height
    }
    public enum Pace { case calm, fast, over }
    public var pace: Pace {
        guard planned.cents > 0 else { return spent.cents > 0 ? .over : .calm }
        let r = Double(spent.cents) / Double(planned.cents)
        return r > 1 ? .over : (r > dayProgress + 0.02 ? .fast : .calm)
    }
    public var color: Color { switch pace { case .over: MoniColor.alert; case .fast: MoniColor.warning; case .calm: MoniColor.textPrimary } }

    public var body: some View {
        let ratio = planned.cents > 0 ? Double(spent.cents) / Double(planned.cents) : (spent.cents > 0 ? 2 : 0)
        GeometryReader { g in
            let w = g.size.width
            // Au-delà de 100 %, l'échelle s'élargit : la part prévue occupe 1/ratio de la barre, le reste est hachuré.
            let scale = ratio > 1 ? 1 / ratio : 1
            ZStack(alignment: .leading) {
                Capsule().fill(MoniColor.neutral)
                Capsule().fill(color).frame(width: max(height, w * min(1, ratio) * scale))
                if ratio > 1 {
                    Hatch().fill(MoniColor.alert)
                        .frame(width: w * (1 - scale)).offset(x: w * scale)
                        .clipShape(UnevenRoundedRectangle(cornerRadii: .init(bottomTrailing: height / 2, topTrailing: height / 2)))
                        .offset(x: 0)
                }
                Capsule().fill(MoniColor.textPrimary).frame(width: 2, height: height + 6)
                    .offset(x: w * min(1, dayProgress) * scale - 1)
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }

    struct Hatch: Shape {
        func path(in rect: CGRect) -> Path {
            var p = Path()
            var x = rect.minX - rect.height
            while x < rect.maxX {
                p.move(to: CGPoint(x: x, y: rect.maxY)); p.addLine(to: CGPoint(x: x + rect.height, y: rect.minY))
                p.addLine(to: CGPoint(x: x + rect.height + 4, y: rect.minY)); p.addLine(to: CGPoint(x: x + 4, y: rect.maxY)); p.closeSubpath()
                x += 7
            }
            return p
        }
    }
}

/// Ligne complète d'une catégorie : emoji sur pastel, nom, reste ; barre de rythme ; statut et fraction.
public struct CategoryPaceRow: View {
    let emoji: String?
    let key: String
    let name: String
    let spent: Money
    let planned: Money
    let dayProgress: Double
    /// Mention sous la barre (« dont 48 € en titres »).
    let note: String?
    public init(emoji: String?, key: String, name: String, spent: Money, planned: Money, dayProgress: Double, note: String? = nil) {
        self.emoji = emoji; self.key = key; self.name = name; self.spent = spent; self.planned = planned; self.dayProgress = dayProgress
        self.note = note
    }
    public var body: some View {
        let bar = PaceBar(spent: spent, planned: planned, dayProgress: dayProgress)
        let left = planned - spent
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                TypeBadge(.expense, size: 34, emoji: emoji ?? "•", key: key)
                Text(name).font(MoniFont.bodyStrong).foregroundStyle(MoniColor.textPrimary).lineLimit(1)
                Spacer(minLength: 8)
                AmountText(left, font: MoniFont.display(18, relativeTo: .headline), color: left.cents < 0 ? MoniColor.alert : MoniColor.textPrimary)
            }
            bar
            HStack {
                Text(status(bar.pace, left: left)).foregroundStyle(bar.pace == .calm ? MoniColor.textSecondary : bar.color)
                Spacer()
                Text(spent.shownEuros() + " / " + planned.shownEuros()).foregroundStyle(MoniColor.textSecondary).monospacedDigit()
            }
            .font(MoniFont.text(12, weight: .semibold))
            if let note {
                Label(note, systemImage: "ticket").font(MoniFont.text(12, weight: .semibold)).foregroundStyle(MoniColor.textSecondary)
            }
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }
    func status(_ p: PaceBar.Pace, left: Money) -> String {
        switch p {
        case .over: String(localized: "dépassé de ") + Money(cents: -left.cents).shownEuros()
        case .fast: String(localized: "un peu vite")
        case .calm: String(localized: "dans le rythme")
        }
    }
}

// MARK: - En-tête de jour (listes de transactions)

public struct DayHeader: View {
    let title: String
    let total: Money?
    public init(_ title: String, total: Money? = nil) { self.title = title; self.total = total }
    public var body: some View {
        HStack {
            Text(title)
            Spacer()
            if let total { Text(total.shown(signed: true)).monospacedDigit() }
        }
        .font(MoniFont.text(13, weight: .bold))
        .foregroundStyle(MoniColor.textSecondary)
        .padding(.top, 16).padding(.bottom, 2)
        .accessibilityAddTraits(.isHeader)
    }
}

/// Point orange « à pointer ».
public struct PendingDot: View {
    public init() {}
    public var body: some View { Circle().fill(MoniColor.warning).frame(width: 8, height: 8).accessibilityHidden(true) }
}

// MARK: - Bouton rond du haut (sur la couleur du mois)

public struct TintRoundButton: View {
    let symbol: String
    let label: String
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.monthTone) private var tone
    public init(_ symbol: String, label: String, action: @escaping () -> Void) { self.symbol = symbol; self.label = label; self.action = action }
    public var body: some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 17, weight: .semibold))
                .foregroundStyle(MoniColor.monthInk(tone: tone))
                .frame(width: 40, height: 40)
                .background(Color.white.opacity(scheme == .dark ? 0.12 : 0.55), in: Circle())
                .frame(width: 44, height: 44)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Rond du haut sans action propre (étiquette d'un menu).
public struct TintIcon: View {
    let symbol: String
    @Environment(\.colorScheme) private var scheme
    @Environment(\.monthTone) private var tone
    public init(_ symbol: String) { self.symbol = symbol }
    public var body: some View {
        Image(systemName: symbol).font(.system(size: 17, weight: .semibold))
            .foregroundStyle(MoniColor.monthInk(tone: tone))
            .frame(width: 40, height: 40)
            .background(Color.white.opacity(scheme == .dark ? 0.12 : 0.55), in: Circle())
            .frame(width: 44, height: 44)
    }
}

/// Pastille sur la couleur du mois (filtres, date, compte).
public struct TintChip: View {
    let title: String
    let selected: Bool
    /// Menu déroulant : chevron Lucide après le texte.
    let menu: Bool
    @Environment(\.colorScheme) private var scheme
    @Environment(\.monthTone) private var tone
    public init(_ title: String, selected: Bool = false, menu: Bool = false) { self.title = title; self.selected = selected; self.menu = menu }
    public var body: some View {
        HStack(spacing: 4) {
            Text(title).lineLimit(1).fixedSize()
            if menu { LucideIcon(.chevronDown, size: 14) }
        }
            .font(MoniFont.text(14, weight: .semibold))
            .foregroundStyle(selected ? MoniColor.month(tone: tone) : MoniColor.monthInk(tone: tone))
            .padding(.horizontal, 14).frame(minHeight: 36)
            .background(selected ? MoniColor.monthInk(tone: tone) : Color.white.opacity(scheme == .dark ? 0.12 : 0.55), in: Capsule())
    }
}

#endif
