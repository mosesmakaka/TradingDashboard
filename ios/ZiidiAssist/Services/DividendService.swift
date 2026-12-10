/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/DividendService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Tracks dividends: upcoming calendar, yield estimates, reinvestment planner,
/// and dividend income summary.
@MainActor
public final class DividendService {

    public static let shared = DividendService()

    public struct DividendRecord: Identifiable, Codable, Sendable, Equatable {
        public let id: String
        public let ticker: String
        public let declaredDate: String
        public let exDate: String
        public let payDate: String
        public let amountPerShare: Double
        public let shares: Int
        public let grossAmount: Double
        public let withholdingTaxPct: Double
        public let netAmount: Double
        public var isReinvested: Bool
        public var isReceived: Bool

        public init(id: String = UUID().uuidString, ticker: String, declaredDate: String, exDate: String, payDate: String, amountPerShare: Double, shares: Int, withholdingTaxPct: Double = 0.05, isReinvested: Bool = false, isReceived: Bool = false) {
            self.id = id
            self.ticker = ticker.uppercased()
            self.declaredDate = declaredDate
            self.exDate = exDate
            self.payDate = payDate
            self.amountPerShare = amountPerShare
            self.shares = shares
            self.grossAmount = amountPerShare * Double(shares)
            self.withholdingTaxPct = withholdingTaxPct
            self.netAmount = grossAmount * (1 - withholdingTaxPct)
            self.isReinvested = isReinvested
            self.isReceived = isReceived
        }
    }

    public struct DividendSummary: Sendable {
        public let totalGross: Double
        public let totalNet: Double
        public let totalWithheld: Double
        public let annualYieldPct: Double
        public let upcomingCount: Int
        public let receivedCount: Int
        public let reinvestedCount: Int
    }

    private let recordsURL: URL
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    @Published public private(set) var records: [DividendRecord] = []

    private init() {
        self.recordsURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("ziidi-dividends.json")
        self.encoder.dateEncodingStrategy = .iso8601
        self.decoder.dateDecodingStrategy = .iso8601
        loadRecords()
    }

    // MARK: - Public API

    public func addRecord(_ record: DividendRecord) {
        records.append(record)
        saveRecords()
    }

    public func removeRecord(_ id: String) {
        records.removeAll { $0.id == id }
        saveRecords()
    }

    public func markReceived(_ id: String) {
        if let index = records.firstIndex(where: { $0.id == id }) {
            records[index].isReceived = true
            saveRecords()
        }
    }

    public func markReinvested(_ id: String) {
        if let index = records.firstIndex(where: { $0.id == id }) {
            records[index].isReinvested = true
            saveRecords()
        }
    }

    public func upcomingDividends() -> [DividendRecord] {
        let now = Date()
        return records.filter { !$0.isReceived && $0.payDate >= now.formatted(Date.ISO8601FormatStyle(dateSeparator: .dash).year().month().day()) }
            .sorted { $0.payDate < $1.payDate }
    }

    public func summary(portfolioValue: Double) -> DividendSummary {
        let totalGross = records.reduce(0) { $0 + $1.grossAmount }
        let totalNet = records.reduce(0) { $0 + $1.netAmount }
        let totalWithheld = records.reduce(0) { $0 + ($1.grossAmount * $1.withholdingTaxPct) }
        let annualYield = portfolioValue > 0 ? (totalNet / portfolioValue) * 100 : 0
        let upcoming = upcomingDividends().count
        let received = records.filter { $0.isReceived }.count
        let reinvested = records.filter { $0.isReinvested }.count
        return DividendSummary(
            totalGross: totalGross,
            totalNet: totalNet,
            totalWithheld: totalWithheld,
            annualYieldPct: annualYield,
            upcomingCount: upcoming,
            receivedCount: received,
            reinvestedCount: reinvested
        )
    }

    public func reinvestmentPlan(availableCash: Double, targetTickers: [String]) -> [(ticker: String, affordableShares: Int, estimatedCost: Double)] {
        // Simple DCA-style dividend reinvestment: allocate available cash evenly
        let perTicker = availableCash / Double(max(targetTickers.count, 1))
        return targetTickers.map { ticker in
            (ticker: ticker, affordableShares: 0, estimatedCost: min(perTicker, availableCash))
        }
    }

    // MARK: - Private

    private func saveRecords() {
        guard let data = try? encoder.encode(records) else { return }
        try? data.write(to: recordsURL, options: .atomic)
    }

    private func loadRecords() {
        guard let data = try? Data(contentsOf: recordsURL),
              let saved = try? decoder.decode([DividendRecord].self, from: data) else { return }
        records = saved
    }
}