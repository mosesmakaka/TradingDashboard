import SwiftUI

enum NewsSource: String, CaseIterable, Identifiable, Sendable {
    case businessDaily = "Business Daily"
    case standard = "The Standard"
    var id: Self { self }

    var feed: URL {
        switch self {
        case .businessDaily: URL(string: "https://www.businessdailyafrica.com/service/rss/bd/1939132/feed.rss")!
        case .standard: URL(string: "https://www.standardmedia.co.ke/rss/business.php")!
        }
    }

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
    var id: URL { url }

    func matches(_ stock: Dashboard.Instrument) -> Bool {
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

private final class PublisherFeed: NSObject, XMLParserDelegate {
    private let source: NewsSource
    private var fields: [String: String] = [:]
    private var articleImage: URL?
    private var active = false
    private var key = ""
    private(set) var items: [NewsItem] = []

    init(source: NewsSource) { self.source = source }

    func parser(_ parser: XMLParser, didStartElement element: String, namespaceURI: String?,
                qualifiedName: String?, attributes: [String: String]) {
        if element == "item" {
            fields = [:]
            articleImage = nil
            active = true
        }
        key = element
        guard active, articleImage == nil, let location = attributes["url"] else { return }
        let isImage = attributes["type"]?.hasPrefix("image/") == true || attributes["medium"] == "image"
        if element == "media:thumbnail" || element == "media:content" && isImage || element == "enclosure" && isImage {
            articleImage = image(location)
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if active && ["title", "link", "pubDate", "description"].contains(key) {
            fields[key, default: ""] += string
        }
    }

    func parser(_ parser: XMLParser, foundCDATA data: Data) {
        self.parser(parser, foundCharacters: String(decoding: data, as: UTF8.self))
    }

    func parser(_ parser: XMLParser, didEndElement element: String, namespaceURI: String?, qualifiedName: String?) {
        if key == element { key = "" }
        guard element == "item" else { return }
        active = false
        guard let title = fields["title"]?.trimmingCharacters(in: .whitespacesAndNewlines), !title.isEmpty,
              let link = fields["link"]?.trimmingCharacters(in: .whitespacesAndNewlines),
              let url = URL(string: link), source.accepts(url) else { return }
        let date = fields["pubDate"]?.trimmingCharacters(in: .whitespacesAndNewlines)
        let dates = DateFormatter()
        dates.locale = Locale(identifier: "en_US_POSIX")
        dates.dateFormat = "EEE, dd MMM yyyy HH:mm:ss Z"
        items.append(NewsItem(title: title, url: url, date: date.flatMap { dates.date(from: $0) },
                              source: source, imageURL: articleImage ?? descriptionImage()))
    }

    private func descriptionImage() -> URL? {
        guard let html = fields["description"],
              let match = html.range(of: #"(?i)<img\b[^>]*?\s+src\s*=\s*["']https://[^"']+"#, options: .regularExpression),
              let source = html[match].range(of: "https://", options: .caseInsensitive) else { return nil }
        return image(String(html[source.lowerBound..<match.upperBound]).replacingOccurrences(of: "&amp;", with: "&"))
    }

    private func image(_ raw: String) -> URL? {
        guard let url = URL(string: raw), source.accepts(url, image: true) else { return nil }
        return url
    }
}

actor NewsDesk {
    struct Edition: Sendable {
        let articles: [NewsItem]
        let unavailable: [NewsSource]
    }

    static let shared = NewsDesk()
    private var cache: [NewsSource: (Date, [NewsItem])] = [:]

    var cachedHeadlines: [NewsItem] {
        cache.values.flatMap { $0.1 }.sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
    }

    func headlines(force: Bool = false) async -> Edition {
        let needed = NewsSource.allCases.filter { source in
            force || cache[source].map { Date().timeIntervalSince($0.0) >= 900 } ?? true
        }
        let updates = await withTaskGroup(of: (NewsSource, [NewsItem]?).self) { group in
            for source in needed { group.addTask { (source, try? await Self.fetch(source)) } }
            return await group.reduce(into: [(NewsSource, [NewsItem]?)]()) { $0.append($1) }
        }
        var unavailable: [NewsSource] = []
        for (source, items) in updates {
            if let items { cache[source] = (Date(), items) }
            else { unavailable.append(source) }
        }
        var seen = Set<URL>()
        var titles = Set<String>()
        let merged = cache.values.flatMap { $0.1 }.sorted {
            let left = $0.date ?? .distantPast, right = $1.date ?? .distantPast
            return left == right ? $0.url.absoluteString < $1.url.absoluteString : left > right
        }.filter { seen.insert($0.url).inserted && titles.insert($0.title.lowercased()).inserted }
        return Edition(articles: merged, unavailable: unavailable.sorted { $0.rawValue < $1.rawValue })
    }

    private static func fetch(_ source: NewsSource) async throws -> [NewsItem] {
        let (data, response) = try await URLSession.shared.data(for: URLRequest(url: source.feed, timeoutInterval: 12))
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
              let final = http.url, source.accepts(final), data.count <= 3_000_000 else {
            throw AppFailure("Feed unavailable.")
        }
        let feed = PublisherFeed(source: source)
        let parser = XMLParser(data: data)
        parser.shouldResolveExternalEntities = false
        parser.delegate = feed
        guard parser.parse(), !feed.items.isEmpty else { throw AppFailure("Feed unavailable.") }
        return feed.items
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
