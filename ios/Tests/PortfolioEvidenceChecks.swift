/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/Tests/PortfolioEvidenceChecks.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation

@main struct PortfolioEvidenceChecks {
    static func main() async throws {
        let snapshot: [String: Any] = [
            "source": "Synthetic demonstration quotes", "date": "2026-10-15",
            "trades": (0..<18).map { ["ticker": $0 == 0 ? "OTHER" : "TEST", "date": "2026-10-10", "qty": $0, "id": "private"] },
            "instruments": [["ticker": "TEST", "history": [["date": "2026-10-15", "value": NSNull()]]]],
            "statements": [["description": "private receipt text", "amountMinor": 125, "status": "pending"]]
        ]
        let evidence = try PortfolioEvidence(snapshot: JSONSerialization.data(withJSONObject: snapshot),
            pins: ["TEST", "MISSING"], personal: Data("[]".utf8), news: []) { source in
            switch source {
            case .journal: return Data(#"{"entries":[{"id":"x","type":"fee"},{"type":"void","targetId":"x"},{"type":"tax","amountMinor":25}]}"#.utf8)
            case .monitor: throw CancellationError()
            case .performance: return Data(#"{"status":"missing_endpoint_quotes","returnPct":null}"#.utf8)
            }
        }
        func page(_ section: String, _ ticker: String = "", offset: Int = 0) async throws -> [String: Any] {
            let output = try await evidence.page(section: section, ticker: ticker, search: "", offset: offset)
            return try JSONSerialization.jsonObject(with: Data(output.utf8)) as! [String: Any]
        }
        let first = try await page("trades", "test")
        precondition(first["matched"] as? Int == 17 && first["nextOffset"] as? Int == 6)
        let last = try await page("trades", "TEST", offset: 12)
        let rows = last["rows"] as! [[String: Any]]
        precondition(rows.count == 5 && rows.last?["qty"] as? Int == 17 && rows.first?["id"] == nil)
        let history = try await page("priceHistory", "TEST")
        precondition((history["rows"] as! [[String:Any]])[0]["value"] is NSNull)
        let pins = try await page("watchlist")
        precondition(pins["matched"] as? Int == 2)
        let statements = try await page("statements")
        precondition((statements["rows"] as! [[String:Any]])[0]["description"] == nil)
        let journal = try await page("journal")
        precondition(journal["matched"] as? Int == 1)
        let report = try await evidence.performance(from: "2026-10-01", to: "2026-10-15")
        precondition(report.contains("missing_endpoint_quotes"))
        let rejected = try await evidence.performance(from: "2026-10-01&x=1", to: "2026-10-15")
        precondition(rejected.contains("ordered"))
        print("Portfolio evidence checks passed")
    }
}
