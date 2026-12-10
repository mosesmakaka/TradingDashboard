/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/Tests/ResearchSourceMetadataChecks.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

private struct TestSource: ResearchSourceRecord {
    let key: String
    let authority: String
    let licenseStatus: String
}

@main
struct ResearchSourceMetadataChecks {
    static func main() {
        let sources = [
            TestSource(key: "exchange", authority: "Official issuer record", licenseStatus: "official-public"),
            TestSource(key: "duplicate", authority: "first", licenseStatus: "first-license"),
            TestSource(key: "duplicate", authority: "second", licenseStatus: "second-license"),
            TestSource(key: "empty", authority: "", licenseStatus: "")
        ]
        precondition(researchSourceAttribution(sourceKey: "exchange", sources: sources) ==
                     ResearchSourceAttribution(authority: "Official issuer record", licenseStatus: "official-public"))
        precondition(researchSourceAttribution(sourceKey: "duplicate", sources: sources) ==
                     ResearchSourceAttribution(authority: "first", licenseStatus: "first-license"),
                     "duplicate source keys should resolve deterministically to the first record")
        precondition(researchSourceAttribution(sourceKey: "missing", sources: sources) == .unknown)
        precondition(researchSourceAttribution(sourceKey: "empty", sources: sources) == .unknown)
        print("Research source metadata checks passed.")
    }
}
