/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/MarketNews.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

enum NewsSource: String, CaseIterable, Identifiable, Sendable {
    case businessDaily = "Business Daily"
    case standard = "The Standard"
    var id: Self { self }

    var website: URL {
        switch self {
        case .businessDaily: URL(string: "https://www.businessdailyafrica.com/bd/markets")!
        case .standard: URL(string: "https://www.standardmedia.co.ke/business")!
        }
    }

    func accepts(_ url: URL, image: Bool = false) -> Bool {
        guard url.scheme == "https", let host = url.host?.lowercased() else { return false }
        let domains: [String]
        switch self {
        case .businessDaily: domains = image ? ["businessdailyafrica.com", "nation.africa"] : ["businessdailyafrica.com"]
        case .standard: domains = ["standardmedia.co.ke"]
        }
        return domains.contains { host == $0 || host.hasSuffix("." + $0) }
    }
}

struct NewsItem: Identifiable, Sendable {
    let title: String
    let url: URL
    let date: Date?
    let source: NewsSource
    let imageURL: URL?
    let tickers: [String]?
    var id: URL { url }

    func matches(_ stock: Dashboard.Instrument) -> Bool {
        if let tickers {
            let symbol = CentralIntelligenceAPI.canonicalTicker(stock.ticker)
            return tickers.contains(symbol)
        }
        let aliases = ["KPLC": ["Kenya Power"], "SCOM": ["Safaricom"], "ABSA": ["Absa"], "KPC": ["Kenya Pipeline"], "EQTY": ["Equity Bank", "Equity Group"]]
        let names = (aliases[stock.ticker] ?? []) + [stock.name, stock.ticker].filter { $0.count >= 3 }
        return names.contains { name in
            title.range(of: #"(?i)\b"# + NSRegularExpression.escapedPattern(for: name) + #"\b"#,
                        options: .regularExpression) != nil
        }
    }

    var byline: String {
        [source.rawValue, date?.formatted(date: .abbreviated, time: .omitted)].compactMap { $0 }.joined(separator: " · ")
    }
}

actor NewsDesk {
    struct Edition: Sendable {
        let articles: [NewsItem]
        let unavailable: [NewsSource]
    }

    private struct ResearchNews: Decodable {
        struct Article: Decodable {
            let title, publisher: String
            let url: URL
            let imageURL: URL?
            let publishedAt: Date?
            let tickers: [String]?
        }
        struct Feed: Decodable { let publisher, status: String }
        let articles: [Article]
        let feeds: [Feed]
    }

    static let shared = NewsDesk()
    private var cached: Edition?
    private var fetchedAt: Date?
    var cachedHeadlines: [NewsItem] { cached?.articles ?? [] }

    func headlines(force: Bool = false) async -> Edition {
        if !force, let cached, let fetchedAt, Date().timeIntervalSince(fetchedAt) < 900 { return cached }
        do {
            let data = try await CentralIntelligenceAPI.read("v1/news")
            let result = try CentralIntelligenceAPI.decode(ResearchNews.self, from: data)
            let articles = result.articles.compactMap { item -> NewsItem? in
                guard let publisher = NewsSource(rawValue: item.publisher), publisher.accepts(item.url) else { return nil }
                let image = item.imageURL.flatMap { publisher.accepts($0, image: true) ? $0 : nil }
                return NewsItem(title: item.title, url: item.url, date: item.publishedAt, source: publisher, imageURL: image, tickers: item.tickers)
            }
            let unavailable = result.feeds.filter { $0.status != "indexed" }.compactMap { NewsSource(rawValue: $0.publisher) }
            let edition = Edition(articles: articles, unavailable: unavailable)
            cached = edition
            fetchedAt = Date()
            return edition
        } catch {
            return Edition(articles: cached?.articles ?? [], unavailable: NewsSource.allCases)
        }
    }
}

struct NewsThumbnail: View {
    let article: NewsItem
    var body: some View {
        GeometryReader { area in
            AsyncImage(url: article.imageURL) { phase in
                if let photo = phase.image {
                    photo.resizable().scaledToFill()
                } else {
                    Rectangle()
                        .fill(.teal.opacity(0.13))
                        .overlay { Image(systemName: "newspaper").foregroundStyle(.teal) }
                }
            }
            .frame(width: area.size.width, height: area.size.height)
        }
        .clipped()
        .accessibilityHidden(true)
    }
}

struct NewsRow: View {
    let article: NewsItem
    var body: some View {
        Link(destination: article.url) {
            HStack(alignment: .top, spacing: 12) {
                if article.imageURL != nil {
                    NewsThumbnail(article: article)
                        .frame(width: 70, height: 57)
                        .clipShape(.rect(cornerRadius: 10))
                }
                VStack(alignment: .leading, spacing: 5) {
                    Text(article.title).font(.headline).foregroundStyle(.primary)
                    Text(article.byline).font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}
