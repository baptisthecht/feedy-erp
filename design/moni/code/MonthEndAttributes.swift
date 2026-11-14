#if canImport(ActivityKit) && os(iOS)
import ActivityKit
import MoniCore

/// Live Activity « fin de mois » (F9), partagée par l'app (qui la lance et la met à jour) et l'extension (qui la dessine).
public struct MonthEndAttributes: ActivityAttributes {
    public typealias ContentState = MonthEndActivity.Content
    public let monthName: String
    public let monthEnd: CivilDate
    public init(monthName: String, monthEnd: CivilDate) { self.monthName = monthName; self.monthEnd = monthEnd }
}
#endif
