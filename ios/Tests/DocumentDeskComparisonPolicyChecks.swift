/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/Tests/DocumentDeskComparisonPolicyChecks.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

@main
struct DocumentDeskComparisonPolicyChecks {
    static func main() throws {
        let revenue = DocumentDeskComparisonFactContract(metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample", periodFrom: "2025-01-01", periodTo: "2025-12-31")
        let dividend = DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "KES per share", denominator: "per filing period", status: "sample", periodFrom: "2025-01-01", periodTo: "2025-12-31")
        let priorRevenue = DocumentDeskComparisonFactContract(metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample", periodFrom: "2024-01-01", periodTo: "2024-12-31")
        let priorDividend = DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "KES per share", denominator: "per filing period", status: "sample", periodFrom: "2024-01-01", periodTo: "2024-12-31")
        let baseFacts = [revenue, dividend]
        let compareFacts = [priorRevenue, priorDividend]

        let aligned = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: compareFacts)
        precondition(aligned.periodsAligned && aligned.currencyMatches && aligned.mayCalculateRows)
        precondition(DocumentDeskComparisonPolicy.rounded2(0.55) == 0.55)
        precondition(DocumentDeskComparisonPolicy.rounded2(-0.05) == -0.05)
        precondition(DocumentDeskComparisonPolicy.rounded2(-9.091) == -9.09)
        precondition(DocumentDeskComparisonPolicy.rounded2(1.125) == 1.13)
        precondition(DocumentDeskComparisonPolicy.rounded2(-1.125) == -1.12)
        precondition(DocumentDeskComparisonPolicy.rounded2(1.005) == 1.01)

        let preciseBase = [DocumentDeskComparisonFactContract(
            metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample",
            periodFrom: "2025-01-01", periodTo: "2025-12-31", value: 10, citation: "base filing"
        )]
        let preciseCompare = [DocumentDeskComparisonFactContract(
            metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample",
            periodFrom: "2024-01-01", periodTo: "2024-12-31", value: 10.005, citation: "compare filing"
        )]
        let preciseRows = DocumentDeskComparisonPolicy.buildRows(baseFacts: preciseBase, compareFacts: preciseCompare, allowed: true)
        precondition(preciseRows.count == 1)
        precondition(preciseRows[0].absolute == 0.01)
        precondition(preciseRows[0].changePct == 0.1, "percentage must derive from the rounded absolute difference")
        precondition(preciseRows[0].denominator == "per filing period")
        precondition(preciseRows[0].basePeriodFrom == "2025-01-01")
        precondition(preciseRows[0].comparePeriodFrom == "2024-01-01")
        precondition(preciseRows[0].citation == "base filing · compare filing")
        precondition(DocumentDeskComparisonPolicy.buildRows(baseFacts: preciseBase, compareFacts: preciseCompare, allowed: false).isEmpty)

        let serverRow = #"{"metric":"revenue","unit":"KES million","denominator":"per filing period","basePeriodFrom":"2025-01-01","basePeriodTo":"2025-12-31","comparePeriodFrom":"2024-01-01","comparePeriodTo":"2024-12-31","base":1320,"compare":1200,"absolute":-120,"changePct":-9.09,"status":"sample","citation":"base · compare"}"#
        let decodedServerRow = try JSONDecoder().decode(DocumentDeskComparisonRow.self, from: Data(serverRow.utf8))
        precondition(decodedServerRow.denominator == "per filing period")
        precondition(decodedServerRow.changePct == -9.09)
        precondition(decodedServerRow.basePeriodFrom == "2025-01-01")
        let legacyServerRow = #"{"metric":"revenue","unit":"KES million","denominator":"per filing period","base":1320,"compare":1200,"absolute":-120,"changePct":-9.09,"status":"sample","citation":"base · compare"}"#
        let decodedLegacyRow = try JSONDecoder().decode(DocumentDeskComparisonRow.self, from: Data(legacyServerRow.utf8))
        precondition(decodedLegacyRow.basePeriodFrom == nil)

        let reversed = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2024-01-01", baseTo: "2024-12-31", compareFrom: "2025-01-01", compareTo: "2025-12-31", baseFacts: baseFacts, compareFacts: compareFacts)
        precondition(!reversed.periodsAligned && !reversed.mayCalculateRows)

        let invalidDate = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-02-01", compareTo: "2024-02-30", baseFacts: baseFacts, compareFacts: compareFacts)
        precondition(!invalidDate.periodsAligned && !invalidDate.mayCalculateRows)

        let crossCurrency = assess(baseCurrency: "KES", compareCurrency: "USD", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: compareFacts)
        precondition(!crossCurrency.currencyMatches && !crossCurrency.mayCalculateRows)

        let mixedFacts = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [priorRevenue, DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "USD per share", denominator: "per filing period", status: "sample", periodFrom: "2024-01-01", periodTo: "2024-12-31")])
        precondition(!mixedFacts.mayCalculateRows && mixedFacts.reasons.contains { $0.contains("units differ") })

        let statusMismatch = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [priorRevenue, DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "KES per share", denominator: "per filing period", status: "curated", periodFrom: "2024-01-01", periodTo: "2024-12-31")])
        precondition(!statusMismatch.mayCalculateRows && statusMismatch.reasons.contains { $0.contains("evidence states") })

        let denominatorMismatch = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [priorRevenue, DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "KES per share", denominator: "per share", status: "sample", periodFrom: "2024-01-01", periodTo: "2024-12-31")])
        precondition(!denominatorMismatch.mayCalculateRows && denominatorMismatch.reasons.contains { $0.contains("denominators differ") })

        let shorterPriorFact = DocumentDeskComparisonFactContract(metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample", periodFrom: "2024-10-01", periodTo: "2024-12-31")
        let mismatchedFactPeriod = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [shorterPriorFact, priorDividend])
        precondition(!mismatchedFactPeriod.periodsAligned && !mismatchedFactPeriod.mayCalculateRows)
        precondition(mismatchedFactPeriod.reasons.contains { $0.contains("fact periods differ or are invalid") })

        let overlappingPriorFact = DocumentDeskComparisonFactContract(metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample", periodFrom: "2024-10-01", periodTo: "2025-03-31")
        let overlappingFactPeriod = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [overlappingPriorFact, priorDividend])
        precondition(!overlappingFactPeriod.periodsAligned && !overlappingFactPeriod.mayCalculateRows)

        let malformedPriorFact = DocumentDeskComparisonFactContract(metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample", periodFrom: "2024-02-30", periodTo: "2024-12-31")
        let malformedFactPeriod = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [malformedPriorFact, priorDividend])
        precondition(!malformedFactPeriod.periodsAligned && !malformedFactPeriod.mayCalculateRows)

        let leapYearBase = [DocumentDeskComparisonFactContract(metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample", periodFrom: "2025-01-01", periodTo: "2025-12-31")]
        let leapYearCompare = [DocumentDeskComparisonFactContract(metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample", periodFrom: "2024-01-01", periodTo: "2024-12-31")]
        let oneDayLeapDifference = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: leapYearBase, compareFacts: leapYearCompare)
        precondition(oneDayLeapDifference.periodsAligned && oneDayLeapDifference.mayCalculateRows)

        let duplicateMetric = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts + [revenue], compareFacts: compareFacts)
        precondition(!duplicateMetric.mayCalculateRows)
        precondition(duplicateMetric.reasons.contains { $0.contains("Duplicate fact metrics (revenue)") })

        print("Document Desk comparison policy checks passed.")
    }

    private static func assess(baseCurrency: String, compareCurrency: String, baseFrom: String, baseTo: String, compareFrom: String, compareTo: String, baseFacts: [DocumentDeskComparisonFactContract], compareFacts: [DocumentDeskComparisonFactContract]) -> DocumentDeskComparisonAssessment {
        DocumentDeskComparisonPolicy.assess(
            baseCurrency: baseCurrency, compareCurrency: compareCurrency,
            basePeriodFrom: baseFrom, basePeriodTo: baseTo,
            comparePeriodFrom: compareFrom, comparePeriodTo: compareTo,
            baseFacts: baseFacts, compareFacts: compareFacts
        )
    }
}
