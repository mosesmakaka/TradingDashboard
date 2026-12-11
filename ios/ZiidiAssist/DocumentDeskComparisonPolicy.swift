/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DocumentDeskComparisonPolicy.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

struct DocumentDeskComparisonFactContract {
    let metric: String
    let value: Double?
    let unit: String
    let denominator: String
    let status: String
    let citation: String

    init(metric: String, unit: String, denominator: String, status: String, value: Double? = nil, citation: String = "") {
        self.metric = metric
        self.value = value
        self.unit = unit
        self.denominator = denominator
        self.status = status
        self.citation = citation
    }
}

struct DocumentDeskComparisonRow: Codable, Identifiable {
    let metric: String
    let unit: String
    let denominator: String
    let base: Double?
    let compare: Double?
    let absolute: Double?
    let changePct: Double?
    let status: String
    let citation: String
    var id: String { metric + "|" + (base?.description ?? "missing") + "|" + (compare?.description ?? "missing") }
}

struct DocumentDeskComparisonAssessment {
    let periodsAligned: Bool
    let currencyMatches: Bool
    let reasons: [String]

    var mayCalculateRows: Bool {
        periodsAligned && currencyMatches && !reasons.contains { $0.contains("differ") }
    }
}

enum DocumentDeskComparisonPolicy {
    static func rounded2(_ value: Double) -> Double? {
        guard value.isFinite else { return nil }
        let scaled = (value + Double.ulpOfOne) * 100
        guard scaled.isFinite else { return nil }
        return floor(scaled + 0.5) / 100
    }

    static func assess(
        baseCurrency: String,
        compareCurrency: String,
        basePeriodFrom: String,
        basePeriodTo: String,
        comparePeriodFrom: String,
        comparePeriodTo: String,
        baseFacts: [DocumentDeskComparisonFactContract],
        compareFacts: [DocumentDeskComparisonFactContract]
    ) -> DocumentDeskComparisonAssessment {
        let periodsAligned = aligned(
            basePeriodFrom: basePeriodFrom,
            basePeriodTo: basePeriodTo,
            comparePeriodFrom: comparePeriodFrom,
            comparePeriodTo: comparePeriodTo
        )
        let currencyMatches = baseCurrency == compareCurrency
        var reasons: [String] = []

        if !currencyMatches { reasons.append("Currencies differ; comparison was not run.") }
        if periodsAligned {
            let baseByMetric = Dictionary(baseFacts.map { ($0.metric, $0) }, uniquingKeysWith: { _, latest in latest })
            for fact in compareFacts {
                guard let previous = baseByMetric[fact.metric] else { continue }
                if previous.unit != fact.unit {
                    reasons.append(fact.metric + ": units differ (" + previous.unit + " vs " + fact.unit + ").")
                } else if previous.status != fact.status || previous.denominator != fact.denominator {
                    reasons.append(fact.metric + ": evidence states, periods or denominators differ (" +
                        previous.status + "/" + previous.denominator + " vs " + fact.status + "/" + fact.denominator + ").")
                }
            }
        } else {
            reasons.append("Document periods do not align; no fact comparison was run.")
        }

        return DocumentDeskComparisonAssessment(
            periodsAligned: periodsAligned,
            currencyMatches: currencyMatches,
            reasons: reasons
        )
    }

    static func buildRows(
        baseFacts: [DocumentDeskComparisonFactContract],
        compareFacts: [DocumentDeskComparisonFactContract],
        allowed: Bool
    ) -> [DocumentDeskComparisonRow] {
        guard allowed else { return [] }
        let baseFactsByMetric = Dictionary(baseFacts.map { ($0.metric, $0) }, uniquingKeysWith: { _, latest in latest })
        return compareFacts.compactMap { fact in
            guard let previous = baseFactsByMetric[fact.metric],
                  let baseValue = previous.value, let compareValue = fact.value
            else { return nil }
            let absolute = rounded2(compareValue - baseValue)
            let changePct = baseValue == 0 ? nil : rounded2(((absolute ?? 0) / abs(baseValue)) * 100)
            return DocumentDeskComparisonRow(
                metric: fact.metric,
                unit: fact.unit,
                denominator: fact.denominator,
                base: baseValue,
                compare: compareValue,
                absolute: absolute,
                changePct: changePct,
                status: fact.status,
                citation: [previous.citation, fact.citation].filter { !$0.isEmpty }.joined(separator: " · ")
            )
        }.sorted { $0.metric < $1.metric }
    }

    private static func aligned(
        basePeriodFrom: String,
        basePeriodTo: String,
        comparePeriodFrom: String,
        comparePeriodTo: String
    ) -> Bool {
        guard let baseFrom = date(basePeriodFrom), let baseTo = date(basePeriodTo),
              let compareFrom = date(comparePeriodFrom), let compareTo = date(comparePeriodTo),
              baseFrom <= baseTo, compareFrom <= compareTo
        else { return false }
        return compareTo < baseFrom
    }

    private static func date(_ value: String) -> Date? {
        let parts = value.split(separator: "-", omittingEmptySubsequences: false).map(String.init)
        guard parts.count == 3, parts[0].count == 4, parts[1].count == 2, parts[2].count == 2,
              let year = Int(parts[0]), let month = Int(parts[1]), let day = Int(parts[2])
        else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        var components = DateComponents()
        components.calendar = calendar
        components.timeZone = calendar.timeZone
        components.year = year
        components.month = month
        components.day = day
        guard let result = calendar.date(from: components) else { return nil }
        let roundTrip = calendar.dateComponents([.year, .month, .day], from: result)
        guard roundTrip.year == year, roundTrip.month == month, roundTrip.day == day else { return nil }
        return result
    }
}
