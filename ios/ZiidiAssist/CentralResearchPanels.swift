import SwiftUI

private func publicationStatus(_ status: String) -> String {
    switch status {
    case "indexed", "available": "Current"
    case "retained", "stale": "Last successful index retained"
    case "degraded": "Limited coverage"
    default: "Unavailable"
    }
}

func researchLink(_ title: String, detail: String, url: URL) -> some View {
    Link(destination: url) {
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.subheadline.weight(.semibold))
                Text(detail).font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)
            Image(systemName: "arrow.up.right").font(.caption).accessibilityHidden(true)
        }
        .frame(minHeight: 44, alignment: .leading)
    }
}

struct CentralCompanyEvents: View {
    private enum Filter: String, CaseIterable, Identifiable {
        case all = "", deals = "deal", actions = "corporate action", results = "results"
        var id: Self { self }
        var label: String {
            switch self {
            case .all: "All events"
            case .deals: "Deals"
            case .actions: "Corporate actions"
            case .results: "Results"
            }
        }
    }

    let ticker: String?
    let revision: Int
    @State private var filter: Filter = .all
    @State private var response: CentralIntelligenceAPI.Events?
    @State private var responseFilter: Filter?
    @State private var failed = false
    private var current: CentralIntelligenceAPI.Events? { responseFilter == filter ? response : nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(ticker.map { "\($0) events" } ?? "Company events")
                .font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
            Picker("Event type", selection: $filter) {
                ForEach(Filter.allCases) { Text($0.label).tag($0) }
            }
            .pickerStyle(.menu)
            if failed {
                Label(current == nil ? "Events are unavailable." : "Couldn’t refresh. Showing saved results.",
                      systemImage: "wifi.slash").font(.footnote).foregroundStyle(.secondary)
            }
            if let current {
                Text("Edition " + current.checkedAt.formatted(date: .abbreviated, time: .shortened))
                    .font(.footnote).foregroundStyle(.secondary)
                if current.events.isEmpty {
                    Text("No matching events in this edition.").font(.subheadline).foregroundStyle(.secondary)
                }
                ForEach(current.events) { event in
                    DisclosureGroup {
                        ForEach(event.evidence) { item in
                            if item.url.scheme == "https" {
                                let date = item.date.formatted(date: .abbreviated, time: .omitted)
                                researchLink(item.title, detail: "\(item.source) · \(item.dateBasis.capitalized) \(date) · \(publicationStatus(item.sourceStatus))", url: item.url)
                            }
                        }
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(event.ticker) · \(event.type.capitalized)").font(.caption).foregroundStyle(.secondary)
                            Text(event.headline).font(.subheadline.weight(.semibold))
                            let date = event.lastEvidenceAt.formatted(date: .abbreviated, time: .omitted)
                            let sources = event.sourceCount == 1 ? "1 source" : "\(event.sourceCount) sources"
                            Text(sources + " · " + date + (event.issuerEvidence ? " · Includes issuer evidence" : ""))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        .frame(minHeight: 44, alignment: .leading)
                    }
                }
            } else if !failed {
                ProgressView("Loading events")
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
        .task(id: "\(revision)|\(ticker ?? "")|\(filter.rawValue)") { await load() }
    }

    private func load() async {
        failed = false
        let requestFilter = filter
        var query = [URLQueryItem(name: "limit", value: "15")]
        if let ticker { query.append(.init(name: "ticker", value: CentralIntelligenceAPI.canonicalTicker(ticker))) }
        if requestFilter != .all { query.append(.init(name: "type", value: requestFilter.rawValue)) }
        do {
            let result = try await CentralIntelligenceAPI.fetch(CentralIntelligenceAPI.Events.self, "v1/events", query: query)
            guard !Task.isCancelled else { return }
            response = result
            responseFilter = requestFilter
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}

struct CentralEvidenceSearch: View {
    private enum Filter: String, CaseIterable, Identifiable {
        case all = "", disclosures = "disclosure", news, deals = "deal"
        var id: Self { self }
        var label: String {
            switch self {
            case .all: "All sources"
            case .disclosures: "Disclosures"
            case .news: "News"
            case .deals: "Deals"
            }
        }
    }

    let ticker: String?
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var filter: Filter = .all
    @State private var results: CentralIntelligenceAPI.Search?
    @State private var loading = false
    @State private var failed = false
    @State private var request = 0
    @State private var submittedTerm = ""
    @State private var submittedFilter: Filter = .all
    private var term: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    TextField("Company, topic or headline", text: $text)
                        .submitLabel(.search).onSubmit(submit)
                    Picker("Evidence type", selection: $filter) {
                        ForEach(Filter.allCases) { Text($0.label).tag($0) }
                    }
                    Button("Search", systemImage: "magnifyingglass", action: submit)
                        .disabled(term.utf16.count > 100)
                    if term.utf16.count > 100 {
                        Text("Enter up to 100 characters.").font(.caption).foregroundStyle(.secondary)
                    }
                }
                if loading { ProgressView("Searching research") }
                if failed { Label("Search is unavailable. Try again.", systemImage: "wifi.slash") }
                if let results {
                    Section("\(results.matches) matches") {
                        if results.items.isEmpty { Text("No matching evidence.").foregroundStyle(.secondary) }
                        ForEach(results.items) { item in
                            if item.url.scheme == "https" {
                                let date = item.date.map { $0.formatted(date: .abbreviated, time: .omitted) } ?? "Date unavailable"
                                researchLink(item.title, detail: "\(item.source) · \(item.dateBasis.capitalized) · \(date) · \(publicationStatus(item.sourceStatus))", url: item.url)
                            }
                        }
                        if let offset = results.nextOffset {
                            Button("Show more results") { Task { await load(offset: offset) } }
                                .disabled(loading)
                        }
                    }
                }
            }
            .navigationTitle(ticker.map { "Search \($0) research" } ?? "Search research")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() } }
            .task(id: request) { if request > 0 { await load() } }
        }
    }

    private func submit() {
        guard term.utf16.count <= 100 else { return }
        submittedTerm = term
        submittedFilter = filter
        results = nil
        failed = false
        request += 1
    }

    private func load(offset: Int = 0) async {
        let currentRequest = request
        let currentText = submittedTerm
        let currentFilter = submittedFilter
        if offset > 0, loading { return }
        loading = true
        failed = false
        defer { if currentRequest == request { loading = false } }
        var query = [URLQueryItem(name: "q", value: currentText), URLQueryItem(name: "offset", value: String(offset))]
        if let ticker { query.append(.init(name: "ticker", value: CentralIntelligenceAPI.canonicalTicker(ticker))) }
        if currentFilter != .all { query.append(.init(name: "type", value: currentFilter.rawValue)) }
        do {
            let page = try await CentralIntelligenceAPI.fetch(CentralIntelligenceAPI.Search.self, "v1/search", query: query)
            guard !Task.isCancelled, currentRequest == request else { return }
            if offset == 0 {
                results = page
            } else {
                let previous = results?.items ?? []
                let ids = Set(previous.map(\.id))
                results = .init(matches: page.matches, items: previous + page.items.filter { !ids.contains($0.id) }, nextOffset: page.nextOffset)
            }
        } catch {
            if !Task.isCancelled, currentRequest == request { failed = true }
        }
    }
}

struct CentralSourceStatus: View {
    let revision: Int
    @State private var response: CentralIntelligenceAPI.Status?
    @State private var failed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Research service").font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
            if failed {
                Text(response == nil ? "Service status is unavailable." : "Couldn’t refresh. Showing the last status.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            if let response {
                LabeledContent("Edition", value: publicationStatus(response.status))
                if let quotes = response.quotes {
                    LabeledContent("Comparable symbols", value: quotes.comparableSymbols.formatted())
                }
                if let brief = response.ai {
                    LabeledContent("Briefing", value: brief.status == "ai-assisted" ? "AI-assisted" :
                                    brief.status == "evidence-only" ? "Sourced" : "Unavailable")
                }
                ForEach(response.publisherCoverage ?? []) { feed in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(feed.publisher).font(.subheadline.weight(.semibold))
                        let date = feed.lastSuccessAt?.formatted(date: .abbreviated, time: .shortened)
                        Text([publicationStatus(feed.status), date].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            } else if !failed {
                ProgressView("Checking service")
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
        .task(id: revision) {
            failed = false
            do {
                let status = try await CentralIntelligenceAPI.fetch(CentralIntelligenceAPI.Status.self, "v1/status")
                if !Task.isCancelled { response = status }
            } catch {
                if !Task.isCancelled { failed = true }
            }
        }
    }
}

struct CentralMarketScreener: View {
    private enum Screen: String, CaseIterable, Identifiable {
        case unusual = "unusual moves", gain = "gain above 2%", loss = "loss above 2%"
        var id: Self { self }
    }
    private struct Result: Decodable {
        let quoteDate: String?
        let rows: [AlphaRadarReport.Row]
    }

    let revision: Int
    @State private var filter: Screen = .unusual
    @State private var result: Result?
    @State private var problem: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Market screener").font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
            Picker("Market screen", selection: $filter) {
                ForEach(Screen.allCases) { Text($0.rawValue.capitalized).tag($0) }
            }
            .pickerStyle(.menu)
            if let problem {
                Text(problem).font(.subheadline).foregroundStyle(.secondary)
            } else if let result {
                if let quoteDate = result.quoteDate { LabeledContent("Quote session", value: quoteDate) }
                if result.rows.isEmpty { Text("No matches in this session.").foregroundStyle(.secondary) }
                ForEach(result.rows) { row in
                    LabeledContent(row.ticker, value: signedPercent(row.changePct / 100))
                        .monospacedDigit()
                }
            } else {
                ProgressView("Screening saved quotes")
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
        .task(id: "\(revision)|\(filter.rawValue)") {
            result = nil
            problem = nil
            do {
                let screen = try await CentralIntelligenceAPI.fetch(Result.self, "v1/screen",
                    query: [.init(name: "q", value: filter.rawValue)])
                if !Task.isCancelled { result = screen }
            } catch CentralIntelligenceAPI.Failure.noComparableQuotes {
                if !Task.isCancelled { problem = "Comparable market quotes are unavailable." }
            } catch {
                if !Task.isCancelled { problem = "The market screener is unavailable." }
            }
        }
    }
}
