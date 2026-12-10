/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Services/NetworkService.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

@MainActor
public final class NetworkService: Sendable {

    public struct Configuration: Sendable {
        public var baseURL: URL
        public var defaultTimeout: TimeInterval
        public var maxRetries: Int
        public var baseRetryDelay: TimeInterval
        public var circuitBreakerThreshold: Int
        public var circuitBreakerResetInterval: TimeInterval
        public var additionalHeaders: [String: String]

        public init(
            baseURL: URL,
            defaultTimeout: TimeInterval = 30,
            maxRetries: Int = 3,
            baseRetryDelay: TimeInterval = 1.0,
            circuitBreakerThreshold: Int = 5,
            circuitBreakerResetInterval: TimeInterval = 60,
            additionalHeaders: [String: String] = [:]
        ) {
            self.baseURL = baseURL
            self.defaultTimeout = defaultTimeout
            self.maxRetries = maxRetries
            self.baseRetryDelay = baseRetryDelay
            self.circuitBreakerThreshold = circuitBreakerThreshold
            self.circuitBreakerResetInterval = circuitBreakerResetInterval
            self.additionalHeaders = additionalHeaders
        }
    }

    private struct CircuitBreaker: Sendable {
        var consecutiveFailures = 0
        var trippedAt: Date? = nil
    }

    public let configuration: Configuration
    private let session: URLSession
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder
    private let queue = DispatchQueue(label: "ziidi.network", qos: .userInitiated, attributes: .concurrent)
    private var breaker = CircuitBreaker()

    public init(configuration: Configuration) {
        self.configuration = configuration
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = configuration.defaultTimeout
        config.timeoutIntervalForResource = configuration.defaultTimeout * 2
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        self.session = URLSession(configuration: config, delegate: nil, delegateQueue: nil)
        self.decoder = JSONDecoder()
        self.decoder.dateDecodingStrategy = .iso8601
        self.encoder = JSONEncoder()
        self.encoder.dateEncodingStrategy = .iso8601
        self.encoder.keyEncodingStrategy = .convertToSnakeCase
    }

    public func get<T: Decodable>(_ path: String, timeout: TimeInterval? = nil) async throws -> T {
        let data = try await request(method: "GET", path: path, body: nil, timeout: timeout)
        return try decoder.decode(T.self, from: data)
    }

    public func post<T: Encodable, U: Decodable>(_ path: String, body: T, timeout: TimeInterval? = nil) async throws -> U {
        let data = try await request(method: "POST", path: path, body: body, timeout: timeout)
        return try decoder.decode(U.self, from: data)
    }

    public func postData(_ path: String, body: [String: Any]? = nil, timeout: TimeInterval? = nil) async throws -> Data {
        return try await request(method: "POST", path: path, body: body, timeout: timeout)
    }

    public func delete(_ path: String, timeout: TimeInterval? = nil) async throws -> Data {
        return try await request(method: "DELETE", path: path, body: nil, timeout: timeout)
    }

    private func request<T: Encodable>(
        method: String,
        path: String,
        body: T?,
        timeout: TimeInterval?
    ) async throws -> Data {
        if let tripped = breaker.trippedAt,
           Date().timeIntervalSince(tripped) < configuration.circuitBreakerResetInterval {
            throw NetworkError.circuitBreakerTripped
        }

        guard let url = URL(string: path, relativeTo: configuration.baseURL) else {
            throw NetworkError.invalidURL
        }

        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout ?? configuration.defaultTimeout)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        for (key, value) in configuration.additionalHeaders {
            request.setValue(value, forHTTPHeaderField: key)
        }

        if let body {
            request.httpBody = try encoder.encode(body)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        let attemptRequest = { (attempt: Int) async throws -> Data in
            let (data, response) = try await self.session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw NetworkError.invalidResponse
            }
            guard (200..<300).contains(http.statusCode) else {
                let info = try? JSONDecoder().decode([String: String].self, from: data)
                throw NetworkError.serverError(http.statusCode, info?["error"] ?? "Request failed with status \(http.statusCode)")
            }
            return data
        }

        var lastError: Error?
        for attempt in 0...configuration.maxRetries {
            do {
                let data = try await attemptRequest(attempt)
                self.queue.sync { self.breaker = CircuitBreaker() }
                return data
            } catch {
                lastError = error
                if case NetworkError.circuitBreakerTripped = error { throw error }
                if let httpError = error as? NetworkError,
                   case .serverError(let code, _) = httpError,
                   (400..<500).contains(code), code != 429, code != 408 {
                    throw error
                }
                if attempt < configuration.maxRetries {
                    let delay = configuration.baseRetryDelay * pow(2.0, Double(attempt))
                    try await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
                }
            }
        }

        self.queue.async {
            self.breaker.consecutiveFailures += 1
            if self.breaker.consecutiveFailures >= self.configuration.circuitBreakerThreshold {
                self.breaker.trippedAt = Date()
            }
        }
        throw lastError ?? NetworkError.unknown
    }
}

// MARK: - Errors

public enum NetworkError: LocalizedError, Sendable {
    case invalidURL
    case invalidResponse
    case serverError(Int, String)
    case decodingError(String)
    case circuitBreakerTripped
    case unknown

    public var errorDescription: String? {
        switch self {
        case .invalidURL: return "Invalid request URL."
        case .invalidResponse: return "Invalid server response."
        case .serverError(let code, let message): return "Server error (\(code)): \(message)"
        case .decodingError(let message): return "Failed to decode response: \(message)"
        case .circuitBreakerTripped: return "Service temporarily unavailable. Please try again later."
        case .unknown: return "An unknown network error occurred."
        }
    }
}

// MARK: - Convenience encodable wrapper for dictionary bodies

extension [String: Any]: Encodable {
    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(JSONSerialization.isValidJSONObject(self) ? self : [:])
    }
}