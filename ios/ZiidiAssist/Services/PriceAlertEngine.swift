/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/PriceAlertEngine.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation
import UserNotifications

@MainActor
public final class PriceAlertEngine: ObservableObject {

    public static let shared = PriceAlertEngine()

    public struct Alert: Codable, Identifiable, Sendable, Equatable {
        public enum Kind: String, Codable, CaseIterable, Sendable {
            case above = "above"
            case below = "below"
            case drawdown = "drawdown"
            case concentration = "concentration"
        }

        public let id: String
        public let ticker: String
        public let kind: Kind
        public let threshold: Double
        public var isEnabled: Bool
        public let createdAt: Date
        public var lastTriggered: Date?

        public init(id: String = UUID().uuidString, ticker: String, kind: Kind, threshold: Double, isEnabled: Bool = true, createdAt: Date = .now, lastTriggered: Date? = nil) {
            self.id = id
            self.ticker = ticker.uppercased()
            self.kind = kind
            self.threshold = threshold
            self.isEnabled = isEnabled
            self.createdAt = createdAt
            self.lastTriggered = lastTriggered
        }
    }

    public struct Evaluation: Codable, Sendable {
        public let alertId: String
        public let ticker: String
        public let kind: String
        public let threshold: Double
        public let currentValue: Double
        public let triggered: Bool
        public let evaluatedAt: Date
    }

    @Published public private(set) var alerts: [Alert] = []
    @Published public private(set) var evaluations: [Evaluation] = []
    @Published public private(set) var isEvaluating = false

    private let cacheURL: URL
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()
    private var evaluationTimer: Timer?

    private init() {
        self.cacheURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("ziidi-price-alerts.json")
        self.encoder.dateEncodingStrategy = .iso8601
        self.decoder.dateDecodingStrategy = .iso8601
        loadAlerts()
        startPeriodicEvaluation()
    }

    public func addAlert(_ alert: Alert) {
        alerts.append(alert)
        saveAlerts()
    }

    public func removeAlert(_ id: String) {
        alerts.removeAll { $0.id == id }
        saveAlerts()
    }

    public func toggleAlert(_ id: String, enabled: Bool) {
        if let index = alerts.firstIndex(where: { $0.id == id }) {
            alerts[index].isEnabled = enabled
            saveAlerts()
        }
    }

    public func updateThreshold(_ id: String, threshold: Double) {
        if let index = alerts.firstIndex(where: { $0.id == id }) {
            alerts[index].threshold = threshold
            saveAlerts()
        }
    }

    public func evaluate(quotes: [String: QuoteService.CachedQuote]) -> [Evaluation] {
        isEvaluating = true
        defer { isEvaluating = false }

        var results: [Evaluation] = []
        let now = Date()

        for alert in alerts where alert.isEnabled {
            guard let quote = quotes[alert.ticker] else { continue }

            let triggered: Bool
            let currentValue: Double

            switch alert.kind {
            case .above:
                currentValue = quote.price
                triggered = quote.price >= alert.threshold
            case .below:
                currentValue = quote.price
                triggered = quote.price <= alert.threshold
            case .drawdown:
                guard let changePct = quote.changePct else { continue }
                currentValue = changePct
                triggered = changePct <= -alert.threshold
            case .concentration:
                currentValue = 0
                triggered = false
            }

            let evaluation = Evaluation(
                alertId: alert.id,
                ticker: alert.ticker,
                kind: alert.kind.rawValue,
                threshold: alert.threshold,
                currentValue: currentValue,
                triggered: triggered,
                evaluatedAt: now
            )
            results.append(evaluation)

            if triggered {
                if let last = alert.lastTriggered,
                   now.timeIntervalSince(last) < 3600 {
                    continue
                }
                if let index = alerts.firstIndex(where: { $0.id == alert.id }) {
                    alerts[index].lastTriggered = now
                }
                sendNotification(for: alert, currentValue: currentValue)
            }
        }

        evaluations.append(contentsOf: results)
        if evaluations.count > 500 {
            evaluations.removeFirst(evaluations.count - 500)
        }
        saveAlerts()
        return results.filter { $0.triggered }
    }

    public func evaluateConcentration(ticker: String, weightPct: Double, quotes: [String: QuoteService.CachedQuote]) {
        guard let alertIndex = alerts.firstIndex(where: { $0.ticker == ticker && $0.kind == .concentration && $0.isEnabled }) else { return }
        let alert = alerts[alertIndex]
        guard weightPct >= alert.threshold else { return }
        let now = Date()
        if let last = alert.lastTriggered, now.timeIntervalSince(last) < 3600 { return }
        alerts[alertIndex].lastTriggered = now
        sendConcentrationNotification(for: alert, weightPct: weightPct)
        saveAlerts()
    }

    private func startPeriodicEvaluation() {
        evaluationTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                let quotes = QuoteService.shared.quotes
                _ = self.evaluate(quotes: quotes)
            }
        }
    }

    private func sendNotification(for alert: Alert, currentValue: Double) {
        let content = UNMutableNotificationContent()
        content.title = "Price alert: \(alert.ticker)"
        content.body = alertKindMessage(alert: alert, currentValue: currentValue)
        content.sound = .default
        content.categoryIdentifier = "PRICE_ALERT"
        let request = UNNotificationRequest(
            identifier: "alert-\(alert.id)-\(Date().timeIntervalSince1970)",
            content: content,
            trigger: nil
        )
        UNUserNotificationCenter.current().add(request) { error in
            if let error { print("Failed to send alert notification: \(error)") }
        }
    }

    private func sendConcentrationNotification(for alert: Alert, weightPct: Double) {
        let content = UNMutableNotificationContent()
        content.title = "Concentration alert: \(alert.ticker)"
        content.body = "\(alert.ticker) now represents \(String(format: "%.1f", weightPct))% of your portfolio, exceeding the \(alert.threshold)% threshold."
        content.sound = .default
        content.categoryIdentifier = "PRICE_ALERT"
        let request = UNNotificationRequest(
            identifier: "concentration-\(alert.id)-\(Date().timeIntervalSince1970)",
            content: content,
            trigger: nil
        )
        UNUserNotificationCenter.current().add(request) { error in
            if let error { print("Failed to send concentration notification: \(error)") }
        }
    }

    private func alertKindMessage(alert: Alert, currentValue: Double) -> String {
        switch alert.kind {
        case .above:
            return "\(alert.ticker) reached KSh \(currentValue.formatted(.number.precision(.fractionLength(2)))), at or above your KSh \(alert.threshold.formatted()) target."
        case .below:
            return "\(alert.ticker) fell to KSh \(currentValue.formatted(.number.precision(.fractionLength(2)))), at or below your KSh \(alert.threshold.formatted()) threshold."
        case .drawdown:
            return "\(alert.ticker) is down \(String(format: "%.1f", abs(currentValue)))% from your alert threshold of \(alert.threshold)%."
        case .concentration:
            return "\(alert.ticker) concentration exceeds \(alert.threshold)%."
        }
    }

    private func loadAlerts() {
        guard let data = try? Data(contentsOf: cacheURL),
              let saved = try? decoder.decode([Alert].self, from: data) else { return }
        alerts = saved
    }

    private func saveAlerts() {
        guard let data = try? encoder.encode(alerts) else { return }
        try? data.write(to: cacheURL, options: .atomic)
    }

    deinit {
        evaluationTimer?.invalidate()
    }
}
