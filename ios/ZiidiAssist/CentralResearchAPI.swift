/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/CentralResearchAPI.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

private final class ResearchSessionDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum CentralIntelligenceAPI {
    enum Failure: Error { case unavailable, noComparableQuotes }
    private struct ScreenFailure: Decodable { let status: String? }

    static let origin = URL(string: "https://ziidi-central-intelligence.moseskax.workers.dev")!

    static func read(_ path: String, query: [URLQueryItem] = []) async throws -> Data {
        var components = URLComponents(url: origin.appending(path: path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { components.queryItems = query }
        guard let url = components.url else { throw Failure.unavailable }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        let session = URLSession(configuration: configuration, delegate: ResearchSessionDelegate(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: URLRequest(url: url, timeoutInterval: 15))
        guard let http = response as? HTTPURLResponse, http.url == url,
              http.mimeType == "application/json", data.count <= 512_000 else { throw Failure.unavailable }
        if path == "v1/screen", http.statusCode == 503,
           let reason = try? decode(ScreenFailure.self, from: data), reason.status != nil {
            throw Failure.noComparableQuotes
        }
        guard http.statusCode == 200 else { throw Failure.unavailable }
        return data
    }

    static func fetch<T: Decodable>(_ type: T.Type, _ path: String, query: [URLQueryItem] = []) async throws -> T {
        let data = try await read(path, query: query)
        return try decode(type, from: data)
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

enum CentralResearchMediaPolicy {
    // Keep aligned with central-intelligence/sources.mjs publisher imageDomains.
    private static let publisherDomains: [String: [String]] = [
        "Business Daily": ["businessdailyafrica.com", "nation.africa"],
        "The Standard": ["standardmedia.co.ke"],
        "Nation Africa": ["nation.africa"],
        "Capital FM Business": ["capitalfm.co.ke"],
        "The EastAfrican": ["theeastafrican.co.ke", "nation.africa"]
    ]

    static func publisherMediaURL(_ candidate: URL?, publisher: String) -> URL? {
        guard let candidate, candidate.absoluteString.utf16.count <= 2048,
              candidate.scheme?.lowercased() == "https",
              let host = candidate.host?.lowercased(),
              candidate.user == nil, candidate.password == nil,
              candidate.port == nil || candidate.port == 443,
              let domains = publisherDomains[publisher],
              domains.contains(where: { host == $0 || host.hasSuffix("." + $0) }),
              var components = URLComponents(url: candidate, resolvingAgainstBaseURL: false) else { return nil }
        components.port = nil
        components.fragment = nil
        return components.url
    }
}

extension CentralIntelligenceAPI {
    static func canonicalTicker(_ ticker: String) -> String {
        let symbol = ticker.uppercased()
        return symbol == "HFCB" ? "HFCK" : symbol
    }

    struct Feed: Decodable {
        struct Card: Decodable, Identifiable {
            struct Scenario: Decodable {
                let supporting, weakening: String
            }

            let id, kind, title, source, dateBasis, sourceStatus: String
            let detail, ticker: String?
            let url: URL
            let date: Date?
            let imageURL, videoURL, logoURL: URL?
            let scenario: Scenario?
        }

        let version: Int
        let asOf: Date
        let cards: [Card]
    }
}

extension CentralIntelligenceAPI {
    struct Answer: Decodable {
        struct Citation: Decodable, Identifiable {
            let title, source: String
            let url: URL
            let observedAt: Date?
            let dateBasis, evidenceType, sourceStatus, excerpt: String?
            var id: URL { url }
        }

        let status, text: String
        let asOf: Date
        let citations: [Citation]
    }

    static func answer(question: String, ticker: String?) async throws -> Answer {
        struct Input: Encodable { let question: String; let ticker: String? }
        let url = origin.appending(path: "v1/answer")
        var request = URLRequest(url: url, timeoutInterval: 15)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(Input(question: question, ticker: ticker.map(canonicalTicker)))
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        let session = URLSession(configuration: configuration, delegate: ResearchSessionDelegate(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.url == url,
              http.mimeType == "application/json", data.count <= 32_000 else { throw Failure.unavailable }
        return try decode(Answer.self, from: data)
    }
}

extension CentralIntelligenceAPI {
    struct Momentum: Decodable {
        let activeEvents, developingCatalysts, distinctSources, primaryDocuments, recentActivity, recentNews: Int
        let dominantTheme: String?
    }

    struct MarketAnalysis: Decodable {
        struct ActiveStock: Decodable, Identifiable {
            let ticker, issuer, corroboration, summary: String
            let sector: String?
            let momentum: Momentum
            var id: String { ticker }
        }

        struct SectorPulse: Decodable, Identifiable {
            let sector, macroNote: String
            let activeStocks: [String]
            let eventCount, documentCount, newsCount: Int
            var id: String { sector }
        }

        struct MacroTheme: Decodable, Identifiable {
            let source, scope, status, latestTitle: String
            let url: URL
            let observedAt: Date?
            var id: URL { url }
        }

        let checkedAt: Date
        let narrative, quoteStatus: String
        let activeStocks: [ActiveStock]
        let sectorPulse: [SectorPulse]
        let macroThemes: [MacroTheme]
    }

    struct CompanyAnalysis: Decodable {
        struct SectorInfo: Decodable {
            let name, macroNote: String
        }

        struct Driver: Decodable, Identifiable {
            let pillar, headline, detail: String
            let date: Date?
            var id: String { pillar + "|" + headline }
        }

        struct KeyFact: Decodable, Identifiable {
            let fact, context, source, dateBasis: String
            let url: URL
            let date: Date?
            var id: String { fact + "|" + context }
        }

        let checkedAt: Date
        let ticker, issuer, corroboration, summary: String
        let sector: SectorInfo?
        let momentum: Momentum
        let drivers: [Driver]
        let keyFacts: [KeyFact]
        let watchNext: [String]
    }
}
