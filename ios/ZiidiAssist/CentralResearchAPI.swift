import Foundation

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
        let session = URLSession(configuration: configuration)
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

extension CentralIntelligenceAPI {
    static func canonicalTicker(_ ticker: String) -> String {
        let symbol = ticker.uppercased()
        return symbol == "HFCB" ? "HFCK" : symbol
    }

    struct Events: Decodable {
        struct Event: Decodable, Identifiable {
            struct Evidence: Decodable, Identifiable {
                let title, source, sourceStatus, dateBasis: String
                let url: URL
                let date: Date
                var id: URL { url }
            }
            let ticker, type, headline: String
            let lastEvidenceAt: Date
            let sourceCount: Int
            let issuerEvidence: Bool
            let evidence: [Evidence]
            var id: String { "\(ticker)|\(type)|\(evidence.first?.url.absoluteString ?? headline)" }
        }
        let checkedAt: Date
        let events: [Event]
    }

    struct Search: Decodable {
        struct Item: Decodable, Identifiable {
            let title, source, type, category, dateBasis, sourceStatus: String
            let date: Date?
            let url: URL
            var id: String { "\(type)|\(url.absoluteString)" }
        }
        let matches: Int
        let items: [Item]
        let nextOffset: Int?
    }

    struct Status: Decodable {
        struct Publisher: Decodable, Identifiable {
            let publisher, status: String
            let lastSuccessAt: Date?
            var id: String { publisher }
        }
        struct Quotes: Decodable { let status: String; let comparableSymbols: Int }
        struct Brief: Decodable { let status: String }

        let status: String
        let publisherCoverage: [Publisher]?
        let quotes: Quotes?
        let ai: Brief?
    }
}
