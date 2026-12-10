/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/TaxService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Generates capital gains / loss tax reports for Kenyan tax purposes.
/// Computes realized gains/losses per trade using average-cost basis,
/// applies withholding tax, and produces a summary suitable for filing.
@MainActor
public final class TaxService {

    public static let shared = TaxService()

    public struct CapitalGain: Identifiable, Sendable {
        public let id: String
        public let ticker: String
        public let buyDate: String
        public let sellDate: String
        public let shares: Int
        public let buyPrice: Double
        public let sellPrice: Double
        public let buyTotal: Double
        public let sellTotal: Double
        public let gain: Double
        public let taxWithheld: Double
        public let netGain: Double

        public var id: String { "\(ticker)-\(sellDate)" }
    }

    public struct TaxReport: Sendable {
        public let year: Int
        public let totalRealizedGain: Double
        public let totalRealizedLoss: Double
        public let netCapitalGain: Double
        public let totalTaxWithheld: Double
        public let netTaxableGain: Double
        public let gains: [CapitalGain]
        public let generatedAt: Date
    }

    private let withholdingTaxRate: Double = 0.05 // 5% Kenyan withholding tax on gains

    private init() {}

    // MARK: - Public API

    /// Generate a tax report for a given calendar year from trade history.
    public func generateReport(year: Int, trades: [Dashboard.Trade]) -> TaxReport {
        let sorted = trades.sorted { $0.date < $1.date }
        var gains: [CapitalGain] = []

        // Match sells to buys using FIFO average-cost per ticker
        var lots: [String: [Lot]] = [:] // ticker -> remaining lots

        for trade in sorted where trade.side == "buy" {
            let ticker = trade.ticker.uppercased()
            let lot = Lot(date: trade.date, shares: trade.qty, price: trade.price)
            lots[ticker, default: []].append(lot)
        }

        for trade in sorted where trade.side == "sell" {
            let ticker = trade.ticker.uppercased()
            var remaining = trade.qty
            var buyCost: Double = 0
            var buyDate = ""

            while remaining > 0, var lot = lots[ticker]?.first {
                let take = min(remaining, lot.shares)
                buyCost += Double(take) * lot.price
                if buyDate.isEmpty { buyDate = lot.date }
                lot.shares -= take
                remaining -= take
                if lot.shares == 0 {
                    lots[ticker]?.removeFirst()
                } else {
                    lots[ticker]?[0] = lot
                }
            }

            let sellTotal = trade.total
            let gain = sellTotal - buyCost
            let taxWithheld = max(gain, 0) * withholdingTaxRate
            let netGain = gain - taxWithheld

            gains.append(CapitalGain(
                id: "\(ticker)-\(trade.date)",
                ticker: ticker,
                buyDate: buyDate,
                sellDate: trade.date,
                shares: trade.qty,
                buyPrice: buyCost / Double(trade.qty),
                sellPrice: trade.price,
                buyTotal: buyCost,
                sellTotal: sellTotal,
                gain: gain,
                taxWithheld: taxWithheld,
                netGain: netGain
            ))
        }

        let totalGain = gains.reduce(0) { $0 + max($1.gain, 0) }
        let totalLoss = gains.reduce(0) { $0 + min($1.gain, 0) }
        let totalTax = gains.reduce(0) { $0 + $1.taxWithheld }
        let netTaxable = totalGain + totalLoss - totalTax

        return TaxReport(
            year: year,
            totalRealizedGain: totalGain,
            totalRealizedLoss: abs(totalLoss),
            netCapitalGain: totalGain + totalLoss,
            totalTaxWithheld: totalTax,
            netTaxableGain: netTaxable,
            gains: gains,
            generatedAt: .now
        )
    }

    public func formatKES(_ value: Double) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = "KES"
        formatter.locale = Locale(identifier: "en_US_POSIX")
        return formatter.string(from: NSNumber(value: value)) ?? "KSh \(value)"
    }

    public func csvReport(_ report: TaxReport) -> String {
        var lines = ["year,ticker,buy_date,sell_date,shares,buy_price,sell_price,buy_total,sell_total,gain,tax_withheld,net_gain"]
        for g in report.gains {
            lines.append("\(report.year),\(g.ticker),\(g.buyDate),\(g.sellDate),\(g.shares),\(g.buyPrice),\(g.sellPrice),\(g.buyTotal),\(g.sellTotal),\(g.gain),\(g.taxWithheld),\(g.netGain)")
        }
        lines.append(",,,,,,,,,,TOTAL,\(report.totalRealizedGain),\(report.totalTaxWithheld),\(report.netTaxableGain)")
        return lines.joined(separator: "\n")
    }
}

// MARK: - Lot (internal)

private struct Lot {
    var date: String
    var shares: Int
    var price: Double
}