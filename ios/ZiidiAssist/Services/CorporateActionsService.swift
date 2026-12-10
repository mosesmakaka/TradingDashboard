/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/CorporateActionsService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Tracks corporate actions: stock splits, bonus issues, rights issues,
/// and dividend adjustments. Provides adjusted price history for accurate charting.
@MainActor
public final class CorporateActionsService {

    public static let shared = CorporateActionsService()

    public struct CorporateAction: Identifiable, Codable, Sendable, Equatable {
        public enum Kind: String, Codable, CaseIterable, Sendable {
            case split = "Stock Split"
            case bonus = "Bonus Issue"
            case rights = "Rights Issue"
            case dividend = "Cash Dividend"
        }

        public let id: String
        public let ticker: String
        public let kind: Kind
        public let exDate: String
        public let ratio: Double        // e.g., 2 for 1 split -> 2.0
        public let description: String

        public init(id: String = UUID().uuidString, ticker: String, kind: Kind, exDate: String, ratio: Double, description: String) {
            self.id = id
            self.ticker = ticker.uppercased()
            self.kind = kind
            self.exDate = exDate
            self.ratio = ratio
            self.description = description
        }
    }

    private let actionsURL: URL
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    @Published public private(set) var actions: [CorporateAction] = []

    private init() {
        self.actionsURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("ziidi-corporate-actions.json")
        self.encoder.dateEncodingStrategy = .iso8601
        self.decoder.dateDecodingStrategy = .iso8601
        loadActions()
    }

    // MARK: - Public API

    public func addAction(_ action: CorporateAction) {
        actions.append(action)
        saveActions()
    }

    public func removeAction(_ id: String) {
        actions.removeAll { $0.id == id }
        saveActions()
    }

    public func actionsForTicker(_ ticker: String) -> [CorporateAction] {
        actions.filter { $0.ticker == ticker.uppercased() }
    }

    public func upcomingActions() -> [CorporateAction] {
        let today = Date().formatted(Date.ISO8601FormatStyle(dateSeparator: .dash).year().month().day())
        return actions.filter { $0.exDate >= today }.sorted { $0.exDate < $1.exDate }
    }

    public func splitAdjustedPrice(_ price: Double, forTicker ticker: String, asOf date: String) -> Double {
        let tickerActions = actionsForTicker(ticker).filter { $0.kind == .split || $0.kind == .bonus }
        var adjusted = price
        for action in tickerActions where action.exDate <= date {
            adjusted /= action.ratio
        }
        return adjusted
    }

    // MARK: - Private

    private func saveActions() {
        guard let data = try? encoder.encode(actions) else { return }
        try? data.write(to: actionsURL, options: .atomic)
    }

    private func loadActions() {
        guard let data = try? Data(contentsOf: actionsURL),
              let saved = try? decoder.decode([CorporateAction].self, from: data) else { return }
        actions = saved
    }
}