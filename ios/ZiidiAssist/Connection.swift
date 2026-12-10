/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Connection.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import ActivityKit
import AuthenticationServices
import SwiftUI
import CryptoKit
import Security

@MainActor final class AccountConnection: ObservableObject {
    static let host = "nse-portfolio-dashboard.moseskax.workers.dev"
    static let origin = "https://" + host
    // Redundant failsafe API host. When the primary dashboard API is unreachable,
    // quote fetches automatically fall over to this mirror so users always receive
    // the latest prices. Point this at the organisation's mirrored dashboard host.
    static let fallbackHost = "nse-portfolio-dashboard-mirror.moseskax.workers.dev"
    static let fallbackOrigin = "https://" + fallbackHost
    private var session = AccountConnection.newSession()
    @Published var dashboard: Dashboard?
    @Published var connected = false
    @Published var notice: String?
    @Published var busy = false
    @Published var generation = UUID()
    @Published private(set) var isFetchingQuotes = false

    @Published private(set) var refreshStatus: String?
    private var refreshingDashboard = false

    @Published private(set) var personal: PersonalLedger?

    func openPersonal(create: Bool = false) throws {
        let stored = try PersonalLedger.read()
        guard let ledger = stored ?? (create ? PersonalLedger() : nil) else { return }
        let model = try ledger.model()
        if stored == nil { try ledger.save() }
        reset()
        personal = ledger
        dashboard = model
    }

    func record(_ entry: PersonalLedger.Entry) throws {
        guard var ledger = personal, !connected else { throw AppFailure("Open your personal portfolio first.") }
        try ledger.append(entry)
        try storePersonal(ledger)
    }

    func storePersonal(_ ledger: PersonalLedger) throws {
        let model = try ledger.model()
        try ledger.save()
        personal = ledger
        dashboard = model
    }

    private static func newSession() -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config)
    }

    func reset() {
        stopQuoteMonitoring()
        let previousActivities = Activity<OrderActivity>.activities
        Task { for activity in previousActivities { await activity.end(nil, dismissalPolicy:.immediate) } }
        SecItemDelete(Self.sessionKey as CFDictionary)
        refreshStatus = nil
        session.invalidateAndCancel()
        session = Self.newSession()
        generation = UUID()
        connected = false
        personal = nil
        dashboard = nil
        notice = nil
        busy = false
    }

    func request(_ path: String, body: [String: Any]? = nil) async throws -> Data {
        try await request(path, host: Self.host, origin: Self.origin, body: body)
    }

    /// Fetches from the primary dashboard API, failing over to the redundant
    /// fallback host when the primary is unreachable.
    func requestWithFallback(_ path: String, body: [String: Any]? = nil) async throws -> Data {
        let wasConnected = connected
        do {
            return try await request(path, host: Self.host, origin: Self.origin, body: body)
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            if wasConnected && !connected { throw error }
            return try await request(path, host: Self.fallbackHost, origin: Self.fallbackOrigin, body: body)
        }
    }

    private func request(_ path: String, host: String, origin: String, body: [String: Any]? = nil) async throws -> Data {
        let stamp = generation
        var request = URLRequest(url: URL(string: origin + path)!)
        if let body {
            request.httpMethod = "POST"
            request.setValue(origin, forHTTPHeaderField: "Origin")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await session.data(for: request)
        guard stamp == generation else { throw CancellationError() }
        guard let http = response as? HTTPURLResponse, http.url?.host == host else { throw AppFailure("Unexpected server response.") }
        if connected && (http.statusCode == 401 || http.url?.path == "/login") {
            reset()
            notice = "Your session expired. Sign in again."
            throw AppFailure("Your session expired.")
        }
        guard (200..<300).contains(http.statusCode), http.mimeType == "application/json" else {
            let info = try? JSONDecoder().decode([String:String].self, from: data)
            throw AppFailure(info?["error"] ?? "Dashboard request failed (\(http.statusCode)).")
        }
        return data
    }

    private var reloadID = UUID()
    nonisolated(unsafe) private var quotePollTask: Task<Void, Never>?
    private var quotePollGeneration = 0
    private static let quotePollInterval: TimeInterval = 30

    func reload() async throws {
        let id = UUID()
        reloadID = id
        let stamp = generation
        async let portfolio = requestWithFallback("/data/portfolio.json")
        async let prices = requestWithFallback("/data/prices.json")
        let pair = try await (portfolio, prices)
        let model = try await Task.detached { try Dashboard.load(pair.0, pair.1) }.value
        guard stamp == generation else { throw CancellationError() }
        guard reloadID == id else { return }
        dashboard = model
    }

    /// Force-fetch the latest market quotes from the dashboard API (primary with
    /// redundant failsafe host), then rebuild the dashboard so every screen shows
    /// the fresh values immediately.
    func fetchLatestQuotes(ignoreRefreshFailure: Bool = false) async throws {
        isFetchingQuotes = true
        defer { isFetchingQuotes = false }
        do {
            _ = try await requestWithFallback("/api/refresh", body: [:])
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            if !ignoreRefreshFailure {
                // Still reload any updated portfolio/prices on the server before surfacing the error.
                try? await reload()
                throw error
            }
        }
        try await reload()
    }

    /// Begins polling the dashboard for fresh quotes on the primary host (with
    /// redundant failsafe) every quotePollInterval seconds while the app is visible
    /// and connected. Polls never overlap an in-flight fetch.
    func startQuoteMonitoring(immediate: Bool = false) {
        stopQuoteMonitoring()
        quotePollGeneration += 1
        let pollGeneration = quotePollGeneration
        quotePollTask = Task {
            if immediate {
                if !Task.isCancelled, quotePollGeneration == pollGeneration, connected, !isFetchingQuotes, !busy {
                    do { try await fetchLatestQuotes(ignoreRefreshFailure: true) }
                    catch { /* Transient failure; the next poll retries. */ }
                }
            }
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: UInt64(Self.quotePollInterval * 1_000_000_000))
                guard !Task.isCancelled,
                      quotePollGeneration == pollGeneration,
                      connected,
                      !isFetchingQuotes,
                      !busy else { continue }
                do { try await fetchLatestQuotes(ignoreRefreshFailure: true) }
                catch { /* Transient failure; the next poll retries. */ }
            }
        }
    }

    func stopQuoteMonitoring() {
        quotePollTask?.cancel()
        quotePollTask = nil
        quotePollGeneration += 1
    }

    deinit {
        quotePollTask?.cancel()
    }

    private static let sessionKey: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.ziidiassist.portfolio.session",
        kSecAttrAccount as String: host
    ]
    private static let cookieName = "__Host-admin_session"

    func restoreSession() async -> Bool {
        var query = Self.sessionKey
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status != errSecInteractionNotAllowed else {
            notice = "Unlock your iPhone to resume your account."
            return true
        }
        guard status == errSecSuccess, let bytes = item as? Data,
              let record = try? JSONDecoder().decode(SavedSession.self, from: bytes),
              record.expires > Date(), let cookie = record.cookie else {
            SecItemDelete(Self.sessionKey as CFDictionary)
            return false
        }
        session.configuration.httpCookieStorage?.setCookie(cookie)
        connected = true
        do { try await reload() } catch {
            if connected { notice = "Could not reach your account. Try refreshing." }
        }
        return connected
    }

    func refreshDashboard() async {
        guard connected, !refreshingDashboard else { return }
        refreshingDashboard = true
        let stamp = generation
        defer { refreshingDashboard = false }
        refreshStatus = "Refreshing…"
        do {
            let bytes = try await request("/api/refresh", body: [:])
            let response = try JSONDecoder().decode(QuoteRefreshResponse.self, from: bytes)
            try await reload()
            guard stamp == generation else { return }
            if let date = dashboard?.date {
                refreshStatus = (response.report?.cacheHit == true ? "Provider cache · " : "Latest saved session · ") + date
            } else {
                refreshStatus = "No dated quote available"
            }
        } catch {
            guard stamp == generation else { return }
            try? await reload()
            guard stamp == generation else { return }
            refreshStatus = "Quote refresh unavailable. Showing saved data."
        }
    }

    private struct QuoteRefreshResponse: Decodable {
        struct Report: Decodable { let cacheHit: Bool? }
        let report: Report?
    }

    private struct SavedSession: Codable {
        let token: String
        let expires: Date

        @MainActor var cookie: HTTPCookie? {
            guard token.range(of: #"^[A-Za-z0-9_-]{43}$"#, options: .regularExpression) != nil else { return nil }
            return HTTPCookie(properties: [
                .name: AccountConnection.cookieName, .value: token,
                .originURL: AccountConnection.origin, .domain: AccountConnection.host,
                .path: "/", .secure: "TRUE", .expires: expires
            ])
        }
    }

    func signIn(using browser: WebAuthenticationSession) async throws {
        func nonce() throws -> String {
            var bytes = [UInt8](repeating: 0, count: 32)
            guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
                throw AppFailure("Could not start a secure sign-in. Try again.")
            }
            return Data(bytes).webEncoded
        }
        let stamp = generation
        let verifier = try nonce()
        let state = try nonce()
        let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).webEncoded
        var start = URLComponents(string: Self.origin + "/auth/mobile/authorize")!
        start.queryItems = [.init(name: "state", value: state), .init(name: "challenge", value: challenge)]
        let scheme = "com.ziidiassist.portfolio"
        let result = try await browser.authenticate(using: start.url!, callbackURLScheme: scheme)
        let callback = URLComponents(url: result, resolvingAgainstBaseURL: false)
        let query = callback?.queryItems ?? []
        guard stamp == generation, callback?.scheme == scheme, callback?.host == "auth", callback?.path == "/finish",
              query.filter({ $0.name == "state" }).map(\.value) == [state],
              let code = query.first(where: { $0.name == "code" })?.value, code.count == 43 else {
            throw AppFailure("Sign-in could not be confirmed. Try again.")
        }
        _ = try await request("/auth/mobile/exchange", body: ["code": code, "verifier": verifier])
        guard let cookie = session.configuration.httpCookieStorage?.cookies(for: URL(string: Self.origin)!)?
            .first(where: { $0.name == Self.cookieName && $0.isSecure }), let expires = cookie.expiresDate else {
            throw AppFailure("The server did not establish an account session.")
        }
        let record = SavedSession(token: cookie.value, expires: expires)
        let bytes = try JSONEncoder().encode(record)
        let updated = SecItemUpdate(Self.sessionKey as CFDictionary, [kSecValueData as String: bytes] as CFDictionary)
        if updated == errSecItemNotFound {
            var item = Self.sessionKey
            item[kSecValueData as String] = bytes
            item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            if SecItemAdd(item as CFDictionary, nil) != errSecSuccess {
                notice = "Signed in for this session. This iPhone could not remember the account."
            }
        } else if updated != errSecSuccess {
            notice = "Signed in for this session. This iPhone could not remember the account."
        }
        for previous in Activity<OrderActivity>.activities { await previous.end(nil, dismissalPolicy:.immediate) }
        connected = true
        personal = nil
        dashboard = nil
        generation = UUID()
        try await reload()
    }
}

private extension Data {
    var webEncoded: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
