/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/CentralResearchPanels.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

struct InlineMarketResearch: View {
    var ticker: String? = nil
    var preferred: Set<String> = []
    var revision = 0
    @AppStorage(WidgetWatchlist.watchlistKey) private var savedPins = Data()
    @ObservedObject private var intelligence = IssuerIntelligence.shared
    @State private var following = false
    @State private var response: CentralIntelligenceAPI.Feed?
    @State private var marketAnalysis: CentralIntelligenceAPI.MarketAnalysis?
    @State private var companyAnalysis: CentralIntelligenceAPI.CompanyAnalysis?
    @State private var responseKey: String?
    @State private var unavailable = false
    @State private var showingAll = false
    @State private var selectedSector: String?
    @State private var analysisTicker: String?
    @State private var investigation: MarketInvestigation?
    @Environment(\.privacyMode) private var privacyMode

    private var pins: [String] {
        let saved = (try? JSONDecoder().decode(Set<String>.self, from: savedPins)) ?? []
        let available = Set(intelligence.edition?.logoDirectory?.logos.map(\.ticker) ?? [])
        return Array(Set(saved.map(CentralIntelligenceAPI.canonicalTicker))
            .intersection(available).sorted().prefix(20))
    }

    private var scope: [String] {
        if let ticker { return [CentralIntelligenceAPI.canonicalTicker(ticker)] }
        return following ? pins : []
    }

    private var key: String { (ticker == nil ? "market" : "company") + "|" + scope.joined(separator: ",") }

    private var cards: [CentralIntelligenceAPI.Feed.Card] {
        guard responseKey == key, let response else { return [] }
        guard ticker == nil, !following, !preferred.isEmpty else { return response.cards }
        let symbols = Set(preferred.map(CentralIntelligenceAPI.canonicalTicker))
        return response.cards.filter { $0.ticker.map(symbols.contains) ?? false }
            + response.cards.filter { !($0.ticker.map(symbols.contains) ?? false) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(ticker == nil ? "What to watch" : "Company developments")
                .font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
            if ticker == nil, !pins.isEmpty {
                Toggle("Watchlist only", isOn: $following).font(.subheadline)
            }
            if !privacyMode, responseKey == key {
                Button("Investigate a market question", systemImage: "magnifyingglass") {
                    investigation = MarketInvestigation(ticker: ticker)
                }
                .font(.subheadline)
            }
            if unavailable {
                Text(responseKey == key ? "Couldn’t refresh. Showing the previous update." : "Research is temporarily unavailable.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            if responseKey == key, let response {
                Text("Checked " + response.asOf.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption).foregroundStyle(.secondary)
                if ticker == nil, let marketAnalysis {
                    marketIntelligencePanel(marketAnalysis)
                } else if ticker != nil, let companyAnalysis {
                    companyIntelligencePanel(companyAnalysis)
                }
                if cards.isEmpty {
                    Text("No sourced developments for this selection.").font(.subheadline).foregroundStyle(.secondary)
                }
                ForEach(cards.prefix(showingAll ? 12 : 4)) { card in
                    story(card)
                }
                if cards.count > 4 {
                    Button(showingAll ? "Show fewer updates" : "Show all updates") { showingAll.toggle() }
                }
            } else if !unavailable {
                ProgressView("Checking market research")
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
        .task(id: "\(revision)|\(key)") { await load() }
        .sheet(item: $investigation) { selection in
            MarketEvidenceDetail(selection: selection)
        }
        .sheet(item: Binding(
            get: { analysisTicker.map { MarketInvestigation(ticker: $0) } },
            set: { analysisTicker = $0?.ticker }
        )) { selection in
            if let symbol = selection.ticker {
                TraderAnalysisSheet(ticker: symbol) { questionTicker in
                    analysisTicker = nil
                    investigation = MarketInvestigation(ticker: questionTicker)
                }
            }
        }
    }

    private func story(_ card: CentralIntelligenceAPI.Feed.Card) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            if let image = CentralResearchMediaPolicy.publisherMediaURL(card.imageURL, publisher: card.source) {
                AsyncImage(url: image) { phase in
                    if let artwork = phase.image {
                        artwork.resizable().scaledToFill()
                            .frame(maxWidth: .infinity).frame(height: 112)
                            .clipped().clipShape(.rect(cornerRadius: 12))
                            .accessibilityHidden(true)
                    }
                }
            }
            HStack(alignment: .top, spacing: 8) {
                if let logo = card.logoURL, logo.scheme == "https", logo.host == CentralIntelligenceAPI.origin.host {
                    AsyncImage(url: logo) { phase in
                        if let mark = phase.image {
                            mark.resizable().scaledToFit().frame(width: 24, height: 24).accessibilityHidden(true)
                        }
                    }
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text([card.ticker, card.kind.capitalized].compactMap { $0 }.joined(separator: " · "))
                        .font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    if card.url.scheme == "https" {
                        Link(card.title, destination: card.url).font(.subheadline.weight(.semibold))
                    }
                }
            }
            if let detail = card.detail { Text(detail).font(.footnote) }
            let date = card.date.map { $0.formatted(date: .abbreviated, time: .omitted) }
            Text([card.source, date.map { card.dateBasis.capitalized + " " + $0 },
                  card.sourceStatus == "indexed" ? nil : "Source " + card.sourceStatus]
                .compactMap { $0 }.joined(separator: " · "))
                .font(.caption).foregroundStyle(.secondary)
            if let video = CentralResearchMediaPolicy.publisherMediaURL(card.videoURL, publisher: card.source) {
                Link(destination: video) { Label("Watch source video", systemImage: "play.circle") }.font(.footnote)
            }
            if !privacyMode {
                Button("Review related evidence", systemImage: "doc.text.magnifyingglass") {
                    investigation = MarketInvestigation(ticker: card.ticker ?? ticker,
                                                        topic: card.title, topicURL: card.url)
                }
                .font(.footnote).buttonStyle(.borderless)
            }
            if let scenario = card.scenario {
                DisclosureGroup("What would change the outlook") {
                    Text("Supports · " + scenario.supporting).font(.footnote)
                    Text("Weakens · " + scenario.weakening).font(.footnote)
                }
            }
        }
        .padding(.vertical, 5)
    }

    private func load() async {
        unavailable = false
        let requestedKey = key
        let symbols = scope
        if following && ticker == nil && symbols.isEmpty {
            following = false
            return
        }
        let intent = ticker != nil ? "company" : following ? "following" : "market"
        let scopeQuery = symbols.isEmpty ? [] : [URLQueryItem(name: "tickers", value: symbols.joined(separator: ","))]
        let query = [URLQueryItem(name: "intent", value: intent)] + scopeQuery
        do {
            async let feedFetch = CentralIntelligenceAPI.fetch(CentralIntelligenceAPI.Feed.self, "v1/feed", query: query)
            if let ticker {
                let symbol = CentralIntelligenceAPI.canonicalTicker(ticker)
                async let analysisFetch: CentralIntelligenceAPI.CompanyAnalysis? = try? CentralIntelligenceAPI.fetch(
                    CentralIntelligenceAPI.CompanyAnalysis.self, "v1/analysis/" + symbol)
                let (feed, analysis) = try await (feedFetch, analysisFetch)
                guard feed.version == 1 else { throw CentralIntelligenceAPI.Failure.unavailable }
                if !Task.isCancelled { response = feed; companyAnalysis = analysis; responseKey = requestedKey }
            } else {
                let analysisQuery = symbols.isEmpty ? [] : [URLQueryItem(name: "tickers", value: symbols.joined(separator: ","))]
                async let analysisFetch: CentralIntelligenceAPI.MarketAnalysis? = try? CentralIntelligenceAPI.fetch(
                    CentralIntelligenceAPI.MarketAnalysis.self, "v1/analysis", query: analysisQuery)
                let (feed, analysis) = try await (feedFetch, analysisFetch)
                guard feed.version == 1 else { throw CentralIntelligenceAPI.Failure.unavailable }
                if !Task.isCancelled { response = feed; marketAnalysis = analysis; responseKey = requestedKey }
            }
        } catch {
            if !Task.isCancelled { unavailable = true }
        }
    }

    @ViewBuilder
    private func marketIntelligencePanel(_ analysis: CentralIntelligenceAPI.MarketAnalysis) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(analysis.narrative).font(.footnote)
            if !analysis.sectorPulse.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(analysis.sectorPulse) { sector in
                            let active = selectedSector == sector.sector
                            Button {
                                selectedSector = active ? nil : sector.sector
                            } label: {
                                Text("\(sector.sector) · \(sector.activeStocks.count)")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 10).padding(.vertical, 5)
                                    .background(active ? Color.accentColor.opacity(0.2) : Color.secondary.opacity(0.12), in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
            let visibleStocks = analysis.activeStocks.filter { selectedSector == nil || $0.sector == selectedSector }.prefix(3)
            ForEach(Array(visibleStocks)) { stock in
                Button {
                    analysisTicker = stock.ticker
                } label: {
                    HStack(alignment: .top, spacing: 8) {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(stock.ticker).font(.caption.weight(.bold))
                                Text(corroborationLabel(stock.corroboration))
                                    .font(.caption2).foregroundStyle(.secondary)
                                if let theme = stock.momentum.dominantTheme {
                                    Text("· " + theme.capitalized).font(.caption2).foregroundStyle(.secondary)
                                }
                            }
                            Text(stock.summary).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                        }
                        Spacer(minLength: 4)
                        Image(systemName: "chevron.right").font(.caption2).foregroundStyle(.tertiary)
                    }
                    .padding(10).frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.vertical, 4)
    }

    @ViewBuilder
    private func companyIntelligencePanel(_ analysis: CentralIntelligenceAPI.CompanyAnalysis) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(corroborationLabel(analysis.corroboration))
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 8).padding(.vertical, 3)
                    .background(Color.accentColor.opacity(0.15), in: Capsule())
                if let sector = analysis.sector {
                    Text(sector.name).font(.caption).foregroundStyle(.secondary)
                }
            }
            Text(analysis.summary).font(.footnote)
            if !analysis.keyFacts.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(analysis.keyFacts.prefix(4)) { fact in
                            Text(fact.fact)
                                .font(.caption2.weight(.semibold))
                                .padding(.horizontal, 8).padding(.vertical, 4)
                                .background(Color.secondary.opacity(0.12), in: Capsule())
                        }
                    }
                }
            }
            Button("Open full trader analysis", systemImage: "chart.bar.doc.horizontal") {
                analysisTicker = analysis.ticker
            }
            .font(.footnote.weight(.semibold))
        }
        .padding(12).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 14))
    }

    private func corroborationLabel(_ raw: String) -> String {
        switch raw {
        case "primary-and-reporting": "Primary + reporting"
        case "primary-only": "Primary Filing"
        case "reporting-only": "Reporting Only"
        default: "Limited Coverage"
        }
    }
}

private struct TraderAnalysisSheet: View {
    let ticker: String
    let onInvestigate: (String) -> Void
    @State private var analysis: CentralIntelligenceAPI.CompanyAnalysis?
    @State private var failed = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                if let analysis {
                    Section("Trader Thesis") {
                        Text(analysis.summary).font(.subheadline)
                        if let sector = analysis.sector {
                            Text(sector.name + " · " + sector.macroNote).font(.footnote).foregroundStyle(.secondary)
                        }
                        Button("Investigate a question about " + analysis.ticker, systemImage: "magnifyingglass") {
                            onInvestigate(analysis.ticker)
                        }
                    }
                    if !analysis.drivers.isEmpty {
                        Section("Key Drivers") {
                            ForEach(analysis.drivers) { driver in
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(driver.pillar.uppercased()).font(.caption2.weight(.bold)).foregroundStyle(.secondary)
                                    Text(driver.headline).font(.subheadline.weight(.semibold))
                                    Text(driver.detail).font(.footnote).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    if !analysis.keyFacts.isEmpty {
                        Section("Extracted Facts & Figures") {
                            ForEach(analysis.keyFacts) { fact in
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(fact.fact).font(.subheadline.weight(.semibold))
                                    Link(fact.context, destination: fact.url).font(.footnote)
                                    Text(fact.source + " · " + fact.dateBasis).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    if !analysis.watchNext.isEmpty {
                        Section("What to Watch Next") {
                            ForEach(analysis.watchNext, id: \.self) { item in
                                Text(item).font(.footnote)
                            }
                        }
                    }
                } else if failed {
                    Label("Analysis is temporarily unavailable.", systemImage: "wifi.slash")
                } else {
                    ProgressView("Synthesizing stock analysis")
                }
            }
            .navigationTitle(ticker + " Analysis")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
        }
        .task(id: ticker) {
            do {
                analysis = try await CentralIntelligenceAPI.fetch(CentralIntelligenceAPI.CompanyAnalysis.self, "v1/analysis/" + ticker)
            } catch {
                failed = true
            }
        }
    }
}

private struct MarketInvestigation: Identifiable {
    let id = UUID()
    let ticker: String?
    var topic: String? = nil
    var topicURL: URL? = nil
}

private struct MarketEvidenceDetail: View {
    let selection: MarketInvestigation
    @State private var query = ""
    @State private var result: CentralIntelligenceAPI.Answer?
    @State private var failed = false
    @State private var loading = false
    @State private var request: String?
    @Environment(\.dismiss) private var dismiss
    @Environment(\.privacyMode) private var privacyMode

    var body: some View {
        NavigationStack {
            List {
                if privacyMode {
                    Label("Research is paused in privacy mode.", systemImage: "eye.slash")
                } else {
                    if let topic = selection.topic, let source = selection.topicURL, source.scheme == "https" {
                        Section("Starting evidence") {
                            Link(topic, destination: source)
                        }
                    } else {
                        Section("Find public evidence") {
                            TextField("Company, result or economic release", text: $query, axis: .vertical)
                                .submitLabel(.search).onSubmit(search)
                            Text("Searches public sources. Leave out personal or account information.")
                                .font(.footnote).foregroundStyle(.secondary)
                            Button("Find evidence", action: search).disabled(!canSearch)
                            if looksPrivate {
                                Text("Use Portfolio and Records for private account figures.")
                                    .font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                    }
                    if loading {
                        ProgressView("Checking sources")
                    } else if failed {
                        Label("Evidence is temporarily unavailable.", systemImage: "wifi.slash")
                        if let request {
                            Button("Retry") { Task { await load(request) } }
                        }
                    } else if let result {
                        Section(result.status == "ai-assisted" ? "AI-assisted analysis" : "Evidence summary") {
                            Text(result.text).textSelection(.enabled)
                            Text("Edition " + result.asOf.formatted(date: .abbreviated, time: .shortened))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        if !result.citations.isEmpty {
                            Section("Sources") {
                                ForEach(result.citations) { evidence in
                                    if evidence.url.scheme == "https" {
                                        Link(destination: evidence.url) {
                                            VStack(alignment: .leading, spacing: 4) {
                                                Text(evidence.title)
                                                Text(evidenceLabel(evidence)).font(.caption).foregroundStyle(.secondary)
                                                if let excerpt = evidence.excerpt, !excerpt.isEmpty {
                                                    Text(excerpt).font(.footnote)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Research evidence")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() } }
        }
        .task {
            if let topic = selection.topic { request = topic }
        }
        .task(id: request) {
            if let request { await load(request) }
        }
    }

    private var looksPrivate: Bool {
        query.range(of: #"\b(?:my|our)\s+(?:(?:net|realized|unrealized|investment|portfolio|trading)\s+)?(?:portfolio|holdings|cash|returns?|trades?|cost basis|account|positions?|fees|balance|gains?|loss(?:es)?|allocation|concentration|broker|watchlist)\b"#,
                    options: [.regularExpression, .caseInsensitive]) != nil
    }

    private var canSearch: Bool {
        !loading && !looksPrivate && !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && query.utf16.count <= 1200
    }

    private func search() {
        guard canSearch else { return }
        let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if request == text { Task { await load(text) } }
        else { request = text }
    }

    private func evidenceLabel(_ evidence: CentralIntelligenceAPI.Answer.Citation) -> String {
        let date = evidence.observedAt.map { $0.formatted(date: .abbreviated, time: .omitted) }
        let timing = date.map { (evidence.dateBasis ?? "Date").capitalized + " " + $0 }
        let retained = ["stale", "retained"].contains(evidence.sourceStatus ?? "") ? "Retained source" : nil
        return [evidence.source, evidence.evidenceType?.capitalized, timing, retained].compactMap { $0 }.joined(separator: " · ")
    }

    private func load(_ text: String) async {
        guard !privacyMode else { return }
        loading = true
        failed = false
        defer { if !Task.isCancelled { loading = false } }
        do {
            let answer = try await CentralIntelligenceAPI.answer(question: text, ticker: selection.ticker)
            if !Task.isCancelled { result = answer }
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}

struct PortfolioInsightRows: View {
    enum Context { case today, portfolio, records }
    let data: Dashboard
    let context: Context
    @Environment(\.privacyMode) private var privacyMode

    var body: some View {
        if privacyMode {
            Label("Portfolio insights hidden", systemImage: "eye.slash")
                .foregroundStyle(.secondary)
        } else {
            VStack(alignment: .leading, spacing: 9) {
                if context == .today {
                    Text("Portfolio snapshot").font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
                }
                if data.source == "Synthetic demonstration quotes" {
                    Text("Sample portfolio").font(.caption).foregroundStyle(.secondary)
                }
                switch context {
                case .today: session
                case .portfolio: exposure
                case .records: activity
                }
            }
            .font(.subheadline)
        }
    }

    @ViewBuilder private var session: some View {
        if data.dayChange.count > 0 && data.dayChange.value.isFinite {
            Text("Saved price movement · " + kes(data.dayChange.value)).fontWeight(.semibold)
            Text("\(data.dayChange.count) holdings have comparable observations. " +
                 "\(data.dayChange.excluded.count) holdings are excluded. " +
                 (data.date.map { "Quote session \($0)." } ?? "Quote date unavailable."))
                .font(.footnote).foregroundStyle(.secondary)
        } else {
            Text("No comparable saved price movement yet.").foregroundStyle(.secondary)
        }
    }

    @ViewBuilder private var exposure: some View {
        if let largest = data.rows.filter({ $0.val.isFinite && $0.val > 0 }).max(by: { $0.val < $1.val }),
           data.summary.holdings.isFinite, data.summary.holdings > 0 {
            let share = largest.val / data.summary.holdings
            Text("\(largest.ticker) accounts for \(share.formatted(.percent.precision(.fractionLength(1)))) of share value.")
                .fontWeight(.semibold)
            Text("Denominator is total share value, excluding cash." +
                 (data.rows.contains(where: \.estimated) ? " Includes estimated valuations." : ""))
                .font(.footnote).foregroundStyle(.secondary)
        } else {
            Text("Add holdings to see concentration.").foregroundStyle(.secondary)
        }
    }

    @ViewBuilder private var activity: some View {
        if let latest = data.trades.map(\.date).max() {
            let count = data.trades.filter { $0.date == latest }.count
            Text("\(count) recorded trade\(count == 1 ? "" : "s") on \(latest).")
                .fontWeight(.semibold)
            Text("\(data.trades.count) trades in this portfolio ledger.")
                .font(.footnote).foregroundStyle(.secondary)
        } else {
            Text("There are no recorded trades to summarize.").foregroundStyle(.secondary)
        }
    }
}
