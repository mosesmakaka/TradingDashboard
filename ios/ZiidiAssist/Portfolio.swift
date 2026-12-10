/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Portfolio.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

struct Session: Identifiable {
    let day: Int
    let cash: Int
    let priceA: Int
    let priceB: Int
    let priceBDay: Int
    var id: Int { day }
    var dateLabel: String { "\(day) Nov" }
    // Whole KSh and fixed quantities belong to this synthetic example only.
    var holdingA: Int { 1000 * priceA }
    var holdingB: Int { 500 * priceB }
    var total: Int { cash + holdingA + holdingB }

    static let example = [
        Session(day: 16, cash: 10000, priceA: 40, priceB: 100, priceBDay: 16),
        Session(day: 17, cash: 10000, priceA: 41, priceB: 100, priceBDay: 17),
        Session(day: 18, cash: 20000, priceA: 41, priceB: 100, priceBDay: 17),
        Session(day: 19, cash: 20000, priceA: 43, priceB: 99, priceBDay: 19),
        Session(day: 20, cash: 20000, priceA: 42, priceB: 98, priceBDay: 20)
    ]
}

struct Contribution: Identifiable {
    let name: String
    let start: Int
    let end: Int
    let detail: String
    var id: String { name }
    var change: Int { end - start }

    static func example(from a: Session, to b: Session) -> [Self] {
        let afterDeposit = a.total + b.cash - a.cash
        let afterA = afterDeposit + b.holdingA - a.holdingA
        return [
            Self(name: "Deposits", start: a.total, end: afterDeposit,
                 detail: a.cash == b.cash ? "No deposits in this interval." : "18 Nov · KSh 10,000 sample deposit."),
            Self(name: "Holding A", start: afterDeposit, end: afterA,
                 detail: "1,000 shares · KSh \(a.priceA) → \(b.priceA) per share."),
            Self(name: "Holding B", start: afterA, end: b.total,
                 detail: "500 shares · KSh \(a.priceB) → \(b.priceB) per share. Ending quote from \(b.priceBDay) Nov.")
        ]
    }
}
