/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/ResearchLabShell.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation
import SwiftUI

private enum ResearchShellRoutes {
    static let researchEditionPath = "/api/v1/research-edition"
    static let researchLibraryPath = "/api/v1/research/library"
    static let documentSearchPath = "/api/v1/search/documents"
}

private struct ResearchSearchRequestKey: Equatable {
    let accountGeneration: UUID
    let query: String
    let status: String
    let type: String
    let source: String
    let fromDate: String
    let toDate: String
}

/// Additive App Store-style Research Lab shell. Existing ResearchLab remains intact
/// and is included as one library node; DocumentDeskStore output is consumed read-only.
struct ResearchLabShell: View {
    @ObservedObject var account: AccountConnection
    @StateObject private var documentDeskStore = DocumentDeskStore()
    @State private var edition: ResearchEdition?
    @State private var featured: [FeaturedCard] = []
    @State private var tools: [ResearchTool] = []
    @State private var searchResults: [SearchResult] = []
    @State private var query = ""
    @State private var statusFilter = "All"
    @State private var typeFilter = "All"
    @State private var sourceFilter = ""
    @State private var fromDate = ""
    @State private var toDate = ""
    @State private var loading = false
    @State private var failure: String?
    @State private var searchFailure: String?
    @State private var searchLoading = false
    @State private var searchRequestID = UUID()
    @Environment(\.privacyMode) private var privacyMode

    private let localResearchLab = ResearchTool(id: "research-lab", title: "Research Lab", subtitle: "Open the existing Alpha research and market-overview experience.", icon: "books.vertical", status: "Available · existing view", kind: "library", route: "ResearchLab", readOnly: true, noTradeAdvice: true, noPredictions: true, noUrgencyCues: true, noCelebrations: true)

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let edition { ResearchEditionCard(edition: edition).padding(.horizontal, 16) }
                else { ContentUnavailableView("Research edition unavailable", systemImage: "doc.text.magnifyingglass", description: Text("No dated source-cited edition is available.")).padding(.horizontal, 16) }

                VStack(alignment: .leading, spacing: 8) {
                    Text("Featured").font(.title2.weight(.semibold)).padding(.horizontal, 16)
                    if featured.isEmpty { Text("No featured evidence is available.").font(.subheadline).foregroundStyle(.secondary).padding(.horizontal, 16) }
                    else { FeaturedCarousel(cards: featured) }
                }

                VStack(alignment: .leading, spacing: 10) {
                    Text("Library").font(.title2.weight(.semibold)).padding(.horizontal, 16)
                    ResearchLibraryGrid(tools: libraryTools) { ResearchLab(account: account, initialTicker: nil) }
                }

                searchAndFilters
                results

                if let failure { Text(failure).font(.footnote).foregroundStyle(.secondary).padding(.horizontal, 16).accessibilityLabel(failure) }
                Text("Read-only research. Evidence and freshness are shown; no trade advice, predictions, urgency, or celebration.").font(.footnote).foregroundStyle(.secondary).padding(.horizontal, 16)
            }.padding(.vertical, 16)
        }.background(ZiidiStyle.canvas.ignoresSafeArea()).navigationTitle("Research Lab").searchable(text: $query, prompt: "Search documents, issuers, summaries").task(id: account.generation) { await load() }.refreshable { await load(); await loadSearch() }.task(id: searchRequestKey) { await scheduleSearch() }
    }

    private var libraryTools: [ResearchTool] { tools.contains(where: { $0.id == "research-lab" }) ? tools : tools + [localResearchLab] }
    private var searchRequestKey: ResearchSearchRequestKey {
        ResearchSearchRequestKey(accountGeneration: account.generation, query: query, status: statusFilter, type: typeFilter, source: sourceFilter, fromDate: fromDate, toDate: toDate)
    }

    private var searchDateFilterError: String? {
        guard validSearchDate(fromDate), validSearchDate(toDate) else { return "Enter dates as YYYY-MM-DD using a valid calendar date." }
        guard fromDate.isEmpty || toDate.isEmpty || fromDate <= toDate else { return "From date must be on or before to date." }
        return nil
    }

    private func validSearchDate(_ value: String) -> Bool {
        guard !value.isEmpty else { return true }
        guard value.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return false }
        let formatter = DateFormatter(); formatter.locale = Locale(identifier: "en_US_POSIX"); formatter.calendar = Calendar(identifier: .gregorian); formatter.timeZone = TimeZone(secondsFromGMT: 0); formatter.dateFormat = "yyyy-MM-dd"; formatter.isLenient = false
        guard let date = formatter.date(from: value) else { return false }
        return formatter.string(from: date) == value
    }

    @MainActor private func scheduleSearch() async {
        let requestID = UUID(); searchRequestID = requestID
        if searchDateFilterError != nil { searchResults = []; searchFailure = nil; searchLoading = false; return }
        guard account.connected, !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            await loadSearch(requestID: requestID)
            return
        }
        searchResults = []; searchFailure = nil; searchLoading = true
        do { try await Task.sleep(nanoseconds: 250_000_000) }
        catch { if searchRequestID == requestID { searchLoading = false }; return }
        guard !Task.isCancelled, searchRequestID == requestID else { return }
        await loadSearch(requestID: requestID)
    }

    private var searchAndFilters: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Filters").font(.headline).padding(.horizontal, 16)
            Picker("Status", selection: $statusFilter) { ForEach(["All", "sample", "missing", "estimated", "stale", "curated"], id: \.self) { Text($0.capitalized).tag($0) } }.pickerStyle(.menu).padding(.horizontal, 16)
            Picker("Type", selection: $typeFilter) { ForEach(typeOptions, id: \.self) { Text($0).tag($0) } }.pickerStyle(.menu).padding(.horizontal, 16)
            TextField("Source", text: $sourceFilter).textFieldStyle(.roundedBorder).padding(.horizontal, 16).accessibilityLabel("Filter by source")
            HStack { TextField("From date", text: $fromDate).textFieldStyle(.roundedBorder).accessibilityLabel("From date"); TextField("To date", text: $toDate).textFieldStyle(.roundedBorder).accessibilityLabel("To date") }.padding(.horizontal, 16)
            if let searchDateFilterError { Text(searchDateFilterError).font(.footnote).foregroundStyle(.secondary).padding(.horizontal, 16) }
            if !sourceOptions.isEmpty { Text("Sources: " + sourceOptions.joined(separator: ", ")).font(.caption).foregroundStyle(.secondary).padding(.horizontal, 16) }
        }
    }

    private var results: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Search results").font(.headline).padding(.horizontal, 16)
            if searchLoading { Text("Searching evidence…").foregroundStyle(.secondary).padding(.horizontal, 16) }
            else if let searchFailure {
                VStack(alignment: .leading, spacing: 6) {
                    Text(searchFailure).font(.subheadline).foregroundStyle(.secondary)
                    Button("Try search again") { Task { await loadSearch() } }.disabled(searchLoading)
                }.padding(.horizontal, 16)
            }
            else if searchDateFilterError == nil && filteredResults.isEmpty { Text("No dated evidence matches these filters.").foregroundStyle(.secondary).padding(.horizontal, 16) }
            ForEach(filteredResults) { result in ResearchDocumentResultRow(result: result).padding(.horizontal, 16) }
        }
    }

    private var typeOptions: [String] { ["All"] + Set(allResults.map { $0.metadata.sourceType }.filter { !$0.isEmpty }).sorted() }
    private var sourceOptions: [String] { Set(allResults.compactMap { $0.metadata.sourceKey ?? $0.metadata.sourceUrl }.filter { !$0.isEmpty }).sorted() }
    private var allResults: [SearchResult] { searchResults + documentDeskResults }
    private var filteredResults: [SearchResult] {
        guard searchDateFilterError == nil else { return [] }
        allResults.filter { result in
            let metadata = result.metadata; let source = [metadata.sourceKey, metadata.sourceType, metadata.sourceUrl, metadata.title].compactMap { $0 }.joined(separator: " "); let date = metadata.publishedAt ?? metadata.periodTo ?? metadata.periodFrom ?? ""
            if !query.isEmpty { let q = query.lowercased(); if !(metadata.title.lowercased().contains(q) || result.snippet.lowercased().contains(q) || source.lowercased().contains(q)) { return false } }
            if statusFilter != "All" && metadata.status.lowercased() != statusFilter.lowercased() { return false }; if typeFilter != "All" && metadata.sourceType.lowercased() != typeFilter.lowercased() { return false }; if !sourceFilter.isEmpty && !source.lowercased().contains(sourceFilter.lowercased()) { return false }; if !fromDate.isEmpty && (date.isEmpty || date < fromDate) { return false }; if !toDate.isEmpty && (date.isEmpty || date > toDate) { return false }; return true
        }
    }

    private var documentDeskResults: [SearchResult] { documentDeskStore.snapshot.documents.map(searchResult(from:)) }

    @MainActor private func load() async {
        guard !loading else { return }; loading = true; defer { loading = false }
        await documentDeskStore.load(account: account, force: true)
        guard account.connected else { failure = nil; return }
        do {
            async let editionData = account.request(ResearchShellRoutes.researchEditionPath)
            async let libraryData = account.request(ResearchShellRoutes.researchLibraryPath)
            let editionResponse = try JSONDecoder().decode(ResearchEditionResponse.self, from: await editionData)
            let libraryResponse = try JSONDecoder().decode(ResearchLibraryResponse.self, from: await libraryData)
            edition = editionResponse.hero; featured = editionResponse.featured; tools = libraryResponse.tools; failure = nil
        } catch { if !Task.isCancelled { failure = "Research shell could not refresh; showing available local evidence." } }
    }

    @MainActor private func loadSearch(requestID suppliedRequestID: UUID? = nil) async {
        guard account.connected, !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { searchRequestID = UUID(); searchResults = []; searchFailure = nil; searchLoading = false; return }
        guard searchDateFilterError == nil else { searchResults = []; searchFailure = nil; searchLoading = false; return }
        let requestID = suppliedRequestID ?? UUID(); searchRequestID = requestID
        searchResults = []; searchFailure = nil; searchLoading = true; defer { if searchRequestID == requestID { searchLoading = false } }
        var components = URLComponents(); components.scheme = "http"; components.host = "localhost"; components.path = ResearchShellRoutes.documentSearchPath; components.queryItems = [URLQueryItem(name: "q", value: query), URLQueryItem(name: "status", value: statusFilter == "All" ? nil : statusFilter), URLQueryItem(name: "type", value: typeFilter == "All" ? nil : typeFilter), URLQueryItem(name: "source", value: sourceFilter.isEmpty ? nil : sourceFilter), URLQueryItem(name: "from", value: fromDate.isEmpty ? nil : fromDate), URLQueryItem(name: "to", value: toDate.isEmpty ? nil : toDate), URLQueryItem(name: "limit", value: "50")]
        guard let encodedQuery = components.percentEncodedQuery else { searchResults = []; searchFailure = "Search could not be prepared. Try again."; return }
        do {
            let data = try await account.request(ResearchShellRoutes.documentSearchPath + "?" + encodedQuery)
            let decoded = try JSONDecoder().decode([SearchResult].self, from: data)
            guard !Task.isCancelled, searchRequestID == requestID else { return }
            searchResults = decoded; searchFailure = nil
        } catch {
            guard !Task.isCancelled, searchRequestID == requestID else { return }
            searchResults = []; searchFailure = "Document search is unavailable. Matching saved library evidence may still appear below. Check your connection and try again."
        }
    }

    private func searchResult(from document: DocumentDeskSnapshot.Document) -> SearchResult {
        let attribution = researchSourceAttribution(sourceKey: document.sourceKey, sources: documentDeskStore.snapshot.sources)
        let metadata = ResearchDocumentMetadata(documentId: document.id, userId: nil, sourceType: document.type, title: document.title, publishedAt: document.publishedAt.isEmpty ? nil : document.publishedAt, periodFrom: document.periodFrom.isEmpty ? nil : document.periodFrom, periodTo: document.periodTo.isEmpty ? nil : document.periodTo, currency: document.currency.isEmpty ? nil : document.currency, unit: document.unit.isEmpty ? nil : document.unit, denominator: document.denominator.isEmpty ? nil : document.denominator, status: document.status.isEmpty || document.status == "unavailable" ? "missing" : document.status, sourceUrl: document.sourceUrl.isEmpty ? nil : document.sourceUrl, authority: attribution.authority, licenseStatus: attribution.licenseStatus, chunkId: "document", page: nil, sectionTitle: nil, anchor: nil, citation: document.citation, sourceKey: document.sourceKey, ingestedAt: nil, contentHash: nil, snippet: document.summary, embeddingModel: nil, extractionStatus: nil, needsOcr: false, metadataLink: ResearchMetadataLink(documentId: document.id, metadataTable: "investor_documents", factsTable: "document_facts"))
        let provenance = SearchProvenance(sourceUrl: metadata.sourceUrl, publishedAt: metadata.publishedAt, periodFrom: metadata.periodFrom, periodTo: metadata.periodTo, authority: attribution.authority, licenseStatus: attribution.licenseStatus, sourceType: metadata.sourceType, status: metadata.status, currency: metadata.currency, unit: metadata.unit, denominator: metadata.denominator, chunkId: "document", page: nil, sectionTitle: nil, ingestedAt: nil, contentHash: nil)
        return SearchResult(documentId: document.id, score: 0, snippet: document.summary, metadata: metadata, provenance: provenance, readOnly: true, noTradeAdvice: true)
    }
}

struct ResearchDocumentResultRow: View {
    let result: SearchResult
    @Environment(\.privacyMode) private var privacyMode

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(result.metadata.title).font(.headline).fixedSize(horizontal: false, vertical: true)
            if !privacyMode && !result.snippet.isEmpty { Text(result.snippet).font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true).financialPrivacyMasked() }
            else if privacyMode { Text("Evidence hidden in privacy mode").font(.subheadline).foregroundStyle(.secondary) }
            HStack { Label(statusText(result.metadata.status), systemImage: statusSymbol(result.metadata.status)).font(.caption.weight(.semibold)); Spacer(); Text(result.metadata.sourceType).font(.caption).foregroundStyle(.secondary) }
            if let dateSummary {
                Text(dateSummary).font(.caption).foregroundStyle(.secondary).financialPrivacyMasked()
            }
            let financial = [result.metadata.currency, result.metadata.unit, result.metadata.denominator].compactMap { $0 }.joined(separator: " · "); if !financial.isEmpty { Text(financial).font(.caption).foregroundStyle(.secondary).financialPrivacyMasked() }
            Text(sourceSummary).font(.caption).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if let citation = result.metadata.citation, !citation.isEmpty { Text(citation).font(.caption).foregroundStyle(.tertiary) }
        }.padding(12).background(ZiidiStyle.paper).clipShape(RoundedRectangle(cornerRadius: 12)).accessibilityElement(children: .combine).accessibilityLabel(accessibilityText)
    }

    private var sourceSummary: String {
        let metadata = result.metadata
        let source = metadata.sourceUrl ?? metadata.sourceKey ?? "not recorded"
        let license = metadata.licenseStatus ?? "unknown"
        let authority = metadata.authority ?? "not recorded"
        return "Source: \(source) · License: \(license) · Authority: \(authority)"
    }

    private var dateSummary: String? {
        let metadata = result.metadata
        guard metadata.publishedAt != nil || metadata.periodFrom != nil || metadata.periodTo != nil else { return nil }
        let published = metadata.publishedAt ?? "unknown"
        let from = metadata.periodFrom ?? "unknown"
        let to = metadata.periodTo ?? "unknown"
        return "Published \(published) · Period \(from) – \(to)"
    }

    private var accessibilityText: String {
        var parts = [result.metadata.title, statusText(result.metadata.status), "Source \(result.metadata.sourceUrl ?? result.metadata.sourceKey ?? "not recorded")", "License \(result.metadata.licenseStatus ?? "unknown")"]
        if !privacyMode { parts.append(result.snippet); if let publishedAt = result.metadata.publishedAt { parts.append("Published \(publishedAt)") }; if let unit = result.metadata.unit { parts.append("Unit \(unit)") }; if let denominator = result.metadata.denominator { parts.append("Denominator \(denominator)") }; if let currency = result.metadata.currency { parts.append("Currency \(currency)") } } else { parts.append("Evidence hidden in privacy mode") }
        return parts.filter { !$0.isEmpty }.joined(separator: ". ")
    }
}
