/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/PortfolioShortcuts.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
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
