/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/CentralIntelligenceView.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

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
    private var refreshTask: Task<Void, Never>?

    private var cacheURL: URL? {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
            .appendingPathComponent("ziidi-public-issuer-edition.json")
    }

    func refresh() async {
        if let refreshTask {
            await refreshTask.value
            return
        }
        let task = Task { await loadEdition() }
        refreshTask = task
        await task.value
    }

    private func loadEdition() async {
        loading = true
        defer {
            loading = false
            refreshTask = nil
        }
        if edition == nil, let cacheURL, let data = try? Data(contentsOf: cacheURL) {
            edition = try? CentralIntelligenceAPI.decode(Edition.self, from: data)
        }
        do {
            let bytes = try await CentralIntelligenceAPI.read("v1/edition", query: [.init(name: "view", value: "iphone")])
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
           url.scheme == "https", url.host == CentralIntelligenceAPI.origin.host {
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
        guard let ticker else { return nil }
        let canonical = CentralIntelligenceAPI.canonicalTicker(ticker)
        return feed.edition?.companies.first { $0.ticker == canonical }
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

            if let checked = feed.edition?.checkedAt, Date().timeIntervalSince(checked) > 43_200 {
                Text("The index has not run in the past 12 hours.").font(.footnote).foregroundStyle(.secondary)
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
