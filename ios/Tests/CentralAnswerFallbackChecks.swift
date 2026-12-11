/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/Tests/CentralAnswerFallbackChecks.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

@main
struct CentralAnswerFallbackChecks {
    static func main() throws {
        let response = #"{"status":"sourced","text":"Related reporting or archived evidence is available. No matching primary release was found. Top evidence: \"KCB Group publishes earnings\" (Desk).","asOf":"2026-11-26T10:00:00Z","citations":[{"title":"KCB Group publishes earnings","source":"Desk","url":"https://example.org/earnings"}]}"#
        let answer = try CentralIntelligenceAPI.decode(
            CentralIntelligenceAPI.Answer.self,
            from: Data(response.utf8)
        )

        precondition(answer.status == "sourced")
        precondition(answer.text == "Related reporting or archived evidence is available. No matching primary release was found. Top evidence: \"KCB Group publishes earnings\" (Desk).")
        precondition(answer.asOf.timeIntervalSince1970 > 0)
        precondition(answer.citations.count == 1)
        precondition(answer.citations[0].title == "KCB Group publishes earnings")
        precondition(answer.citations[0].url.absoluteString == "https://example.org/earnings")

        print("Central iPhone sourced-answer decode checks passed.")
    }
}
