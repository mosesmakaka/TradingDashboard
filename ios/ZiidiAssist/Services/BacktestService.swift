/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/BacktestService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

@MainActor
public final class BacktestService {

    public static let shared = BacktestService()

    public struct BacktestResult: Identifiable, Sendable {
        public let id: String
        public let strategy: String
        public let startDate: String
        public let endDate: String
        public let initialCapital: Double
        public let finalCapital: Double
        public let totalReturn: Double
        public let totalReturnPct: Double
        public let maxDrawdown: Double
        public let maxDrawdownPct: Double
        public let tradeCount: Int
        public let winRate: Double
        public let trades: [BacktestTrade]

        public struct BacktestTrade: Sendable {
            public let date: String
            public let ticker: String
            public let side: String
            public let shares: Int
            public let price: Double
            public let value: Double
        }

        public init(id: String = UUID().uuidString, strategy: String, startDate: String, endDate: String, initialCapital: Double, finalCapital: Double, totalReturn: Double, totalReturnPct: Double, maxDrawdown: Double, maxDrawdownPct: Double, tradeCount: Int, winRate: Double, trades: [BacktestTrade]) {
            self.id = id
            self.strategy = strategy
            self.startDate = startDate
            self.endDate = endDate
            self.initialCapital = initialCapital
            self.finalCapital = finalCapital
            self.totalReturn = totalReturn
            self.totalReturnPct = totalReturnPct
            self.maxDrawdown = maxDrawdown
            self.maxDrawdownPct = maxDrawdownPct
            self.tradeCount = tradeCount
            self.winRate = winRate
            self.trades = trades
        }
    }

    private init() {}

    public func buyAndHold(
        ticker: String,
        startDate: String,
        endDate: String,
        history: [Dashboard.Point],
        capital: Double
    ) -> BacktestResult? {
        guard let startPoint = history.first(where: { $0.date >= startDate && $0.value != nil }),
              let endPoint = history.last(where: { $0.date <= endDate && $0.value != nil }) else {
            return nil
        }

        let entryPrice = startPoint.value!
        let exitPrice = endPoint.value!
        let shares = Int(capital / entryPrice)
        let cost = Double(shares) * entryPrice
        let finalValue = Double(shares) * exitPrice
        let totalReturn = finalValue - cost
        let totalReturnPct = capital > 0 ? (totalReturn / capital) * 100 : 0

        let runningValues = history
            .filter { $0.date >= startDate && $0.date <= endDate && $0.value != nil }
            .map { $0.value ?? 0 }

        let peak = runningValues.max() ?? finalValue
        let trough = runningValues.min() ?? finalValue
        let maxDrawdown = peak - trough
        let maxDrawdownPct = peak > 0 ? (maxDrawdown / peak) * 100 : 0

        return BacktestResult(
            strategy: "Buy & Hold \(ticker)",
            startDate: startDate,
            endDate: endDate,
            initialCapital: capital,
            finalCapital: capital + totalReturn,
            totalReturn: totalReturn,
            totalReturnPct: totalReturnPct,
            maxDrawdown: maxDrawdown,
            maxDrawdownPct: maxDrawdownPct,
            tradeCount: 1,
            winRate: totalReturn > 0 ? 100 : 0,
            trades: [
                BacktestTrade(date: startDate, ticker: ticker, side: "buy", shares: shares, price: entryPrice, value: cost),
                BacktestTrade(date: endDate, ticker: ticker, side: "sell", shares: shares, price: exitPrice, value: finalValue)
            ]
        )
    }
}

    public func movingAverageCrossover(
        ticker: String,
        startDate: String,
        endDate: String,
        history: [Dashboard.Point],
        fastPeriod: Int = 10,
        slowPeriod: Int = 30,
        capital: Double
    ) -> BacktestResult? {
        let filtered = history
            .filter { $0.date >= startDate && $0.date <= endDate && $0.value != nil }
            .sorted { $0.date < $1.date }

        guard filtered.count > slowPeriod else { return nil }

        var cash = capital
        var shares = 0
        var position = 0
        var trades: [BacktestResult.BacktestTrade] = []
        var peakEquity = capital
        var maxDrawdown: Double = 0

        for i in slowPeriod..<filtered.count {
            let fastMA = sma(Array(filtered[i-fastPeriod..<i]).map { $0.value ?? 0 })
            let slowMA = sma(Array(filtered[i-slowPeriod..<i]).map { $0.value ?? 0 })
            let price = filtered[i].value ?? 0
            let date = filtered[i].date

            if position == 0 && fastMA > slowMA {
                let buyShares = Int(cash / price)
                if buyShares > 0 {
                    let cost = Double(buyShares) * price
                    cash -= cost
                    shares += buyShares
                    position = 1
                    trades.append(BacktestResult.BacktestTrade(date: date, ticker: ticker, side: "buy", shares: buyShares, price: price, value: cost))
                }
            } else if position == 1 && fastMA < slowMA {
                let value = Double(shares) * price
                cash += value
                trades.append(BacktestResult.BacktestTrade(date: date, ticker: ticker, side: "sell", shares: shares, price: price, value: value))
                shares = 0
                position = 0
            }

            let equity = cash + Double(shares) * price
            peakEquity = max(peakEquity, equity)
            maxDrawdown = max(maxDrawdown, peakEquity - equity)
        }

        if position == 1, let last = filtered.last {
            let price = last.value ?? 0
            let value = Double(shares) * price
            cash += value
            trades.append(BacktestResult.BacktestTrade(date: last.date, ticker: ticker, side: "sell", shares: shares, price: price, value: value))
        }

        let finalCapital = cash
        let totalReturn = finalCapital - capital
        let totalReturnPct = capital > 0 ? (totalReturn / capital) * 100 : 0
        let maxDrawdownPct = peakEquity > 0 ? (maxDrawdown / peakEquity) * 100 : 0
        let winningTrades = trades.filter { $0.side == "sell" }.count
        let winRate = trades.count > 0 ? (Double(winningTrades) / Double(trades.count)) * 100 : 0

        return BacktestResult(
            strategy: "MA Crossover (\(fastPeriod)/\(slowPeriod)) \(ticker)",
            startDate: startDate,
            endDate: endDate,
            initialCapital: capital,
            finalCapital: finalCapital,
            totalReturn: totalReturn,
            totalReturnPct: totalReturnPct,
            maxDrawdown: maxDrawdown,
            maxDrawdownPct: maxDrawdownPct,
            tradeCount: trades.count,
            winRate: winRate,
            trades: trades
        )
    }

    private func sma(_ values: [Double]) -> Double {
        guard !values.isEmpty else { return 0 }
        return values.reduce(0, +) / Double(values.count)
    }
}