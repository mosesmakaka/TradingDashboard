/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/DCAService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

/// Dollar-cost averaging (DCA) planner. Helps traders schedule regular
/// fixed-amount investments over time, tracking progress and average cost.
@MainActor
public final class DCAService {

    public static let shared = DCAService()

    public struct DCAPlan: Identifiable, Codable, Sendable {
        public let id: String
        public let ticker: String
        public let totalAmount: Double
        public let installmentAmount: Double
        public let frequency: Frequency
        public let startDate: Date
        public let endDate: Date?
        public var completedInstallments: [CompletedInstallment]
        public let targetShares: Int?

        public enum Frequency: String, Codable, CaseIterable, Sendable {
            case weekly = "Weekly"
            case monthly = "Monthly"
            case quarterly = "Quarterly"
        }

        public struct CompletedInstallment: Codable, Sendable, Identifiable {
            public let id: String
            public let date: Date
            public let amount: Double
            public let shares: Int
            public let pricePerShare: Double
        }

        public init(id: String = UUID().uuidString, ticker: String, totalAmount: Double, installmentAmount: Double, frequency: Frequency, startDate: Date, endDate: Date?, completedInstallments: [CompletedInstallment] = [], targetShares: Int? = nil) {
            self.id = id
            self.ticker = ticker
            self.totalAmount = totalAmount
            self.installmentAmount = installmentAmount
            self.frequency = frequency
            self.startDate = startDate
            self.endDate = endDate
            self.completedInstallments = completedInstallments
            self.targetShares = targetShares
        }
    }

    private let plansURL: URL
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    @Published public private(set) var plans: [DCAPlan] = []

    private init() {
        self.plansURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("ziidi-dca-plans.json")
        self.encoder.dateEncodingStrategy = .iso8601
        self.decoder.dateDecodingStrategy = .iso8601
        loadPlans()
    }

    // MARK: - Public API

    public func addPlan(_ plan: DCAPlan) {
        plans.append(plan)
        savePlans()
    }

    public func removePlan(_ id: String) {
        plans.removeAll { $0.id == id }
        savePlans()
    }

    public func recordInstallment(planId: String, date: Date, amount: Double, shares: Int, pricePerShare: Double) {
        guard let index = plans.firstIndex(where: { $0.id == planId }) else { return }
        let installment = DCAPlan.CompletedInstallment(
            id: UUID().uuidString,
            date: date,
            amount: amount,
            shares: shares,
            pricePerShare: pricePerShare
        )
        plans[index].completedInstallments.append(installment)
        savePlans()
    }

    public func planSummary(_ plan: DCAPlan) -> (invested: Double, totalShares: Int, averageCost: Double, remaining: Double) {
        let invested = plan.completedInstallments.reduce(0) { $0 + $1.amount }
        let totalShares = plan.completedInstallments.reduce(0) { $0 + $1.shares }
        let averageCost = totalShares > 0 ? invested / Double(totalShares) : 0
        let remaining = max(plan.totalAmount - invested, 0)
        return (invested, totalShares, averageCost, remaining)
    }

    public func nextInstallmentDate(_ plan: DCAPlan) -> Date? {
        let last = plan.completedInstallments.map(\.date).max() ?? plan.startDate
        let calendar = Calendar.current
        switch plan.frequency {
        case .weekly: return calendar.date(byAdding: .weekOfYear, value: 1, to: last)
        case .monthly: return calendar.date(byAdding: .month, value: 1, to: last)
        case .quarterly: return calendar.date(byAdding: .month, value: 3, to: last)
        }
    }

    public func isDue(_ plan: DCAPlan) -> Bool {
        guard let next = nextInstallmentDate(plan) else { return false }
        return next <= .now
    }

    // MARK: - Private

    private func savePlans() {
        guard let data = try? encoder.encode(plans) else { return }
        try? data.write(to: plansURL, options: .atomic)
    }

    private func loadPlans() {
        guard let data = try? Data(contentsOf: plansURL),
              let saved = try? decoder.decode([DCAPlan].self, from: data) else { return }
        plans = saved
    }
}