/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/QuoteService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

@MainActor
public final class QuoteService: ObservableObject {

    public static let shared = QuoteService()

    public struct CachedQuote: Codable, Sendable, Equatable {
        public let ticker: String
        public let price: Double
        public let change: Double?
        public let changePct: Double?
        public let asOf: String
        public let source: String
        public let cachedAt: Date

        public init(ticker: String, price: Double, change: Double? = nil, changePct: Double? = nil, asOf: String, source: String, cachedAt: Date = .now) {
            self.ticker = ticker
            self.price = price
            self.change = change
            self.changePct = changePct
            self.asOf = asOf
            self.source = source
            self.cachedAt = cachedAt
        }
    }

    @Published public private(set) var quotes: [String: CachedQuote] = [:]
    @Published public private(set) var isRefreshing = false
    @Published public private(set) var lastRefresh: Date?
    @Published public private(set) var refreshError: String?

    private let network: NetworkService
    private let cacheURL: URL
    private let cacheTTL: TimeInterval = 300
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()
    private var refreshTask: Task<Void, Never>?

    private init() {
        let baseURL = URL(string: "https://nse-portfolio-dashboard.moseskax.workers.dev")!
        self.network = NetworkService(configuration: NetworkService.Configuration(
            baseURL: baseURL,
            defaultTimeout: 20,
            maxRetries: 3,
            baseRetryDelay: 1.0
        ))
        self.cacheURL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("ziidi-quotes-cache.json")
        self.decoder.dateDecodingStrategy = .iso8601
        self.encoder.dateEncodingStrategy = .iso8601
        loadCache()
    }

    public func quote(for ticker: String) -> CachedQuote? {
        quotes[ticker.uppercased()]
    }

    public func allQuotes() -> [CachedQuote] {
        Array(quotes.values).sorted { $0.ticker < $1.ticker }
    }

    public func isStale(_ quote: CachedQuote) -> Bool {
        Date().timeIntervalSince(quote.cachedAt) > cacheTTL
    }

    public func refresh() async {
        guard refreshTask == nil else { return }
        refreshTask = Task {
            defer { refreshTask = nil }
            await performRefresh()
        }
        await refreshTask?.value
    }

    public func refresh(tickers: [String]) async {
        guard !tickers.isEmpty else { return }
        isRefreshing = true
        defer { isRefreshing = false }
        do {
            let data = try await network.postData("/api/quotes/batch", body: ["tickers": tickers.map { $0.uppercased() }])
            struct BatchResponse: Decodable { let quotes: [String: QuoteDTO] }
            let response = try decoder.decode(BatchResponse.self, from: data)
            apply(quotes: response.quotes)
            lastRefresh = .now
            saveCache()
        } catch {
            refreshError = error.localizedDescription
        }
    }

    private func performRefresh() async {
        isRefreshing = true
        defer { isRefreshing = false }
        do {
            let tickers = Array(quotes.keys)
            guard !tickers.isEmpty else {
                lastRefresh = .now
                return
            }
            try await refresh(tickers: tickers)
        } catch {
            refreshError = error.localizedDescription
        }
    }

    private func apply(quotes: [String: QuoteDTO]) {
        for (ticker, dto) in quotes {
            let key = ticker.uppercased()
            let cached = CachedQuote(
                ticker: key,
                price: dto.price,
                change: dto.change,
                changePct: dto.changePct,
                asOf: dto.asOf,
                source: dto.source
            )
            let previous = quotes[key]
            quotes[key] = cached
            if previous?.price != cached.price || previous?.changePct != cached.changePct {
                notify(key: key, quote: cached)
            }
        }
    }

    private func notify(key: String, quote: CachedQuote) {
        for obs in observations[key, default: []] {
            obs.handler(quote)
        }
    }

    private func loadCache() {
        guard let data = try? Data(contentsOf: cacheURL),
              let cached = try? decoder.decode([String: CachedQuote].self, from: data) else { return }
        quotes = cached
    }

    private func saveCache() {
        guard let data = try? encoder.encode(quotes) else { return }
        try? data.write(to: cacheURL, options: .atomic)
    }

    private final class Observation: NSObject {
        let key: String
        let handler: (CachedQuote?) -> Void
        init(key: String, handler: @escaping (CachedQuote?) -> Void) {
            self.key = key
            self.handler = handler
        }
    }

    public func subscribe(to ticker: String, handler: @escaping (CachedQuote?) -> Void) -> NSObject {
        let key = ticker.uppercased()
        let observation = Observation(key: key, handler: handler)
        observations[key, default: []].append(observation)
        handler(quotes[key])
        return observation
    }

    public func unsubscribe(_ token: NSObject) {
        guard let observation = token as? Observation else { return }
        observations[observation.key]?.removeAll { $0 === observation }
    }

    private var observations: [String: [Observation]] = [:]
}

// MARK: - DTO

private struct QuoteDTO: Codable {
    let price: Double
    let change: Double?
    let changePct: Double?
    let asOf: String
    let source: String
}