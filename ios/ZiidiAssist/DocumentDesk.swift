import Foundation
import SwiftUI

struct DocumentDeskSnapshot: Codable {
    struct Source: Codable, Identifiable, Hashable {
        let key: String
        let name: String
        let url: String
        let authority: String
        let licenseStatus: String
        let status: String
        var id: String { key }
    }
    struct Fact: Codable, Hashable {
        let metric: String
        let value: Double?
        let unit: String
        let denominator: String
        let periodFrom: String
        let periodTo: String
        let status: String
        let citation: String
        var id: String { metric + "|" + periodFrom + "|" + periodTo + "|" + status }
    }
    struct Document: Codable, Identifiable {
        let id: String
        let sourceKey: String
        let ticker: String
        let issuer: String
        let title: String
        let type: String
        let publishedAt: String
        let periodFrom: String
        let periodTo: String
        let currency: String
        let unit: String
        let denominator: String
        let status: String
        let sourceUrl: String
        let summary: String
        let citation: String
        let facts: [Fact]?
        var detailFacts: [Fact] { facts ?? [] }
    }
    struct BriefingItem: Codable, Identifiable {
        let id: String
        let kind: String
        let headline: String
        let detail: String
        let documentIds: [String]
        let publishedAt: String
        let freshness: String
    }
    struct Briefing: Codable, Identifiable {
        let id: String
        let scope: String
        let asOf: String
        let status: String
        let items: [BriefingItem]
    }
    struct DocumentsResponse: Decodable {
        let status: String
        let notice: String
        let asOf: String
        let generatedAt: String
        let documents: [Document]
    }
    struct BriefingResponse: Decodable {
        let status: String
        let notice: String
        let asOf: String
        let generatedAt: String
        let briefing: Briefing
    }

    let version: Int
    let status: String
    let generatedAt: String
    let asOf: String
    let notice: String
    let sources: [Source]
    let documents: [Document]
    let briefings: [Briefing]

    static let empty = DocumentDeskSnapshot(
        version: 1, status: "unavailable", generatedAt: "", asOf: "",
        notice: "The sample document set could not be loaded on this device.", sources: [], documents: [], briefings: []
    )
    static func bundled() -> DocumentDeskSnapshot {
        guard let url = Bundle.main.url(forResource: "document-desk", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let snapshot = try? JSONDecoder().decode(DocumentDeskSnapshot.self, from: data)
        else { return empty }
        return snapshot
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
struct DocumentDeskComparisonReference: Codable {
    let id: String
    let title: String
    let periodFrom: String
    let periodTo: String
    let sourceUrl: String
}
struct DocumentDeskComparison: Codable {
    let id: String
    let status: String
    let notice: String
    let base: DocumentDeskComparisonReference
    let compare: DocumentDeskComparisonReference
    let currency: String?
    let periodsAligned: Bool
    let rows: [DocumentDeskComparisonRow]
    let reasons: [String]
    let createdAt: String

    static func local(base: DocumentDeskSnapshot.Document, compare: DocumentDeskSnapshot.Document) -> DocumentDeskComparison {
        var reasons: [String] = []
        var rows: [DocumentDeskComparisonRow] = []
        let baseFacts = base.detailFacts
        for fact in compare.detailFacts {
            guard let previous = baseFacts.first(where: { $0.metric == fact.metric }) else { continue }
            if previous.unit != fact.unit {
                reasons.append(fact.metric + ": units differ (" + previous.unit + " vs " + fact.unit + ").")
                continue
            }
            if previous.status != fact.status || previous.denominator != fact.denominator {
                reasons.append(fact.metric + ": states or denominators differ.")
                continue
            }
            guard let baseValue = previous.value, let compareValue = fact.value else { continue }
            let absolute = (compareValue - baseValue).rounded2
            let pct = baseValue == 0 ? nil : ((compareValue - baseValue) / baseValue * 100).rounded2
            rows.append(DocumentDeskComparisonRow(
                metric: fact.metric, unit: fact.unit, denominator: fact.denominator,
                base: baseValue.rounded2, compare: compareValue.rounded2, absolute: absolute,
                changePct: pct, status: fact.status,
                citation: [previous.citation, fact.citation].filter { !$0.isEmpty }.joined(separator: " · ")
            ))
        }
        let periodsAligned = Self.aligned(base: base, compare: compare)
        if !periodsAligned { reasons.append("Document periods do not align; the comparison was not run.") }
        if rows.isEmpty { reasons.append("No comparable facts with matching units, evidence states and denominators.") }
        return DocumentDeskComparison(
            id: base.id + "__" + compare.id,
            status: rows.isEmpty ? "unavailable" : (base.status == "sample" && compare.status == "sample" ? "sample" : "curated"),
            notice: DocumentDeskSnapshot.empty.notice,
            base: DocumentDeskComparisonReference(id: base.id, title: base.title, periodFrom: base.periodFrom, periodTo: base.periodTo, sourceUrl: base.sourceUrl),
            compare: DocumentDeskComparisonReference(id: compare.id, title: compare.title, periodFrom: compare.periodFrom, periodTo: compare.periodTo, sourceUrl: compare.sourceUrl),
            currency: base.currency == compare.currency ? base.currency : nil,
            periodsAligned: periodsAligned, rows: rows.sorted { $0.metric < $1.metric }, reasons: reasons,
            createdAt: ISO8601DateFormatter().string(from: Date())
        )
    }
    private static func aligned(base: DocumentDeskSnapshot.Document, compare: DocumentDeskSnapshot.Document) -> Bool {
        func date(_ value: String) -> Date? {
            let parts = value.split(separator: "-", omittingEmptySubsequences: false).map(String.init)
            guard parts.count == 3, parts[0].count == 4, parts[1].count == 2, parts[2].count == 2,
                  let year = Int(parts[0]), let month = Int(parts[1]), let day = Int(parts[2]),
                  let date = Calendar(identifier: .gregorian).date(from: DateComponents(year: year, month: month, day: day))
            else { return nil }
            return date
        }
        guard let baseStart = date(base.periodFrom), let baseEnd = date(base.periodTo),
              let compareStart = date(compare.periodFrom), let compareEnd = date(compare.periodTo),
              baseStart <= baseEnd, compareStart <= compareEnd
        else { return false }
        return baseEnd < compareStart
    }
}

extension Double {
    var rounded2: Double { self.rounded() }
}

@MainActor final class DocumentDeskStore: ObservableObject {
    @Published var snapshot: DocumentDeskSnapshot = DocumentDeskSnapshot.bundled()
    @Published var account: AccountConnection?
    @Published var isLoading = false
    @Published var notice: String?

    func load(account: AccountConnection? = nil, force: Bool = false) async {
        if snapshot.documents.isEmpty { snapshot = DocumentDeskSnapshot.bundled() }
        guard force, let account, account.connected else { return }
        self.account = account
        isLoading = true
        defer { isLoading = false }
        do {
            guard let listData = try? await account.request("/api/v1/documents?limit=50"),
                  let list = try? JSONDecoder().decode(DocumentDeskSnapshot.DocumentsResponse.self, from: listData)
            else { throw AppFailure("The document desk could not load documents.") }
            var documents: [DocumentDeskSnapshot.Document] = []
            for document in list.documents {
                let detailData = try? await account.request("/api/v1/documents/" + document.id)
                let detailed = try? detailData.flatMap {
                    try JSONDecoder().decode(DocumentDeskSnapshot.Document.self, from: $0)
                }
                documents.append(detailed ?? document)
            }
            guard let briefingData = try? await account.request("/api/v1/briefings?scope=today"),
                  let briefing = try? JSONDecoder().decode(DocumentDeskSnapshot.BriefingResponse.self, from: briefingData).briefing
            else { throw AppFailure("The compiled briefing could not load.") }
            snapshot = DocumentDeskSnapshot(
                version: 1, status: list.status, generatedAt: list.generatedAt, asOf: briefing.asOf,
                notice: list.notice, sources: snapshot.sources, documents: documents, briefings: [briefing]
            )
            notice = nil
        } catch {
            notice = error.localizedDescription
        }
    }

    func comparison(base: DocumentDeskSnapshot.Document, compare: DocumentDeskSnapshot.Document) async -> DocumentDeskComparison {
        if let account {
            if let data = try? await account.request("/api/v1/comparisons?base=" + base.id + "&compare=" + compare.id),
               let remote = try? JSONDecoder().decode(DocumentDeskComparison.self, from: data),
               remote.base.id == base.id, remote.compare.id == compare.id { return remote }
        }
        return .local(base: base, compare: compare)
    }
}

struct DocumentDeskScreen: View {
    let account: AccountConnection?
    @StateObject private var store = DocumentDeskStore()
    @State private var selectedIDs = Set<String>()

    init(account: AccountConnection? = nil) { self.account = account }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                masthead
                if store.isLoading { Text("Loading dated documents…").font(.subheadline).foregroundStyle(.secondary) }
                if let notice = store.notice { Text(notice).font(.footnote).foregroundStyle(.red) }
                List {
                    Section {
                        if store.snapshot.documents.isEmpty {
                            Text("No dated documents are available in this environment.")
                        } else {
                            ForEach(store.snapshot.documents, id: \.id) { document in
                                NavigationLink { DocumentDetailView(document: document) } label: { documentRow(document) }
                            }
                            if selectedOrdered.count == 2 {
                                NavigationLink(destination: DocumentDeskComparisonView(base: selectedOrdered[0], compare: selectedOrdered[1])) {
                                    Text("Compare selected \(selectedOrdered.count) documents")
                                }
                            }
                        }
                    }
                    Section("Compiled briefing") {
                        if let briefing = store.snapshot.briefings.first(where: { $0.scope == "portfolio" }), !briefing.items.isEmpty {
                            ForEach(briefing.items.prefix(3)) { item in
                                briefingRow(item)
                            }
                        } else {
                            Text("The selected documents are not linked to a current briefing.").font(.subheadline)
                        }
                    }
                }
            }
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle("Document Desk")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await store.load(account: account, force: true) }
        .task {
            guard account?.connected == true else { return }
            Task { await store.load(account: account, force: true) }
        }
    }

    private var selectedOrdered: [DocumentDeskSnapshot.Document] {
        store.snapshot.documents.filter { selectedIDs.contains($0.id) }
    }
    private func documentRow(_ document: DocumentDeskSnapshot.Document) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(document.title, systemImage: document.type.hasPrefix("annual") ? "document.fill" : "rectangle.stack")
                .font(.headline.weight(.semibold))
                .accessibilityElement(children: .combine)
            Text("\(document.issuer) · \(document.publishedAt) · \(document.status.capitalized)")
                .font(.footnote).foregroundStyle(.secondary)
            Button {
                selectedIDs.insert(document.id)
                if selectedIDs.count > 2 { selectedIDs = Set(selectedIDs.suffix(2)) }
            } label: {
                Label("Select for comparison", systemImage: selectedIDs.contains(document.id) ? "checkmark.square" : "square")
            }
            .font(.caption).accessibilityLabel("Select \(document.title) for comparison")
        }
        .padding(.vertical, 4)
    }
    private func briefingRow(_ item: DocumentDeskSnapshot.BriefingItem) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(item.headline).font(.subheadline).accessibilityElement(children: .combine)
                if item.freshness == "sample" { Label("Sample", systemImage: "sparkles") }
            }
            Text(item.detail).font(.footnote).foregroundStyle(.secondary)
            if !item.documentIds.isEmpty {
                Text("Documents: " + item.documentIds.prefix(3).joined(separator: ", ")).font(.caption).foregroundStyle(.tertiary)
            }
        }
    }
    private var masthead: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label("NAIROBI · DOCUMENT DESK", systemImage: "square.and.arrow.up.on.document.fill")
                .font(.caption.weight(.semibold)).foregroundStyle(ZiidiStyle.champagne)
            Text("Dated evidence from public documents, labelled with provenance, period, currency and source.")
                .font(.footnote).foregroundStyle(.secondary)
        }
        .padding(.top, 8)
    }
}

struct DocumentDetailView: View {
    let document: DocumentDeskSnapshot.Document
    private var facts: [DocumentDeskSnapshot.Fact] { document.detailFacts }
    private var localeOrder: [DocumentDeskSnapshot.Fact] { facts.sorted { $0.metric < $1.metric } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                header
                List {
                    Section("Dated facts") {
                        if facts.isEmpty { Text("This document has no recorded facts in this environment.") }
                        else {
                            ForEach(localeOrder.enumerated(), id: \.element) { _, fact in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(fact.metric.replacingOccurrences(of: "_", with: " ").capitalized)
                                        .fontWeight(.semibold)
                                    if fact.value != nil {
                                        Text(factText(fact)).font(.title3.weight(.semibold)).monospacedDigit()
                                            .financialPrivacyMasked()
                                    } else {
                                        Text("Unavailable").font(.title3).foregroundStyle(.secondary)
                                    }
                                    Text([fact.unit, fact.denominator, fact.periodFrom + " to " + fact.periodTo, fact.status.capitalized].joined(separator: " · "))
                                        .font(.footnote).foregroundStyle(.secondary)
                                    if !fact.citation.isEmpty {
                                        Text(fact.citation).font(.caption).foregroundStyle(.tertiary)
                                    }
                                }
                            }
                        }
                    }
                    Section("Context") {
                        LabeledContent("Source") { sourceLink }
                        LabeledContent("Document status") { Text(document.status.capitalized).foregroundStyle(statusColor(document.status)) }
                        LabeledContent("Ticker") { Text(document.ticker.isEmpty ? "Unlisted" : document.ticker) }
                    }
                }
            }
            .frame(maxWidth: 620, alignment: .leading)
            .padding(16)
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle(document.title)
        .navigationBarTitleDisplayMode(.inline)
    }
    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(document.title).font(AtlasDesign.title).accessibilityAddTraits(.isHeader)
            if !document.issuer.isEmpty { Text(document.issuer).font(.title3) }
            Text(document.publishedAt).font(.subheadline).foregroundStyle(.secondary)
            if !document.summary.isEmpty {
                Text(document.summary).font(.subheadline).lineLimit(3)
            }
            if !document.sourceUrl.isEmpty {
                sourceLink
            }
        }
    }
    private var sourceLink: some View {
        if let url = URL(string: document.sourceUrl) {
            return AnyView(Link("Source document", destination: url))
        } else {
            return AnyView(Text("Source unavailable"))
        }
    }
    private func factText(_ fact: DocumentDeskSnapshot.Fact) -> String {
        if let value = fact.value, fact.unit.localizedCaseInsensitiveContains("%") {
            return signedPercent(value / 100)
        }
        return kes(fact.value ?? 0)
    }
    private func statusColor(_ status: String) -> Color {
        switch status {
        case "sample": return .secondary
        case "unavailable", "missing": return ZiidiStyle.loss
        case "estimated": return ZiidiStyle.champagne
        default: return ZiidiStyle.tint
        }
    }
}

struct DocumentDeskComparisonView: View {
    let base: DocumentDeskSnapshot.Document
    let compare: DocumentDeskSnapshot.Document
    private var comparison: DocumentDeskComparison { DocumentDeskComparison.local(base: base, compare: compare) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                masthead
                List {
                    Section("Reason") {
                        if comparison.periodsAligned {
                            Text("Both documents describe adjacent periods with the same unit and evidence state.").font(.subheadline)
                        } else {
                            Text("Documented periods were not aligned. No fact comparison is shown.").font(.subheadline).foregroundStyle(ZiidiStyle.loss)
                        }
                    }
                    Section("Comparison") {
                        if comparison.rows.isEmpty {
                            Text("No comparable facts were found.")
                            ForEach(comparison.reasons, id: \.self) { Text($0).font(.caption) }
                        } else {
                            ForEach(comparison.rows) { row in
                                VStack(alignment: .trailing, spacing: 4) {
                                    HStack {
                                        Text(row.metric.replacingOccurrences(of: "_", with: " ").capitalized).fontWeight(.semibold)
                                        Text(row.unit).font(.caption).foregroundStyle(.secondary)
                                    }
                                    if let baseValue = row.base {
                                        Text(kes(baseValue)).font(.headline.monospacedDigit()).financialPrivacyMasked()
                                    } else { Text("Unavailable") }
                                    if let compareValue = row.compare {
                                        Text(kes(compareValue)).font(.headline.monospacedDigit()).financialPrivacyMasked()
                                    } else { Text("Unavailable") }
                                    if let absolute = row.absolute {
                                        Text(signedKes(absolute)).font(.subheadline).monospacedDigit().financialPrivacyMasked()
                                    }
                                    if let pct = row.changePct {
                                        Text(signedPercent(pct / 100)).font(.caption).foregroundStyle(pct >= 0 ? ZiidiStyle.tint : ZiidiStyle.loss)
                                    }
                                    if !row.citation.isEmpty { Text(row.citation).font(.caption).foregroundStyle(.tertiary) }
                                }
                            }
                        }
                    }
                    Section("Context") {
                        LabeledContent("Base") { Text(base.title + " · " + base.periodFrom + " to " + base.periodTo) }
                        LabeledContent("Compare") { Text(compare.title + " · " + compare.periodFrom + " to " + compare.periodTo) }
                        let currency = compare.currency.isEmpty ? base.currency : compare.currency
                        LabeledContent("Currency") { Text(currency.isEmpty ? "Unspecified" : currency) }
                    }
                }
            }
            .frame(maxWidth: 620, alignment: .leading)
            .padding(16)
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle("Document comparison")
        .navigationBarTitleDisplayMode(.inline)
    }
    private var masthead: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label("NAIROBI · DOCUMENT COMPARISON", systemImage: "arrow.left.right")
                .font(.caption.weight(.semibold)).foregroundStyle(ZiidiStyle.champagne)
            Text("Comparing only facts with matching units, denominators, evidence states and aligned periods. No trade advice is implied.")
                .font(.footnote).foregroundStyle(.secondary)
        }
    }
}

struct TodayCompiledCard: View {
    let account: AccountConnection
    @StateObject private var store = DocumentDeskStore()
    private var today: DocumentDeskSnapshot.Briefing? {
        store.snapshot.briefings.first(where: { $0.scope == "today" })
    }
    private var headline: DocumentDeskSnapshot.BriefingItem? { today?.items.first }
    var body: some View {
        NavigationLink {
            DocumentDeskScreen(account: account)
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                LabeledContent("Document Desk", value: headline?.freshness == "sample" ? "Sample" : store.snapshot.status)
                    .font(.headline.weight(.semibold))
                if let headline {
                    Text(headline.headline).font(.subheadline.weight(.semibold))
                    Text(headline.detail).font(.footnote).foregroundStyle(.secondary)
                    if let published = parsedDate(headline.publishedAt) {
                        Text("Published: " + published).font(.caption).foregroundStyle(.secondary)
                    }
                } else {
                    Text(store.snapshot.documents.isEmpty ? "Opening the Document Desk loads the curated sample set." : "The connected document feed is unavailable.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .padding(14)
        }
        .buttonStyle(.glass)
        .accessibilityElement(children: .combine)
        .task {
            if account.connected { await store.load(account: account, force: true) }
        }
        .onChange(of: account.connected) { _, isConnected in
            if isConnected { Task { await store.load(account: account, force: true) } }
        }
    }
    private func parsedDate(_ value: String) -> String? {
        guard value.count == 10 else { return nil }
        return value
    }
}
