/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/CorrelationService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Correlation matrix and diversification analysis for portfolio holdings.
@MainActor
public final class CorrelationService {

    public static let shared = CorrelationService()

    public struct CorrelationPair: Identifiable, Sendable {
        public let id: String
        public let tickerA: String
        public let tickerB: String
        public let correlation: Double

        public init(id: String = UUID().uuidString, tickerA: String, tickerB: String, correlation: Double) {
            self.id = id
            self.tickerA = tickerA
            self.tickerB = tickerB
            self.correlation = correlation
        }
    }

    public struct DiversificationScore: Sendable {
        public let score: Double           // 0-100, higher is better
        public let maxCorrelation: Double
        public let effectivePositions: Double
        public let concentrationRisk: String
    }

    private init() {}

    // MARK: - Public API

    /// Compute pairwise correlation matrix from price histories.
    public func correlationMatrix(histories: [String: [Double?]]) -> [CorrelationPair] {
        let tickers = histories.keys.sorted()
        var pairs: [CorrelationPair] = []

        for i in 0..<tickers.count {
            for j in (i + 1)..<tickers.count {
                let a = tickers[i]
                let b = tickers[j]
                guard let seriesA = histories[a], let seriesB = histories[b] else { continue }
                let corr = pearsonCorrelation(x: seriesA, y: seriesB)
                pairs.append(CorrelationPair(tickerA: a, tickerB: b, correlation: corr))
            }
        }
        return pairs.sorted { abs($0.correlation) > abs($1.correlation) }
    }

    /// Diversification score based on correlations and holdings concentration.
    public func diversificationScore(
        holdings: [Dashboard.Holding],
        correlations: [CorrelationPair],
        totalValue: Double
    ) -> DiversificationScore {
        let maxCorr = correlations.map { abs($0.correlation) }.max() ?? 0
        let topWeight = holdings.map { $0.val / totalValue }.max() ?? 0
        let hhi = holdings.reduce(0) { $0 + pow($1.val / totalValue, 2) }
        let effectivePositions = 1 / hhi

        let score = max(0, min(100, 100 - (maxCorr * 50) - (topWeight * 100) * 0.5))
        let concentration: String
        if topWeight > 0.4 { concentration = "High" }
        else if topWeight > 0.25 { concentration = "Moderate" }
        else { concentration = "Low" }

        return DiversificationScore(
            score: score,
            maxCorrelation: maxCorr,
            effectivePositions: effectivePositions,
            concentrationRisk: concentration
        )
    }

    // MARK: - Private

    private func pearsonCorrelation(x: [Double?], y: [Double?]) -> Double {
        let paired = zip(x, y).compactMap { ($0, $1) }
        guard paired.count >= 2 else { return 0 }

        let count = Double(paired.count)
        let sumX = paired.reduce(0) { $0 + $1.0 }
        let sumY = paired.reduce(0) { $0 + $1.1 }
        let sumXY = paired.reduce(0) { $0 + ($1.0 * $1.1) }
        let sumX2 = paired.reduce(0) { $0 + ($1.0 * $1.0) }
        let sumY2 = paired.reduce(0) { $0 + ($1.1 * $1.1) }

        let numerator = sumXY - (sumX * sumY / count)
        let denominator = sqrt((sumX2 - pow(sumX, 2) / count) * (sumY2 - pow(sumY, 2) / count))

        guard denominator != 0 else { return 0 }
        return numerator / denominator
    }
}