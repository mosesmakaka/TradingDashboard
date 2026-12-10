/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/Tests/DocumentDeskURLChecks.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

@main
struct DocumentDeskURLChecks {
    static func main() {
        precondition(documentDeskHTTPSURL("https://example.com/report") != nil)
        precondition(documentDeskHTTPSURL("HTTPS://example.com/report") != nil)
        for value in [
            "javascript:alert(1)", "file:///etc/passwd", "http://example.com",
            "https://user:pass@example.com", "https:///missing-host", "not a url"
        ] {
            precondition(documentDeskHTTPSURL(value) == nil, "unexpectedly accepted: \(value)")
        }
        print("Document Desk HTTPS URL checks passed.")
    }
}
