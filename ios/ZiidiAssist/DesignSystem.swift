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
