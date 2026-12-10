/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/ResearchSourceMetadata.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

protocol ResearchSourceRecord {
    var key: String { get }
    var authority: String { get }
    var licenseStatus: String { get }
}

struct ResearchSourceAttribution: Equatable {
    let authority: String?
    let licenseStatus: String

    static let unknown = ResearchSourceAttribution(authority: nil, licenseStatus: "unknown")
}

func researchSourceAttribution<Source: ResearchSourceRecord>(sourceKey: String, sources: [Source]) -> ResearchSourceAttribution {
    guard let source = sources.first(where: { $0.key == sourceKey }) else { return .unknown }
    return ResearchSourceAttribution(
        authority: source.authority.isEmpty ? nil : source.authority,
        licenseStatus: source.licenseStatus.isEmpty ? "unknown" : source.licenseStatus
    )
}
