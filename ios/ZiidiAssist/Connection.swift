import AuthenticationServices
import SwiftUI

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

    func signIn(using controller: AuthorizationController, email: String?, discover: Bool) async throws {
        struct Challenge: Decodable {
            struct Options: Decodable {
                struct Credential: Decodable { let id: String }
                let challenge, rpId: String
                let allowCredentials: [Credential]?
            }
            let attemptId: String
            let options: Options
        }
        let data = try await request("/auth/login/options", body: discover ? ["discoverable":true] : ["email":email ?? ""])
        let challenge = try JSONDecoder().decode(Challenge.self, from: data)
        guard challenge.options.rpId == Self.host, let bytes = Data(webEncoded: challenge.options.challenge) else { throw AppFailure("Invalid passkey challenge.") }
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: Self.host)
        let assertion = provider.createCredentialAssertionRequest(challenge: bytes)
        assertion.userVerificationPreference = .required
        assertion.allowedCredentials = try (challenge.options.allowCredentials ?? []).map {
            guard let id = Data(webEncoded: $0.id) else { throw AppFailure("Invalid credential descriptor.") }
            return ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: id)
        }
        guard case .passkeyAssertion(let key) = try await controller.performRequest(assertion) else { throw AppFailure("Sign-in was cancelled.") }
        let fields = ["clientDataJSON":key.rawClientDataJSON.webEncoded, "authenticatorData":key.rawAuthenticatorData.webEncoded,
                      "signature":key.signature.webEncoded, "userHandle":key.userID.webEncoded]
        let response: [String:Any] = ["id":key.credentialID.webEncoded, "rawId":key.credentialID.webEncoded,
                                      "type":"public-key", "response":fields, "clientExtensionResults":[:]]
        _ = try await request("/auth/login/verify", body:["attemptId":challenge.attemptId, "response":response])
        connected = true
        personal = nil
        dashboard = nil
        generation = UUID()
        try await reload()
    }
}

private extension Data {
    init?(webEncoded: String) {
        var base = webEncoded.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        base += String(repeating: "=", count: (4 - base.count % 4) % 4)
        self.init(base64Encoded: base)
    }
    var webEncoded: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
