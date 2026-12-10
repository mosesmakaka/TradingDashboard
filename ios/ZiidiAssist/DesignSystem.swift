/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DesignSystem.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

private struct PrivacyModeKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var privacyMode: Bool {
        get { self[PrivacyModeKey.self] }
        set { self[PrivacyModeKey.self] = newValue }
    }
}

private struct FinancialPrivacyMask: ViewModifier {
    let masked: Bool
    @Environment(\.privacyMode) private var privacyMode

    func body(content: Content) -> some View {
        if masked && privacyMode {
            content
                .redacted(reason: .placeholder)
                .accessibilityLabel("Hidden in privacy mode")
        } else {
            content
        }
    }
}

extension View {
    func financialPrivacyMasked(_ masked: Bool = true) -> some View {
        modifier(FinancialPrivacyMask(masked: masked))
    }
}
