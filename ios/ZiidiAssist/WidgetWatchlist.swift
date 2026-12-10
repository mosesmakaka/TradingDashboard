/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/WidgetWatchlist.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation
import SwiftUI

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

struct TrendLine: Shape {
    let values: [Double?]

    func path(in rect: CGRect) -> Path {
        let observed = values.compactMap { $0 }
        guard values.count > 1, let low = observed.min(), let high = observed.max() else { return Path() }
        var path = Path()
        var previous: CGPoint?
        for (index, value) in values.enumerated() {
            guard let value else { previous = nil; continue }
            let level = high == low ? 0.5 : (value - low) / (high - low)
            let point = CGPoint(x: rect.width * Double(index) / Double(values.count - 1),
                                y: 2 + (rect.height - 4) * (1 - level))
            if let previous {
                path.move(to: previous)
                path.addLine(to: point)
            }
            previous = point
        }
        return path
    }
}
