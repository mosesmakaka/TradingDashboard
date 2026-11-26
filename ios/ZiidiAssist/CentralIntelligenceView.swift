import SwiftUI

enum CentralIntelligenceAPI {
    static let origin = URL(string: "https://ziidi-central-intelligence.moseskax.workers.dev")!

    static func read(_ path: String) async throws -> Data {
        let url = origin.appending(path: path)
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: URLRequest(url: url, timeoutInterval: 15))
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              http.url == url, http.mimeType == "application/json", data.count <= 512_000 else {
            throw AppFailure("Central Intelligence is unavailable.")
        }
        return data
    }

    static func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let value = try decoder.singleValueContainer().decode(String.self)
            if let precise = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(value) { return precise }
            return try Date.ISO8601FormatStyle().parse(value)
        }
        return try decoder.decode(type, from: data)
    }
}

@MainActor
final class IssuerIntelligence: ObservableObject {
    static let shared = IssuerIntelligence()

    struct Edition: Decodable {
        let checkedAt: Date
        let companies: [Company]
        let logoDirectory: LogoDirectory?
        let marketSource: Company?
        let breadth: Breadth?
        let coverage: Coverage?
        let activity: [Activity]?
        let market: Market?
        let brief: Brief?
        let signals: [Signal]?
    }

    struct LogoDirectory: Decodable {
        struct Entry: Decodable {
            let ticker: String
            let url: URL?
        }

        let aliases: [String: String]
        let logos: [Entry]

        func url(for ticker: String) -> URL? {
            let canonical = aliases[ticker] ?? ticker
            return logos.first { $0.ticker == canonical }?.url
        }
    }

    struct Market: Decodable {
        let status: String
        let report: AlphaRadarReport
    }

    struct Media: Decodable {
        let role: String
        let url: URL
        let sourceURL: URL
    }

    struct Brief: Decodable {
        struct Citation: Decodable, Identifiable {
            let id: Int
            let publisher: String
            let url: URL
        }
        struct Point: Decodable {
            let text: String
            let citations: [Citation]
        }
        let status: String
        let generatedAt: Date
        let points: [Point]
    }

    struct Signal: Decodable, Identifiable {
        let title, type, attribution, evidence: String
        let url: URL
        let tickers: [String]
        let observedAt: Date?
        var id: URL { url }
    }

    struct Coverage: Decodable {
        let monitored, indexed, retained, unavailable: Int
    }

    struct Activity: Decodable, Identifiable {
        let ticker, title, category, change: String
        let url: URL
        let observedAt: Date
        var id: String { "\(ticker)|\(url.absoluteString)|\(change)|\(observedAt.timeIntervalSince1970)" }
    }

    struct Company: Decodable, Identifiable {
        let ticker, issuer, status: String
        let sourceURL: URL
        let lastSuccessAt: Date?
        let newDisclosures: Int?
        let documents: [Document]
        let media: [Media]?
        var id: String { ticker }
    }

    struct Document: Decodable, Identifiable {
        let url: URL
        let title, category: String
        let firstIndexedAt: Date?
        var id: URL { url }
    }

    struct Breadth: Decodable {
        let quoteDate, status: String
        let comparableSymbols, rising, falling, unchanged: Int
        let unusual: Int?
        let previousDate: String?
        let observedSymbols, scoredSymbols: Int?
        let quoteSources: [String]?
    }

    @Published private(set) var edition: Edition?
    @Published private(set) var unavailable = false
    @Published private(set) var loading = false

    private var cacheURL: URL? {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
            .appendingPathComponent("ziidi-public-issuer-edition.json")
    }

    func refresh() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        if edition == nil, let cacheURL, let data = try? Data(contentsOf: cacheURL) {
            edition = try? CentralIntelligenceAPI.decode(Edition.self, from: data)
        }
        do {
            let bytes = try await CentralIntelligenceAPI.read("v1/edition")
            let fresh = try CentralIntelligenceAPI.decode(Edition.self, from: bytes)
            if edition.map({ fresh.checkedAt >= $0.checkedAt }) ?? true {
                edition = fresh
                if let cacheURL { try? bytes.write(to: cacheURL, options: .atomic) }
            }
            unavailable = false
        } catch {
            if !Task.isCancelled { unavailable = true }
        }
    }

    func media(for ticker: String, role: String) -> URL? {
        if role == "logo", let url = edition?.logoDirectory?.url(for: ticker.uppercased()),
           url.scheme == "https" {
            return url
        }
        return edition?.companies.first { $0.ticker == ticker }?.media?
            .first { $0.role == role && $0.url.scheme == "https" }?.url
    }

    func disclosureEvidence() -> [[String: String]] {
        guard let edition else { return [] }
        return edition.companies.flatMap { company in
            company.documents.filter { $0.url.scheme == "https" }.prefix(8).map { document in
                [
                    "ticker": company.ticker, "issuer": company.issuer, "title": document.title,
                    "category": document.category, "url": document.url.absoluteString,
                    "indexed": document.firstIndexedAt?.ISO8601Format() ?? "unknown",
                    "lastIndexed": company.lastSuccessAt?.ISO8601Format() ?? "unknown",
                    "status": unavailable ? company.status + ", saved edition" : company.status
                ]
            }
        }
    }
}

struct IssuerResearchPanel: View {
    var ticker: String? = nil
    @ObservedObject private var feed = IssuerIntelligence.shared

    private var company: IssuerIntelligence.Company? {
        feed.edition?.companies.first { $0.ticker == ticker }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label(ticker == nil ? "Market intelligence" : "Issuer disclosures", systemImage: "building.columns")
                .font(AtlasDesign.heading)
                .accessibilityAddTraits(.isHeader)
            if feed.loading && feed.edition == nil {
                ProgressView("Loading research")
            } else if feed.edition == nil || feed.unavailable {
                Text(feed.edition == nil ? "Issuer research is currently unavailable." : "Could not refresh. Showing the last indexed edition.")
                    .font(.footnote).foregroundStyle(.secondary)
            }

            if let checked = feed.edition?.checkedAt, Date().timeIntervalSince(checked) > 172_800 {
                Text("The index has not run in the past 48 hours.").font(.footnote).foregroundStyle(.secondary)
            }

            if let ticker {
                if let company {
                    Link("Open \(company.issuer) investor relations", destination: company.sourceURL)
                    if let checked = company.lastSuccessAt {
                        Text("Indexed " + checked.formatted(date: .abbreviated, time: .omitted))
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    if company.status != "indexed" {
                        Text(company.status == "stale" ? "Showing the last successful index." : "The source could not be indexed.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    if let count = company.newDisclosures, count > 0 {
                        Text("\(count) new links since the previous index.").font(.footnote)
                    }
                    ForEach(company.documents.prefix(5)) { document in
                        Link(destination: document.url) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(document.title).font(.subheadline.weight(.semibold))
                                Text(document.category).font(.caption).foregroundStyle(.secondary)
                            }
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        }
                    }
                } else if feed.edition != nil {
                    Text("Issuer coverage is not available for \(ticker).").font(.footnote).foregroundStyle(.secondary)
                }
            } else if let edition = feed.edition {
                if let breadth = edition.breadth, breadth.comparableSymbols > 0 {
                    LabeledContent("Saved market session", value: breadth.quoteDate)
                    Text("\(breadth.rising) rose · \(breadth.falling) fell · \(breadth.unchanged) unchanged")
                        .font(.headline.monospacedDigit())
                    Text("Across \(breadth.comparableSymbols) instruments with comparable prices from the same source.")
                        .font(.footnote).foregroundStyle(.secondary)
                    if breadth.status == "stale" { Text("Market analysis refresh failed.").font(.footnote) }
                } else {
                    Text("No comparable saved market prices.").font(.footnote).foregroundStyle(.secondary)
                }
                if let count = edition.breadth?.unusual, count > 0 {
                    Text("\(count) unusual moves against their own saved price history.").font(.footnote)
                }
                if let regulator = edition.marketSource {
                    Link(regulator.issuer + " market reports", destination: regulator.sourceURL)
                    ForEach(regulator.documents.prefix(2)) { document in
                        Link(document.title, destination: document.url).font(.subheadline)
                    }
                }
                let covered = edition.companies.filter { !$0.documents.isEmpty }.count
                Text("Disclosures indexed for \(covered) of \(edition.companies.count) monitored issuers.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .ziidiSurface(radius: 20)
        .task { if feed.edition == nil { await feed.refresh() } }
    }
}

struct CentralIntelligenceView: View {
    let report: AlphaRadarReport?
    var ticker: String?
    @State private var selected: ResearchSection
    @ObservedObject private var feed = IssuerIntelligence.shared

    init(report: AlphaRadarReport?, ticker: String? = nil, section: ResearchSection = .market) {
        self.report = report
        self.ticker = ticker
        _selected = State(initialValue: section)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: AtlasDesign.spacing) {
                Picker("Research section", selection: $selected) {
                    ForEach(ResearchSection.allCases) { section in
                        Text(section.title).tag(section)
                    }
                }
                .pickerStyle(.segmented)

                MetalResearchView(section: selected)
                editionStatus
                switch selected {
                case .market:
                    marketStudy
                    researchBrief
                    dealWatch
                case .disclosures: disclosureActivity
                case .sources: sourceCoverage
                }
            }
            .frame(maxWidth: 620, alignment: .leading)
            .padding(AtlasDesign.inset)
            .frame(maxWidth: .infinity)
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle("Central Intelligence")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            Button("Refresh research", systemImage: "arrow.clockwise") {
                Task { await feed.refresh() }
            }
            .disabled(feed.loading)
        }
        .refreshable { await feed.refresh() }
        .task { await feed.refresh() }
    }

    @ViewBuilder private var editionStatus: some View {
        if let edition = feed.edition {
            let age = Date().timeIntervalSince(edition.checkedAt)
            let state = feed.unavailable || age > 172_800 ? "Saved edition" : "Edition checked"
            Label(state + " · " + edition.checkedAt.formatted(date: .abbreviated, time: .shortened),
                  systemImage: state == "Saved edition" ? "clock" : "checkmark.circle")
                .font(.footnote).foregroundStyle(.secondary)
        } else if feed.loading {
            ProgressView("Checking issuer sources")
        } else {
            Label("No issuer edition is available.", systemImage: "wifi.slash")
                .font(.footnote).foregroundStyle(.secondary)
        }
    }

    @ViewBuilder private var researchBrief: some View {
        if let brief = feed.edition?.brief, !brief.points.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                Text(brief.status == "ai-assisted" ? "AI research briefing" : "Sourced research briefing")
                    .font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
                Text(brief.generatedAt.formatted(date: .abbreviated, time: .shortened))
                    .font(.footnote).foregroundStyle(.secondary)
                ForEach(Array(brief.points.enumerated()), id: \.offset) { _, point in
                    Text(point.text).font(.subheadline)
                    ForEach(point.citations) { citation in
                        if citation.url.scheme == "https" {
                            Link(citation.publisher, destination: citation.url).font(.footnote)
                        }
                    }
                }
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
        }
    }

    @ViewBuilder private var dealWatch: some View {
        let deals = (feed.edition?.signals ?? []).filter { $0.type == "deal" && $0.url.scheme == "https" }
        if !deals.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("Deal watch").font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
                ForEach(deals.prefix(6)) { deal in
                    let date = deal.observedAt?.formatted(date: .abbreviated, time: .omitted)
                    evidenceLink(deal.title, detail: [deal.attribution, deal.evidence, date].compactMap { $0 }.joined(separator: " · "), url: deal.url)
                }
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
        }
    }

    private var marketStudy: some View {
        let central = feed.edition?.breadth
        let local = report?.rows ?? []
        return VStack(alignment: .leading, spacing: 12) {
            Text("Market breadth").font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
            if let central, central.comparableSymbols > 0 {
                LabeledContent("Quote session", value: central.quoteDate)
                if let previous = central.previousDate { LabeledContent("Compared with", value: previous) }
                counts(rising: central.rising, falling: central.falling, unchanged: central.unchanged)
                if let observed = central.observedSymbols {
                    Text("\(central.comparableSymbols) of \(observed) symbols have comparable prices.")
                }
                if let scored = central.scoredSymbols {
                    Text("\(central.unusual ?? 0) unusual moves among \(scored) symbols with a usable price baseline.")
                }
                if let sources = central.quoteSources, !sources.isEmpty {
                    Text(sources.joined(separator: " · "))
                }
                if central.status == "stale" { Text("Using the previous market analysis.") }
            } else if !local.isEmpty {
                Label(report?.status == "sample" ? "Sample portfolio quotes" : "Quotes saved in this portfolio", systemImage: "tray")
                if let date = report?.quoteDate { LabeledContent("Quote session", value: date) }
                if let previous = report?.previousDate { LabeledContent("Compared with", value: previous) }
                counts(rising: local.filter { $0.changePct > 0 }.count,
                       falling: local.filter { $0.changePct < 0 }.count,
                       unchanged: local.filter { $0.changePct == 0 }.count)
                Text("\(local.count) comparable instruments in the saved portfolio data.")
            } else {
                Text("Two sessions with comparable prices are required.")
            }
        }
        .font(.subheadline)
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
    }

    private func counts(rising: Int, falling: Int, unchanged: Int) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 16) {
                Label("\(rising) rose", systemImage: "arrow.up.right")
                Label("\(falling) fell", systemImage: "arrow.down.right")
                Label("\(unchanged) unchanged", systemImage: "minus")
            }
            VStack(alignment: .leading, spacing: 8) {
                Label("\(rising) rose", systemImage: "arrow.up.right")
                Label("\(falling) fell", systemImage: "arrow.down.right")
                Label("\(unchanged) unchanged", systemImage: "minus")
            }
        }.font(.subheadline.weight(.semibold).monospacedDigit())
    }

    private var disclosureActivity: some View {
        let events = (feed.edition?.activity ?? []).filter { ticker == nil || $0.ticker == ticker }
        let companies = (feed.edition?.companies ?? []).filter { ticker == nil || $0.ticker == ticker }
        return VStack(alignment: .leading, spacing: 12) {
            Text(ticker.map { $0 + " disclosure changes" } ?? "Recent disclosure changes")
                .font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
            if !events.isEmpty {
                ForEach(events) { event in
                    if event.url.scheme == "https" {
                        evidenceLink(event.title, detail: "\(event.ticker) · \(event.change == "retitled" ? "Title changed" : "Link found") · " +
                            event.observedAt.formatted(date: .abbreviated, time: .omitted), url: event.url)
                    }
                }
            } else {
                Text(companies.contains { !$0.documents.isEmpty }
                     ? "No recent changes. Browse the indexed links below."
                     : "No indexed disclosures are available.")
                    .font(.subheadline).foregroundStyle(.secondary)
                ForEach(companies) { company in
                    ForEach(company.documents.prefix(2)) { document in
                        if document.url.scheme == "https" {
                            evidenceLink(document.title, detail: company.issuer + " · " + document.category, url: document.url)
                        }
                    }
                }
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
    }

    private func evidenceLink(_ title: String, detail: String, url: URL) -> some View {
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

    private var sourceCoverage: some View {
        let companies = feed.edition?.companies ?? []
        let sources = [feed.edition?.marketSource].compactMap { $0 } + companies
        return VStack(alignment: .leading, spacing: 12) {
            Text("Source coverage").font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
            if let coverage = feed.edition?.coverage {
                Text("\(coverage.indexed) current · \(coverage.retained) retained · \(coverage.unavailable) unavailable")
                    .font(.subheadline.weight(.semibold))
                Text("\(coverage.monitored) monitored sources in the last index.").font(.footnote).foregroundStyle(.secondary)
            }
            ForEach(sources) { source in
                if source.sourceURL.scheme == "https" {
                    evidenceLink(source.issuer, detail: sourceDetail(source), url: source.sourceURL)
                }
            }
            if sources.isEmpty { Text("Source status appears after an edition loads.").font(.subheadline) }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
    }

    private func sourceDetail(_ source: IssuerIntelligence.Company) -> String {
        let status = source.status == "indexed" ? "Indexed" : source.status == "stale" ? "Last successful index retained" : "Unavailable"
        guard let date = source.lastSuccessAt else { return status }
        return status + " · " + date.formatted(date: .abbreviated, time: .omitted)
    }
}
