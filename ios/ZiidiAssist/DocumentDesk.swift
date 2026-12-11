/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DocumentDesk.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation
import SwiftUI
import UniformTypeIdentifiers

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
        let sources: [Source]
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

extension DocumentDeskSnapshot.Source: ResearchSourceRecord {}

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
        var rows: [DocumentDeskComparisonRow] = []
        let baseFacts = base.detailFacts
        let compareFacts = compare.detailFacts
        let assessment = DocumentDeskComparisonPolicy.assess(
            baseCurrency: base.currency,
            compareCurrency: compare.currency,
            basePeriodFrom: base.periodFrom,
            basePeriodTo: base.periodTo,
            comparePeriodFrom: compare.periodFrom,
            comparePeriodTo: compare.periodTo,
            baseFacts: baseFacts.map { DocumentDeskComparisonFactContract(metric: $0.metric, unit: $0.unit, denominator: $0.denominator, status: $0.status) },
            compareFacts: compareFacts.map { DocumentDeskComparisonFactContract(metric: $0.metric, unit: $0.unit, denominator: $0.denominator, status: $0.status) }
        )
        var reasons = assessment.reasons
        if assessment.mayCalculateRows {
            let baseFactsByMetric = Dictionary(baseFacts.map { ($0.metric, $0) }, uniquingKeysWith: { _, latest in latest })
            for fact in compareFacts {
                guard let previous = baseFactsByMetric[fact.metric],
                      let baseValue = previous.value, let compareValue = fact.value
                else { continue }
                let absolute = (compareValue - baseValue).rounded2
                let pct = baseValue == 0 ? nil : ((compareValue - baseValue) / abs(baseValue) * 100).rounded2
                rows.append(DocumentDeskComparisonRow(
                    metric: fact.metric, unit: fact.unit, denominator: fact.denominator,
                    base: baseValue, compare: compareValue, absolute: absolute,
                    changePct: pct, status: fact.status,
                    citation: [previous.citation, fact.citation].filter { !$0.isEmpty }.joined(separator: " · ")
                ))
            }
        }
        if rows.isEmpty { reasons.append("No comparable facts with matching units, evidence states and denominators.") }
        return DocumentDeskComparison(
            id: base.id + "__" + compare.id,
            status: rows.isEmpty ? "unavailable" : (base.status == "sample" && compare.status == "sample" ? "sample" : "curated"),
            notice: DocumentDeskSnapshot.empty.notice,
            base: DocumentDeskComparisonReference(id: base.id, title: base.title, periodFrom: base.periodFrom, periodTo: base.periodTo, sourceUrl: base.sourceUrl),
            compare: DocumentDeskComparisonReference(id: compare.id, title: compare.title, periodFrom: compare.periodFrom, periodTo: compare.periodTo, sourceUrl: compare.sourceUrl),
            currency: assessment.currencyMatches ? base.currency : nil,
            periodsAligned: assessment.periodsAligned, rows: rows.sorted { $0.metric < $1.metric }, reasons: reasons,
            createdAt: ISO8601DateFormatter().string(from: Date())
        )
    }
}

struct DocumentDeskComparisonLoad {
    enum Source: Equatable { case connectedServer, offlineSnapshot }
    let comparison: DocumentDeskComparison
    let source: Source
}

enum DocumentDeskBriefingScope: String {
    case today
    case portfolio
}

extension Double {
    var rounded2: Double? { DocumentDeskComparisonPolicy.rounded2(self) }
}

@MainActor final class DocumentDeskStore: ObservableObject {
    @Published var snapshot: DocumentDeskSnapshot = DocumentDeskSnapshot.bundled()
    @Published var account: AccountConnection?
    @Published var isLoading = false
    @Published var notice: String?
    private var loadID = UUID()

    func load(
        account: AccountConnection? = nil,
        force: Bool = false,
        briefingScope: DocumentDeskBriefingScope = .today
    ) async {
        if snapshot.documents.isEmpty { snapshot = DocumentDeskSnapshot.bundled() }
        guard force, let account, account.connected else { return }
        let id = UUID()
        loadID = id
        self.account = account
        isLoading = true
        defer {
            if loadID == id { isLoading = false }
        }
        do {
                guard let listData = try? await account.request("/api/v1/documents?limit=50"),
                  let list = try? JSONDecoder().decode(DocumentDeskSnapshot.DocumentsResponse.self, from: listData),
                  !Task.isCancelled, loadID == id
            else { throw AppFailure("The document desk could not load documents.") }
            guard let briefingData = try? await account.request("/api/v1/briefings?scope=" + briefingScope.rawValue),
                  let briefing = try? JSONDecoder().decode(DocumentDeskSnapshot.BriefingResponse.self, from: briefingData).briefing,
                  !Task.isCancelled, loadID == id
            else { throw AppFailure("The compiled briefing could not load.") }
            snapshot = DocumentDeskSnapshot(
                version: 1, status: list.status, generatedAt: list.generatedAt, asOf: briefing.asOf,
                notice: list.notice, sources: list.sources, documents: list.documents, briefings: [briefing]
            )
            notice = nil
        } catch {
            if !Task.isCancelled, loadID == id { notice = error.localizedDescription }
        }
    }

    func comparison(base: DocumentDeskSnapshot.Document, compare: DocumentDeskSnapshot.Document) async throws -> DocumentDeskComparisonLoad {
        if let account, account.connected {
            var components = URLComponents()
            components.path = "/api/v1/comparisons"
            components.queryItems = [URLQueryItem(name: "base", value: base.id), URLQueryItem(name: "compare", value: compare.id)]
            guard let path = components.string else { throw AppFailure("The document comparison could not be addressed.") }
            let data = try await account.request(path)
            let remote = try JSONDecoder().decode(DocumentDeskComparison.self, from: data)
            guard remote.base.id == base.id, remote.compare.id == compare.id else {
                throw AppFailure("The server returned a different document comparison.")
            }
            return DocumentDeskComparisonLoad(comparison: remote, source: .connectedServer)
        }
        return DocumentDeskComparisonLoad(comparison: .local(base: base, compare: compare), source: .offlineSnapshot)
    }
}

struct DocumentDeskScreen: View {
    @ObservedObject var account: AccountConnection
    @StateObject private var store = DocumentDeskStore()
    @State private var selectedIDs = Set<String>()
    @State private var search = ""
    @State private var statusFilter = "All"
    @State private var typeFilter = "All"
    @State private var sourceFilter = ""

    private var statuses: [String] { ["All"] + store.snapshot.documents.map(\.status).sorted() }
    private var typeFilters: [String] { ["All"] + Set(store.snapshot.documents.map(\.type)).sorted() }
    private var filteredDocuments: [DocumentDeskSnapshot.Document] {
        store.snapshot.documents
            .filter { search.isEmpty || $0.title.localizedCaseInsensitiveContains(search)
                                         || $0.issuer.localizedCaseInsensitiveContains(search)
                                         || $0.summary.localizedCaseInsensitiveContains(search) }
            .filter { typeFilter == "All" || $0.type == typeFilter }
            .filter { statusFilter == "All" || $0.status == statusFilter }
            .filter { sourceFilter.isEmpty || $0.sourceKey == sourceFilter }
    }
    private var sortedDocuments: [DocumentDeskSnapshot.Document] {
        filteredDocuments.sorted { lhs, rhs in
            let dateOrder = lhs.publishedAt.compare(rhs.publishedAt)
            if dateOrder != .orderedSame { return dateOrder == .orderedDescending }
            return lhs.title.localizedCaseInsensitiveCompare(rhs.title) == .orderedAscending
        }
    }
    private var selectedOrdered: [DocumentDeskSnapshot.Document] {
        store.snapshot.documents.filter { selectedIDs.contains($0.id) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                masthead
                if store.isLoading { Text("Loading dated documents…").font(.subheadline).foregroundStyle(.secondary) }
                if let notice = store.notice { Text(notice).font(.footnote).foregroundStyle(.red) }
                List {
                    Section("Filters") {
                        Picker("Status", selection: $statusFilter) {
                            ForEach(statuses, id: \.self) { Text($0).tag($0) }
                        }.pickerStyle(.segmented)
                        Picker("Type", selection: $typeFilter) {
                            ForEach(typeFilters, id: \.self) { Text($0).tag($0) }
                        }.pickerStyle(.segmented)
                        if !store.snapshot.sources.isEmpty {
                            Picker("Source", selection: $sourceFilter) {
                                Text("All sources").tag("")
                                ForEach(store.snapshot.sources) { source in Text(source.name).tag(source.key) }
                            }.pickerStyle(.segmented)
                        }
                        NavigationLink { DocumentDeskSourcesScreen(snapshot: store.snapshot) } label: {
                            Label("Sources", systemImage: "globe")
                        }
                    }
                    Section {
                        if sortedDocuments.isEmpty {
                            Text("No dated documents match the filters.")
                        } else {
                            ForEach(sortedDocuments, id: \.id) { document in
                                NavigationLink { DocumentDetailView(document: document) } label: { documentRow(document) }
                            }
                            if selectedOrdered.count == 2 {
                                NavigationLink(destination: DocumentDeskComparisonView(base: selectedOrdered[0], compare: selectedOrdered[1], store: store, account: account)) {
                                    Text("Compare selected \(selectedOrdered.count) documents")
                                }
                            }
                        }
                    }
                    Section("Compiled briefing") {
                        let briefing = store.snapshot.briefings.first { $0.scope == "portfolio" }
                        if let briefing, !briefing.items.isEmpty {
                            ForEach(briefing.items.prefix(3)) { item in briefingRow(item) }
                        } else {
                            Text("The selected documents are not linked to a current briefing.").font(.subheadline)
                        }
                    }
                }
                .searchable(text: $search, prompt: "Search documents, issuers and summaries")
            }
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle("Document Desk")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await store.load(account: account, force: true, briefingScope: .portfolio) }
        .task(id: account.generation.uuidString + "|" + (account.connected ? "connected" : "disconnected")) {
            guard account.connected else { return }
            await store.load(account: account, force: true, briefingScope: .portfolio)
        }
    }

    private func documentRow(_ document: DocumentDeskSnapshot.Document) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(document.title, systemImage: documentIcon(document))
                .font(.headline.weight(.semibold))
                .accessibilityElement(children: .combine)
            Text([document.issuer, document.publishedAt, document.status.capitalized].joined(separator: " · "))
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
    private func documentIcon(_ document: DocumentDeskSnapshot.Document) -> String {
        if document.type.contains("annual") { return "document.fill" }
        if document.type.contains("report") { return "chart.line.uptrend" }
        return "rectangle.stack"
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

struct DocumentDeskSourcesScreen: View {
    let snapshot: DocumentDeskSnapshot
    private var orderedSources: [DocumentDeskSnapshot.Source] {
        snapshot.sources.sorted { $0.status.compare($1.status) != .orderedDescending }
    }
    var body: some View {
        List {
            Section("Document sources") {
                if orderedSources.isEmpty {
                    Text("No source registry entries are available.")
                } else {
                    ForEach(orderedSources) { source in
                        VStack(alignment: .leading, spacing: 5) {
                            LabeledContent(source.name, value: source.status.capitalized)
                            Text(source.url).font(.caption).foregroundStyle(.tertiary)
                            Text("Authority: " + source.authority + " · Licence: " + source.licenseStatus)
                                .font(.caption).foregroundStyle(.secondary)
                            if let url = documentDeskHTTPSURL(source.url) {
                                Link("Open source", destination: url)
                            } else {
                                Text("Source unavailable").font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle("Document sources")
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct DocumentDetailView: View {
    let document: DocumentDeskSnapshot.Document
    @State private var exporting = false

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
                            ForEach(localeOrder, id: \.id) { fact in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(factName(fact)).fontWeight(.semibold)
                                    if fact.value != nil {
                                        Text(factText(fact)).monospacedDigit().financialPrivacyMasked()
                                    } else {
                                        Text("Unavailable")
                                    }
                                    Text([fact.unit, fact.denominator, fact.periodFrom + " to " + fact.periodTo, fact.status.capitalized].joined(separator: " · "))
                                        .font(.caption).foregroundStyle(.tertiary)
                                }
                            }
                            .onTapGesture { }
                            Button("Export facts as CSV", systemImage: "square.and.arrow.up") { exporting = true }
                                .buttonStyle(.glass)
                                .fileExporter(isPresented: $exporting, document: FactCSV(facts: localeOrder), contentType: .commaSeparatedText, defaultFilename: document.id + "-facts") { result in
                                    _ = result
                                }
                        }
                    }
                    Section("Context") {
                        LabeledContent("Source") { sourceLink }
                        LabeledContent("Document status") { Text(document.status.capitalized) }
                        LabeledContent("Ticker") { Text(document.ticker.isEmpty ? "Unlisted" : document.ticker) }
                        if !document.publishedAt.isEmpty { LabeledContent("Published") { Text(document.publishedAt) } }
                    }
                    if !document.summary.isEmpty {
                        Section("Summary") { Text(document.summary).font(.subheadline) }
                    }
                }
            }
            .frame(maxWidth: 620, alignment: .leading)
            .padding(16)
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle(document.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { Button("Export facts", systemImage: "square.and.arrow.up") { exporting = true } }
    }
    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(document.title).font(AtlasDesign.title).accessibilityAddTraits(.isHeader)
            if !document.issuer.isEmpty { Text(document.issuer).font(.title3) }
            Text(document.publishedAt).font(.subheadline).foregroundStyle(.secondary)
            if !document.summary.isEmpty { Text(document.summary).font(.subheadline) }
            if !document.sourceUrl.isEmpty { sourceLink }
        }
    }
    private var sourceLink: some View {
        if let url = documentDeskHTTPSURL(document.sourceUrl) {
            return AnyView(Link("Source document", destination: url))
        } else {
            return AnyView(Text("Source unavailable"))
        }
    }
    private func factName(_ fact: DocumentDeskSnapshot.Fact) -> String {
        fact.metric.replacingOccurrences(of: "_", with: " ").capitalized
    }
    private func factText(_ fact: DocumentDeskSnapshot.Fact) -> String {
        if let value = fact.value, fact.unit.localizedCaseInsensitiveContains("%") {
            return signedPercent(value / 100)
        }
        return kes(fact.value ?? 0)
    }
}

struct FactCSV: FileDocument {
    static var readableContentTypes: [UTType] { [.commaSeparatedText] }
    static var writableContentTypes: [UTType] { [.commaSeparatedText] }
    private var text: String
    private init(text: String) { self.text = text }
    init(facts: [DocumentDeskSnapshot.Fact]) {
        var rows = ["metric,value,unit,denominator,period_from,period_to,status,citation"]
        for fact in facts {
            rows.append([fact.metric, fact.value.map(String.init(describing:)).map { "\"\($0)\"" } ?? "", fact.unit, fact.denominator, fact.periodFrom, fact.periodTo, fact.status, fact.citation].joined(separator: ","))
        }
        text = rows.joined(separator: "\n")
    }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        text = String(decoding: data, as: UTF8.self)
    }
    func write(to url: URL, contentType: UTType) throws -> URL { url }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: Data(text.utf8))
    }
}

struct DocumentDeskComparisonView: View {
    let base: DocumentDeskSnapshot.Document
    let compare: DocumentDeskSnapshot.Document
    @ObservedObject var store: DocumentDeskStore
    @ObservedObject var account: AccountConnection
    @State private var comparisonLoad: DocumentDeskComparisonLoad?
    @State private var comparisonError: String?
    private var comparison: DocumentDeskComparison? { comparisonLoad?.comparison }
    private var comparisonTaskID: String {
        base.id + "|" + compare.id + "|" + (account.connected ? "connected" : "offline") + "|" + account.generation.uuidString
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                masthead
                List {
                    Section("Reason") {
                        if let comparison {
                            if comparison.reasons.isEmpty {
                                Text("The periods, currency, units, evidence states and denominators align.").font(.subheadline)
                            } else {
                                ForEach(comparison.reasons, id: \.self) { reason in
                                    Text(reason).font(.subheadline).foregroundStyle(ZiidiStyle.loss)
                                }
                            }
                            if comparisonLoad?.source == .offlineSnapshot {
                                Text("Offline snapshot comparison; current server data could not be checked.").font(.caption).foregroundStyle(.secondary)
                            }
                        } else if let comparisonError {
                            Text("Live comparison unavailable: " + comparisonError).font(.subheadline).foregroundStyle(ZiidiStyle.loss)
                        } else {
                            ProgressView("Checking comparison…")
                        }
                    }
                    Section("Comparison") {
                        if let comparison, comparison.rows.isEmpty {
                            Text("No comparable facts were found.")
                            ForEach(comparison.reasons, id: \.self) { Text($0).font(.caption) }
                        } else if let comparison {
                            ForEach(comparison.rows) { row in
                                VStack(alignment: .trailing, spacing: 4) {
                                    HStack {
                                        Text(row.metric.replacingOccurrences(of: "_", with: " ").capitalized).fontWeight(.semibold)
                                        Text(row.unit).font(.caption).foregroundStyle(.secondary)
                                    }
                                    if let baseValue = row.base {
                                        Text(comparisonAmount(baseValue, currency: comparison.currency)).font(.headline.monospacedDigit()).financialPrivacyMasked()
                                    } else { Text("Unavailable") }
                                    if let compareValue = row.compare {
                                        Text(comparisonAmount(compareValue, currency: comparison.currency)).font(.headline.monospacedDigit()).financialPrivacyMasked()
                                    } else { Text("Unavailable") }
                                    if let absolute = row.absolute {
                                        Text(comparisonAmount(absolute, currency: comparison.currency, signed: true)).font(.subheadline).monospacedDigit().financialPrivacyMasked()
                                    }
                                    if let pct = row.changePct {
                                        Text(signedPercent(pct / 100)).font(.caption).foregroundStyle(pct >= 0 ? ZiidiStyle.tint : ZiidiStyle.loss)
                                    }
                                    if !row.citation.isEmpty { Text(row.citation).font(.caption).foregroundStyle(.tertiary) }
                                }
                            }
                        } else {
                            Text(comparisonError == nil ? "Waiting for comparison data…" : "No comparison values are shown.")
                        }
                    }
                    Section("Context") {
                        LabeledContent("Base") { Text(base.title + " · " + base.periodFrom + " to " + base.periodTo) }
                        LabeledContent("Compare") { Text(compare.title + " · " + compare.periodFrom + " to " + compare.periodTo) }
                        LabeledContent("Currency") {
                            if let comparison, let currency = comparison.currency, !currency.isEmpty { Text(currency) }
                            else if comparison == nil { Text(comparisonError == nil ? "Checking…" : "Unavailable") }
                            else { Text("Currencies differ") }
                        }
                    }
                }
            }
            .frame(maxWidth: 620, alignment: .leading)
            .padding(16)
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle("Document comparison")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: comparisonTaskID) {
            comparisonLoad = nil
            comparisonError = nil
            do {
                let result = try await store.comparison(base: base, compare: compare)
                guard !Task.isCancelled else { return }
                comparisonLoad = result
            } catch is CancellationError {
                return
            } catch {
                guard !Task.isCancelled else { return }
                comparisonError = error.localizedDescription
            }
        }
    }
    private func comparisonAmount(_ value: Double, currency: String?, signed: Bool = false) -> String {
        guard let currency, !currency.isEmpty else { return "Unavailable" }
        let amount = currency.uppercased() == "KES" ? kes(value) : value.formatted(.currency(code: currency.uppercased()))
        return signed && value >= 0 && !amount.hasPrefix("+") ? "+" + amount : amount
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
    private var headlines: [DocumentDeskSnapshot.BriefingItem] { today?.items ?? [] }
    private var headline: DocumentDeskSnapshot.BriefingItem? { headlines.first }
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
                }
                ForEach(headlines.dropFirst().prefix(1)) { item in
                    Text(item.headline).font(.subheadline.weight(.medium))
                    Text(item.detail).font(.caption).foregroundStyle(.tertiary)
                }
                if headlines.isEmpty {
                    Text(store.snapshot.documents.isEmpty ? "Opening the Document Desk loads the curated sample set." : "The connected document feed is unavailable.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .padding(14)
        }
        .buttonStyle(.glass)
        .accessibilityElement(children: .combine)
        .task(id: account.connected) {
            if account.connected { await store.load(account: account, force: true) }
        }
    }
    private func parsedDate(_ value: String) -> String? {
        guard value.count == 10 else { return nil }
        return value
    }
}
