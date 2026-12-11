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
        let revenue = DocumentDeskComparisonFactContract(metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample")
        let dividend = DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "KES per share", denominator: "per filing period", status: "sample")
        let baseFacts = [revenue, dividend]

        let aligned = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: baseFacts)
        precondition(aligned.periodsAligned && aligned.currencyMatches && aligned.mayCalculateRows)
        precondition(DocumentDeskComparisonPolicy.rounded2(0.55) == 0.55)
        precondition(DocumentDeskComparisonPolicy.rounded2(-0.05) == -0.05)
        precondition(DocumentDeskComparisonPolicy.rounded2(-9.091) == -9.09)
        precondition(DocumentDeskComparisonPolicy.rounded2(1.125) == 1.13)
        precondition(DocumentDeskComparisonPolicy.rounded2(-1.125) == -1.12)
        precondition(DocumentDeskComparisonPolicy.rounded2(1.005) == 1.01)

        let preciseBase = [DocumentDeskComparisonFactContract(
            metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample",
            value: 10, citation: "base filing"
        )]
        let preciseCompare = [DocumentDeskComparisonFactContract(
            metric: "revenue", unit: "KES million", denominator: "per filing period", status: "sample",
            value: 10.005, citation: "compare filing"
        )]
        let preciseRows = DocumentDeskComparisonPolicy.buildRows(baseFacts: preciseBase, compareFacts: preciseCompare, allowed: true)
        precondition(preciseRows.count == 1)
        precondition(preciseRows[0].absolute == 0.01)
        precondition(preciseRows[0].changePct == 0.1, "percentage must derive from the rounded absolute difference")
        precondition(preciseRows[0].denominator == "per filing period")
        precondition(preciseRows[0].citation == "base filing · compare filing")
        precondition(DocumentDeskComparisonPolicy.buildRows(baseFacts: preciseBase, compareFacts: preciseCompare, allowed: false).isEmpty)

        let serverRow = #"{"metric":"revenue","unit":"KES million","denominator":"per filing period","base":1320,"compare":1200,"absolute":-120,"changePct":-9.09,"status":"sample","citation":"base · compare"}"#
        let decodedServerRow = try JSONDecoder().decode(DocumentDeskComparisonRow.self, from: Data(serverRow.utf8))
        precondition(decodedServerRow.denominator == "per filing period")
        precondition(decodedServerRow.changePct == -9.09)

        let reversed = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2024-01-01", baseTo: "2024-12-31", compareFrom: "2025-01-01", compareTo: "2025-12-31", baseFacts: baseFacts, compareFacts: baseFacts)
        precondition(!reversed.periodsAligned && !reversed.mayCalculateRows)

        let invalidDate = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-02-01", compareTo: "2024-02-30", baseFacts: baseFacts, compareFacts: baseFacts)
        precondition(!invalidDate.periodsAligned && !invalidDate.mayCalculateRows)

        let crossCurrency = assess(baseCurrency: "KES", compareCurrency: "USD", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: baseFacts)
        precondition(!crossCurrency.currencyMatches && !crossCurrency.mayCalculateRows)

        let mixedFacts = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [revenue, DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "USD per share", denominator: "per filing period", status: "sample")])
        precondition(!mixedFacts.mayCalculateRows && mixedFacts.reasons.contains { $0.contains("units differ") })

        let statusMismatch = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [revenue, DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "KES per share", denominator: "per filing period", status: "curated")])
        precondition(!statusMismatch.mayCalculateRows && statusMismatch.reasons.contains { $0.contains("evidence states") })

        let denominatorMismatch = assess(baseCurrency: "KES", compareCurrency: "KES", baseFrom: "2025-01-01", baseTo: "2025-12-31", compareFrom: "2024-01-01", compareTo: "2024-12-31", baseFacts: baseFacts, compareFacts: [revenue, DocumentDeskComparisonFactContract(metric: "dividend_per_share", unit: "KES per share", denominator: "per share", status: "sample")])
        precondition(!denominatorMismatch.mayCalculateRows && denominatorMismatch.reasons.contains { $0.contains("denominators differ") })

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
