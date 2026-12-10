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

@MainActor final class AccountConnection: ObservableObject {
    static let host = "nse-portfolio-dashboard.moseskax.workers.dev"
    static let origin = "https://" + host
    private var session = AccountConnection.newSession()
    @Published var dashboard: Dashboard?
    @Published var connected = false
    @Published var notice: String?
    @Published var busy = false
    @Published var generation = UUID()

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
        let previousActivities = Activity<OrderActivity>.activities
        Task { for activity in previousActivities { await activity.end(nil, dismissalPolicy:.immediate) } }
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
        let stamp = generation
        var request = URLRequest(url: URL(string: Self.origin + path)!)
        if let body {
            request.httpMethod = "POST"
            request.setValue(Self.origin, forHTTPHeaderField: "Origin")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await session.data(for: request)
        guard stamp == generation else { throw CancellationError() }
        guard let http = response as? HTTPURLResponse, http.url?.host == Self.host else { throw AppFailure("Unexpected server response.") }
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

    func reload() async throws {
        let id = UUID()
        reloadID = id
        let stamp = generation
        async let portfolio = request("/data/portfolio.json")
        async let prices = request("/data/prices.json")
        let pair = try await (portfolio, prices)
        let model = try await Task.detached { try Dashboard.load(pair.0, pair.1) }.value
        guard stamp == generation else { throw CancellationError() }
        guard reloadID == id else { return }
        dashboard = model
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
        let result = try await browser.authenticate(using: start.url!, callbackURLScheme: scheme, preferredBrowserSession: .ephemeral)
        let callback = URLComponents(url: result, resolvingAgainstBaseURL: false)
        let query = callback?.queryItems ?? []
        guard stamp == generation, callback?.scheme == scheme, callback?.host == "auth", callback?.path == "/finish",
              query.filter({ $0.name == "state" }).map(\.value) == [state],
              let code = query.first(where: { $0.name == "code" })?.value, code.count == 43 else {
            throw AppFailure("Sign-in could not be confirmed. Try again.")
        }
        _ = try await request("/auth/mobile/exchange", body: ["code": code, "verifier": verifier])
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
