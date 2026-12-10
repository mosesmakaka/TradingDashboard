/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Security/BiometricAuth.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation
import LocalAuthentication

/// Biometric authentication gate (Face ID / Touch ID / passcode).
/// Use to protect sensitive actions: viewing portfolio values, exporting data,
/// recording trades, or unlocking the app after backgrounding.
@MainActor
public final class BiometricAuth: ObservableObject {

    public static let shared = BiometricAuth()

    @Published public private(set) var biometricType: LABiometryType = .none
    @Published public private(set) var canAuthenticate = false
    @Published public private(set) var isAuthenticated = false

    private let context = LAContext()
    private let reason = "Unlock Ziidi Assist to access your portfolio."

    private init() {
        checkAvailability()
    }

    public func checkAvailability() {
        var error: NSError?
        canAuthenticate = context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error)
        biometricType = context.biometryType
    }

    public func authenticate() async -> Bool {
        guard canAuthenticate else { return false }
        do {
            let success = try await context.evaluatePolicy(
                .deviceOwnerAuthentication,
                localizedReason: reason
            )
            isAuthenticated = success
            return success
        } catch {
            isAuthenticated = false
            return false
        }
    }

    public func biometricTypeString() -> String {
        switch biometricType {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        default: return "Passcode"
        }
    }

    public func reset() {
        isAuthenticated = false
        context.invalidate()
    }
}