/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/OrderActivity.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import ActivityKit

struct OrderActivity: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        let id, ticker, side, status, updatedAt: String
        let quantity, filled, remaining, reservedMinor, averagePriceMinor, feesMinor: Int
        var finished: Bool { ["filled","cancelled","expired","rejected"].contains(status) }
    }
    let orderID: String
}
