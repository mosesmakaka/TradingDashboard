import AppIntents
import SwiftUI

@MainActor final class PortfolioNavigation: ObservableObject {
    static let shared = PortfolioNavigation()
    @Published var tab = "today"
    @Published var researchTicker: String?
    @Published var replayRequested = false
    @Published var watchlistRequested = false
    func openReplay() {
        tab = "portfolio"
        replayRequested = true
    }
}

struct OpenReplayIntent: AppIntent {
    static var title: LocalizedStringResource = "Compare saved NSE sessions"
    static var openAppWhenRun: Bool { true }

    @MainActor func perform() async throws -> some IntentResult {
        PortfolioNavigation.shared.openReplay()
        return .result()
    }
}

struct PortfolioShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: OpenReplayIntent(), phrases:["Compare saved sessions in \(.applicationName)"],
                    shortTitle:"Portfolio Replay", systemImageName:"chart.xyaxis.line")
    }
}
