/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/ResearchEditionCard.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

/// Shared, read-only Research Lab shell models. Unknown/absent evidence remains nil;
/// no financial period, unit, currency, denominator, or source is inferred.
struct ResearchEdition: Codable, Equatable, Identifiable {
    let id: String
    let title: String
    let primaryInsight: String
    let publishedAt: String?
    let sourceUrl: String?
    let sourceLabel: String
    let authority: String?
    let licenseStatus: String
    let status: String
    let periodFrom: String?
    let periodTo: String?
    let currency: String?
    let unit: String?
    let denominator: String?
    let documentId: String?
    let readOnly: Bool?
    let noTradeAdvice: Bool?
    let noPredictions: Bool?
    let noUrgencyCues: Bool?
    let noCelebrations: Bool?

    init(id: String, title: String, primaryInsight: String, publishedAt: String?, sourceUrl: String?, sourceLabel: String, authority: String?, licenseStatus: String, status: String, periodFrom: String? = nil, periodTo: String? = nil, currency: String? = nil, unit: String? = nil, denominator: String? = nil, documentId: String? = nil, readOnly: Bool? = true, noTradeAdvice: Bool? = true, noPredictions: Bool? = true, noUrgencyCues: Bool? = true, noCelebrations: Bool? = true) {
        self.id = id; self.title = title; self.primaryInsight = primaryInsight; self.publishedAt = publishedAt; self.sourceUrl = sourceUrl; self.sourceLabel = sourceLabel; self.authority = authority; self.licenseStatus = licenseStatus; self.status = status; self.periodFrom = periodFrom; self.periodTo = periodTo; self.currency = currency; self.unit = unit; self.denominator = denominator; self.documentId = documentId; self.readOnly = readOnly; self.noTradeAdvice = noTradeAdvice; self.noPredictions = noPredictions; self.noUrgencyCues = noUrgencyCues; self.noCelebrations = noCelebrations
    }
}

struct FeaturedCard: Codable, Equatable, Identifiable {
    let id: String
    let kind: String
    let title: String
    let subtitle: String
    let date: String?
    let freshness: String
    let sourceLabel: String
    let sourceUrl: String?
    let destination: String?
    let documentId: String?
    let readOnly: Bool?
    let noTradeAdvice: Bool?
    let noPredictions: Bool?
    let noUrgencyCues: Bool?
    let noCelebrations: Bool?
}

struct ResearchTool: Codable, Equatable, Identifiable {
    let id: String
    let title: String
    let subtitle: String
    let icon: String
    let status: String
    let kind: String
    let route: String?
    let readOnly: Bool?
    let noTradeAdvice: Bool?
    let noPredictions: Bool?
    let noUrgencyCues: Bool?
    let noCelebrations: Bool?
}

struct ResearchEditionResponse: Codable, Equatable {
    let hero: ResearchEdition
    let featured: [FeaturedCard]
    let asOf: String?
    let status: String
    let readOnly: Bool?
    let noTradeAdvice: Bool?
    let noPredictions: Bool?
    let noUrgencyCues: Bool?
    let noCelebrations: Bool?
}

struct ResearchLibraryResponse: Codable, Equatable {
    let tools: [ResearchTool]
    let asOf: String?
    let status: String
    let readOnly: Bool?
    let noTradeAdvice: Bool?
    let noPredictions: Bool?
    let noUrgencyCues: Bool?
    let noCelebrations: Bool?
}

/// Shared SearchResult contract. `ResearchDocumentResult` and `ResearchSearchResult` are additive aliases.
struct SearchResult: Codable, Equatable, Identifiable {
    let documentId: String
    let score: Double
    let snippet: String
    let metadata: ResearchDocumentMetadata
    let provenance: SearchProvenance?
    let readOnly: Bool?
    let noTradeAdvice: Bool?
    var id: String { documentId + ":" + metadata.chunkId }
}
typealias ResearchDocumentResult = SearchResult
typealias ResearchSearchResult = SearchResult

struct ResearchDocumentMetadata: Codable, Equatable {
    let documentId: String
    let userId: String?
    let sourceType: String
    let title: String
    let publishedAt: String?
    let periodFrom: String?
    let periodTo: String?
    let currency: String?
    let unit: String?
    let denominator: String?
    let status: String
    let sourceUrl: String?
    let authority: String?
    let licenseStatus: String?
    let chunkId: String
    let page: Int?
    let sectionTitle: String?
    let anchor: String?
    let citation: String?
    let sourceKey: String?
    let ingestedAt: String?
    let contentHash: String?
    let snippet: String?
    let embeddingModel: String?
    let extractionStatus: String?
    let needsOcr: Bool?
    let metadataLink: ResearchMetadataLink?
}
// `ResearchDocumentMetadata` is deliberately distinct from private `DocumentMetadata`.

struct SearchProvenance: Codable, Equatable {
    let sourceUrl: String?
    let publishedAt: String?
    let periodFrom: String?
    let periodTo: String?
    let authority: String?
    let licenseStatus: String
    let sourceType: String?
    let status: String?
    let currency: String?
    let unit: String?
    let denominator: String?
    let chunkId: String
    let page: Int?
    let sectionTitle: String?
    let ingestedAt: String?
    let contentHash: String?
}

struct ResearchMetadataLink: Codable, Equatable {
    let documentId: String
    let metadataTable: String
    let factsTable: String
}

/// App Store–style Research Lab hero. Nairobi artwork is decorative; citation,
/// freshness, period, unit, denominator, and source remain explicit text.
struct ResearchEditionCard: View {
    let edition: ResearchEdition
    var onOpen: (() -> Void)? = nil
    @Environment(\.privacyMode) private var privacyMode

    var body: some View {
        Button { onOpen?() } label: {
            ZStack(alignment: .bottomLeading) {
                Image("NairobiBlueHour")
                    .resizable().scaledToFill()
                    .overlay(ZiidiStyle.ink.opacity(0.70))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 10) {
                    Text("RESEARCH EDITION")
                        .font(.caption.weight(.semibold)).tracking(1.1).foregroundStyle(ZiidiStyle.champagne)
                    Text(edition.title).font(.system(.largeTitle, design: .serif).weight(.semibold)).foregroundStyle(.white).fixedSize(horizontal: false, vertical: true)
                    Text(edition.primaryInsight).font(.body).foregroundStyle(.white.opacity(0.94)).fixedSize(horizontal: false, vertical: true).financialPrivacyMasked()
                    VStack(alignment: .leading, spacing: 5) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Label(statusText(edition.status), systemImage: statusSymbol(edition.status)).font(.caption.weight(.semibold)).foregroundStyle(ZiidiStyle.champagne)
                            if let publishedAt = edition.publishedAt { Text("Published " + publishedAt).font(.caption).foregroundStyle(.white.opacity(0.85)) }
                        }
                        Text("Source: " + edition.sourceLabel + (edition.sourceUrl.map { " · " + $0 } ?? "")).font(.caption).foregroundStyle(.white.opacity(0.85)).fixedSize(horizontal: false, vertical: true)
                        Text("License: " + edition.licenseStatus + (edition.authority.map { " · " + $0 } ?? "")).font(.caption).foregroundStyle(.white.opacity(0.85))
                        if edition.periodFrom != nil || edition.periodTo != nil { Text("Period " + (edition.periodFrom ?? "unknown") + " – " + (edition.periodTo ?? "unknown")).font(.caption).foregroundStyle(.white.opacity(0.85)).financialPrivacyMasked() }
                        let financial = [edition.currency, edition.unit, edition.denominator].compactMap { $0 }.joined(separator: " · ")
                        if !financial.isEmpty { Text(financial).font(.caption).foregroundStyle(.white.opacity(0.85)).financialPrivacyMasked() }
                    }
                }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
            }.frame(minHeight: 250).clipped().background(ZiidiStyle.ink)
        }.buttonStyle(.plain).accessibilityElement(children: .ignore).accessibilityLabel(accessibilityText).accessibilityHint(onOpen == nil ? "Read-only research evidence" : "Opens full briefing or document detail").accessibilityAddTraits(onOpen == nil ? [] : .isButton)
    }

    private var accessibilityText: String {
        var parts = [edition.title, statusText(edition.status), "Source \(edition.sourceLabel)", "License \(edition.licenseStatus)"]
        if let publishedAt = edition.publishedAt { parts.append("Published \(publishedAt)") }
        parts.append(privacyMode ? "Financial detail hidden in privacy mode" : edition.primaryInsight)
        if !privacyMode {
            if edition.periodFrom != nil || edition.periodTo != nil { parts.append("Period \(edition.periodFrom ?? "unknown") to \(edition.periodTo ?? "unknown")") }
            let financial = [edition.currency, edition.unit, edition.denominator].compactMap { $0 }
            if !financial.isEmpty { parts.append(financial.joined(separator: ", ")) }
        }
        return parts.joined(separator: ". ")
    }
}

func statusText(_ status: String) -> String {
    switch status.lowercased() { case "sample": "Sample"; case "missing", "unavailable": "Missing"; case "estimated": "Estimated"; case "stale": "Stale"; case "curated": "Curated"; default: status.isEmpty ? "Missing" : status }
}
func statusSymbol(_ status: String) -> String {
    switch status.lowercased() { case "sample": "doc.on.doc"; case "missing": "questionmark.circle"; case "estimated": "tilde"; case "stale": "clock.badge.exclamationmark"; case "curated": "checkmark.seal"; default: "info.circle" }
}
