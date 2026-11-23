import Foundation
import JavaScriptCore

struct Dashboard: Decodable {
    struct Summary: Decodable { let cash, account, holdings, cost, pl: Double }
    struct Holding: Decodable, Identifiable {
        let ticker: String
        let shares, px, cost, val, pl, avg: Double
        let estimated: Bool
        let quoteDate: String?
        var id: String { ticker }
    }
    struct Instrument: Decodable, Identifiable {
        let ticker, name, sector: String
        let history: [Point]
        let price: Double?
        let date: String?
        var id: String { ticker }
    }
    struct Trade: Decodable { let date, ticker, side: String; let qty, price, fee, total: Double }
    struct Point: Decodable, Identifiable { let date: String; let value: Double?; var id: String { date } }
    struct Step: Decodable { let label: String; let start, end, value: Double }
    struct Dividend: Decodable { let ticker, expectedPay: String; let net: Double }
    struct Statement: Decodable, Identifiable { let id, date, description, status: String; let amountMinor: Int }
    let statements: [Statement]
    struct Item: Decodable { let title: String; let detail, status: String? }
    let fx: [String:Double]
    let fxDate: String?
    let summary: Summary
    let rows: [Holding]
    let date, source: String?
    let realized, fees: Double
    let trades: [Trade]
    let instruments: [Instrument]
    let daily: [Point]
    let waterfall: [Step]
    let dividends: [Dividend]
    let openItems: [Item]

    static func load(_ portfolio: Data, _ prices: Data) throws -> Dashboard {
        guard let js = JSContext() else { throw AppFailure("Calculation engine unavailable.") }
        for file in ["calc", "market-history", "DashboardAdapter"] {
            guard let url = Bundle.main.url(forResource: file, withExtension: "js") else { throw AppFailure("Missing calculation resource.") }
            js.evaluateScript(try String(contentsOf: url, encoding: .utf8))
        }
        let args = [String(decoding: portfolio, as: UTF8.self), String(decoding: prices, as: UTF8.self)]
        let result = js.objectForKeyedSubscript("dashboardModel")?.call(withArguments: args)
        guard js.exception == nil, let json = result?.toString() else { throw AppFailure("The portfolio or price data could not be read.") }
        return try JSONDecoder().decode(Dashboard.self, from: Data(json.utf8))
    }
}

struct AppFailure: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

func kes(_ value: Double) -> String {
    "KSh " + value.formatted(.number.precision(.fractionLength(2)))
}
