/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/PositionSizeService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Risk-based position sizing calculator.
/// Supports fixed-percentage-of-equity, Kelly criterion, and volatility-adjusted sizing.
@MainActor
public final class PositionSizeService {

    public static let shared = PositionSizeService()

    public struct PositionSize: Sendable {
        public let ticker: String
        public let method: Method
        public let recommendedShares: Int
        public let recommendedValue: Double
        public let riskAmount: Double
        public let riskPctOfEquity: Double
        public let stopLossPrice: Double?
        public let breakEvenPrice: Double
        public let maxSharesByCash: Int

        public enum Method: String, CaseIterable, Sendable {
            case fixedPct = "Fixed % of equity"
            case kelly = "Kelly criterion"
            case volatility = "Volatility-adjusted"
        }
    }

    private init() {}

    // MARK: - Public API

    /// Calculate position size using the selected method.
    public func calculate(
        ticker: String,
        method: PositionSize.Method,
        accountEquity: Double,
        availableCash: Double,
        entryPrice: Double,
        stopLossPrice: Double? = nil,
        riskPct: Double = 2.0,           // % of equity to risk
        winRate: Double = 0.5,            // for Kelly
        avgWin: Double = 0.1,             // average win % for Kelly
        avgLoss: Double = 0.05,           // average loss % for Kelly
        feePerTrade: Double = 0           // broker fee in KES
    ) -> PositionSize {
        let riskAmount = accountEquity * (riskPct / 100)
        let maxSharesByCash = Int((availableCash - feePerTrade) / entryPrice)

        var recommendedShares: Int = 0
        var riskPctOfEquity = 0.0

        switch method {
        case .fixedPct:
            let targetValue = accountEquity * (riskPct / 100)
            recommendedShares = Int(targetValue / entryPrice)
            recommendedShares = min(recommendedShares, maxSharesByCash)
            riskPctOfEquity = riskPct

        case .kelly:
            let kellyFraction = kellyCriterion(winRate: winRate, avgWin: avgWin, avgLoss: avgLoss)
            let kellyPct = min(kellyFraction * 100, 25) // cap at 25% for safety
            let targetValue = accountEquity * (kellyPct / 100)
            recommendedShares = Int(targetValue / entryPrice)
            recommendedShares = min(recommendedShares, maxSharesByCash)
            riskPctOfEquity = kellyPct

        case .volatility:
            guard let stopLoss = stopLossPrice else {
                // Fallback to fixed % if no stop loss
                let targetValue = accountEquity * (riskPct / 100)
                recommendedShares = Int(targetValue / entryPrice)
                recommendedShares = min(recommendedShares, maxSharesByCash)
                riskPctOfEquity = riskPct
                break
            }
            let riskPerShare = abs(entryPrice - stopLoss)
            guard riskPerShare > 0 else {
                recommendedShares = 0
                riskPctOfEquity = 0
                break
            }
            recommendedShares = Int(riskAmount / riskPerShare)
            recommendedShares = min(recommendedShares, maxSharesByCash)
            let actualRisk = Double(recommendedShares) * riskPerShare
            riskPctOfEquity = accountEquity > 0 ? (actualRisk / accountEquity) * 100 : 0
        }

        recommendedShares = max(recommendedShares, 0)
        let recommendedValue = Double(recommendedShares) * entryPrice + feePerTrade
        let breakEven = entryPrice + (feePerTrade / Double(max(recommendedShares, 1)))

        return PositionSize(
            ticker: ticker,
            method: method,
            recommendedShares: recommendedShares,
            recommendedValue: recommendedValue,
            riskAmount: riskAmount,
            riskPctOfEquity: riskPctOfEquity,
            stopLossPrice: stopLossPrice,
            breakEvenPrice: breakEven,
            maxSharesByCash: maxSharesByCash
        )
    }

    public func formatShares(_ shares: Int) -> String {
        shares.formatted()
    }

    // MARK: - Private

    private func kellyCriterion(winRate: Double, avgWin: Double, avgLoss: Double) -> Double {
        guard avgLoss > 0 else { return 0 }
        let b = avgWin / avgLoss
        let p = winRate
        let q = 1 - p
        let f = (b * p - q) / b
        return max(f, 0)
    }
}