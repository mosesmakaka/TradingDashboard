import Foundation

struct WidgetWatchlist: Codable, Equatable {
    static let kind = "ZiidiQuote"
    static let group = "group.com.ziidiassist.portfolio"
    static let preference = "widget.watchlist.enabled"
    static let watchlistKey = "watchlist.symbols"
    static let watchlistURL = URL(string: "com.ziidiassist.portfolio://market/watchlist")!

    struct Quote: Codable, Equatable, Identifiable {
        let ticker: String
        let price: Double?
        let date: String?
        let change: Double?
        let history: [Double?]
        var id: String { ticker }

        static func rankedBefore(_ first: Self, _ second: Self) -> Bool {
            let lhs = first.change.map(abs) ?? -1
            let rhs = second.change.map(abs) ?? -1
            if lhs != rhs { return lhs > rhs }
            if (first.price != nil) != (second.price != nil) { return first.price != nil }
            return first.ticker < second.ticker
        }

        var priceLabel: String {
            price.map { "KSh " + $0.formatted(.number.precision(.fractionLength(2))) } ?? "No quote"
        }
    }

    let quotes: [Quote]
    let total: Int
    let isSample: Bool
    var sharingEnabled: Bool? = nil

    static func fileURL() -> URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("widget-watchlist.json")
    }
}
