#if os(iOS)
import SwiftUI

public enum MoniTab: String, CaseIterable, Identifiable, Sendable {
    case home, transactions, budget, savings
    public var id: String { rawValue }
    public var title: String {
        switch self {
        case .home: String(localized: "Accueil")
        case .transactions: String(localized: "Transactions")
        case .budget: String(localized: "Budget")
        case .savings: String(localized: "Épargnes")
        }
    }
    public var symbol: String {
        switch self {
        case .home: "house"
        case .transactions: "list.bullet"
        case .budget: "chart.bar"
        case .savings: "target"
        }
    }
    public var symbolFilled: String {
        switch self {
        case .home: "house.fill"
        case .transactions: "list.bullet"
        case .budget: "chart.bar.fill"
        case .savings: "target"
        }
    }
}

/// Barre d'onglets « Saison » : capsule de verre (Liquid Glass sous iOS 26, matériau en dessous) avec les quatre
/// onglets, et le bouton « + » à part, rond et plein.
public struct FloatingTabBar: View {
    @Binding var selection: MoniTab
    let onAdd: () -> Void
    @Environment(\.colorScheme) private var scheme
    public init(selection: Binding<MoniTab>, onAdd: @escaping () -> Void) {
        self._selection = selection; self.onAdd = onAdd
    }
    public var body: some View {
        HStack(spacing: 10) {
            HStack(spacing: 0) {
                ForEach(MoniTab.allCases) { item($0) }
            }
            .padding(4)
            .modifier(GlassCapsule())
            Button(action: onAdd) {
                Image(systemName: "plus").font(.system(size: 26, weight: .semibold))
                    .foregroundStyle(MoniColor.onAction)
                    .frame(width: 62, height: 62)
                    .background(MoniColor.action, in: Circle())
                    .shadow(color: .black.opacity(0.18), radius: 12, y: 6)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Nouvelle transaction")
        }
        .padding(.horizontal, 16)
    }

    private func item(_ tab: MoniTab) -> some View {
        let on = selection == tab
        return Button {
            if !on { Haptics.selection() }
            withAnimation(.snappy(duration: 0.25)) { selection = tab }
        } label: {
            VStack(spacing: 2) {
                Image(systemName: on ? tab.symbolFilled : tab.symbol).font(.system(size: 20, weight: on ? .semibold : .regular))
                    .frame(height: 24)
                Text(tab.title).font(.system(size: 10, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .foregroundStyle(on ? MoniColor.textPrimary : MoniColor.textSecondary)
            .frame(maxWidth: .infinity).padding(.vertical, 6)
            .background(on ? MoniColor.neutral.opacity(scheme == .dark ? 0.9 : 0.75) : .clear, in: Capsule())
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tab.title)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Fond de verre de la barre : Liquid Glass (iOS 26+), sinon matériau fin et bord léger.
struct GlassCapsule: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26, *) {
            content.glassEffect(.regular, in: Capsule())
        } else {
            content
                .background(.ultraThinMaterial, in: Capsule())
                .overlay(Capsule().strokeBorder(Color.primary.opacity(0.06)))
                .shadow(color: .black.opacity(0.10), radius: 12, y: 6)
        }
    }
}
#endif
