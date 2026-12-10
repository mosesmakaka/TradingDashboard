/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/RebalancingService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Portfolio rebalancing engine. Compares current holdings against target
/// weights and generates trade suggestions to bring the portfolio back in line.
@MainActor
public final class RebalancingService {

    public static let shared = RebalancingService()

    public struct RebalanceSuggestion: Identifiable, Sendable {
        public let id: String
        public let ticker: String
        public let currentWeight: Double
        public let targetWeight: Double
        public let deviation: Double
        public let action: Action
        public let suggestedTradeValue: Double

        public enum Action: String, Sendable {
            case buy = "Buy"
            case sell = "Sell"
            case hold = "Hold"
        }

        public init(id: String = UUID().uuidString, ticker: String, currentWeight: Double, targetWeight: Double, deviation: Double, action: Action, suggestedTradeValue: Double) {
            self.id = id
            self.ticker = ticker
            self.currentWeight = currentWeight
            self.targetWeight = targetWeight
            self.deviation = deviation
            self.action = action
            self.suggestedTradeValue = suggestedTradeValue
        }
    }

    public struct RebalancePlan: Sendable {
        public let totalPortfolioValue: Double
        public let suggestions: [RebalanceSuggestion]
        public let totalBuyValue: Double
        public let totalSellValue: Double
        public let netCashRequired: Double
    }

    private init() {}

    // MARK: - Public API

    /// Generate a rebalancing plan from current holdings and target weights.
    public func generatePlan(
        holdings: [Dashboard.Holding],
        accountValue: Double,
        targetWeights: [String: Double],
        cash: Double,
        tolerancePct: Double = 5.0
    ) -> RebalancePlan {
        let totalValue = accountValue
        var suggestions: [RebalanceSuggestion] = []
        var totalBuy: Double = 0
        var totalSell: Double = 0

        let allTickers = Set(holdings.map { $0.ticker }).union(Set(targetWeights.keys))

        for ticker in allTickers.sorted() {
            let holding = holdings.first { $0.ticker == ticker }
            let currentValue = holding?.val ?? 0
            let currentWeight = totalValue > 0 ? (currentValue / totalValue) * 100 : 0
            let targetWeight = targetWeights[ticker] ?? 0
            let deviation = currentWeight - targetWeight

            let action: RebalanceSuggestion.Action
            let suggestedTradeValue: Double

            if abs(deviation) <= tolerancePct {
                action = .hold
                suggestedTradeValue = 0
            } else if deviation > tolerancePct {
                action = .sell
                // Sell enough to reach target weight
                let targetValue = totalValue * (targetWeight / 100)
                suggestedTradeValue = max(currentValue - targetValue, 0)
                totalSell += suggestedTradeValue
            } else {
                action = .buy
                let targetValue = totalValue * (targetWeight / 100)
                suggestedTradeValue = max(targetValue - currentValue, 0)
                totalBuy += suggestedTradeValue
            }

            suggestions.append(RebalanceSuggestion(
                ticker: ticker,
                currentWeight: currentWeight,
                targetWeight: targetWeight,
                deviation: deviation,
                action: action,
                suggestedTradeValue: suggestedTradeValue
            ))
        }

        let netCashRequired = totalBuy - totalSell - cash

        return RebalancePlan(
            totalPortfolioValue: totalValue,
            suggestions: suggestions.filter { $0.action != .hold || abs($0.deviation) > tolerancePct },
            totalBuyValue: totalBuy,
            totalSellValue: totalSell,
            netCashRequired: netCashRequired
        )
    }

    public func formatWeight(_ value: Double) -> String {
        value.formatted(.percent.precision(.fractionLength(1)))
    }
}