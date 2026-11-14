#if os(iOS)
import SwiftUI

/// Icônes Lucide (https://lucide.dev, licence ISC) pour les chevrons, flèches et croix de l'interface : jamais de
/// caractère (▾, →, ✕) à la place d'une icône (Baptist, 6 nov.). Les SVG sont dans `Assets.xcassets/Lucide` de l'app,
/// en vectoriel et en modèle (ils prennent la couleur du texte).
public enum Lucide: String, Sendable {
    case chevronDown = "chevron-down", chevronUp = "chevron-up", chevronRight = "chevron-right", chevronLeft = "chevron-left"
    case chevronsUpDown = "chevrons-up-down", x, arrowRight = "arrow-right", arrowLeft = "arrow-left", check, `repeat`

    public var image: Image { Image("Lucide/" + rawValue) }
}

/// Une icône Lucide à la taille du texte voisin.
public struct LucideIcon: View {
    let icon: Lucide
    let size: CGFloat
    @ScaledMetric private var scale: CGFloat = 1
    public init(_ icon: Lucide, size: CGFloat = 16) { self.icon = icon; self.size = size }
    public var body: some View {
        icon.image.renderingMode(.template).resizable().scaledToFit()
            .frame(width: size * scale, height: size * scale)
            .accessibilityHidden(true)
    }
}

/// Sélecteur Saison : le titre, la valeur choisie et le chevron Lucide ; la liste des choix est celle d'un `Picker`.
/// Remplace les `Picker` en menu (leur double chevron système).
public struct MoniPicker<Value: Hashable, Content: View>: View {
    let title: String
    @Binding var selection: Value
    let value: String
    let showsTitle: Bool
    let content: Content
    public init(_ title: String, selection: Binding<Value>, value: String, showsTitle: Bool = true, @ViewBuilder content: () -> Content) {
        self.title = title; _selection = selection; self.value = value; self.showsTitle = showsTitle; self.content = content()
    }
    public var body: some View {
        Menu {
            Picker(title, selection: $selection) { content }.pickerStyle(.inline).labelsHidden()
        } label: {
            HStack(spacing: 6) {
                if showsTitle {
                    Text(title).foregroundStyle(MoniColor.textPrimary)
                    Spacer(minLength: 8)
                }
                Text(value).foregroundStyle(MoniColor.textSecondary).lineLimit(1)
                LucideIcon(.chevronsUpDown, size: 15).foregroundStyle(MoniColor.textSecondary)
            }
            .contentShape(Rectangle())
        }
        .accessibilityLabel(title)
        .accessibilityValue(value)
    }
}
#endif
