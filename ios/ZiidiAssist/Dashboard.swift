/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/Dashboard.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Foundation
import JavaScriptCore

struct Dashboard: Decodable {
    struct Summary: Decodable { let cash, account, holdings, cost, pl, plPct: Double }
    struct DayChange: Decodable { let value, pct: Double; let count: Int; let excluded: [String] }
    struct Holding: Decodable, Identifiable {
        let ticker: String
        let shares, px, cost, val, pl, plPct, avg: Double
        let change, changePct: Double?
        let estimated: Bool
        let quoteDate: String?
        var id: String { ticker }
    }
    struct Instrument: Decodable, Identifiable {
        let ticker, name, sector: String
        let history: [Point]
        let price: Double?
        let change, changePct: Double?
        let date: String?
        var id: String { ticker }
    }
    struct Trade: Decodable { let date, ticker, side: String; let qty, price, fee, total: Double }
    struct Point: Decodable, Identifiable { let date: String; let value: Double?; var id: String { date } }
    struct Step: Decodable { let label: String; let start, end, value: Double }
    struct Dividend: Decodable { let ticker, expectedPay: String; let net: Double }
    struct Statement: Decodable, Identifiable { let id, date, description, status: String; let amountMinor: Int; let importGenerationId: String? }
    let statements: [Statement]
    struct Item: Decodable { let title: String; let detail, status: String? }
    let fx: [String:Double]
    let fxDate: String?
    let summary: Summary
    let dayChange: DayChange
    let rows: [Holding]
    let date, source: String?
    let realized, fees: Double
    let trades: [Trade]
    let instruments: [Instrument]
    let daily: [Point]
    let waterfall: [Step]
    let dividends: [Dividend]
    let openItems: [Item]

    let alphaRadar: AlphaRadarReport?

    private(set) var evidenceJSON: Data?

    static func load(_ portfolio: Data, _ prices: Data) throws -> Dashboard {
        guard let js = JSContext() else { throw AppFailure("Calculation engine unavailable.") }
        for file in ["calc", "market-history", "DashboardAdapter"] {
            guard let url = Bundle.main.url(forResource: file, withExtension: "js") else { throw AppFailure("Missing calculation resource.") }
            js.evaluateScript(try String(contentsOf: url, encoding: .utf8))
        }
        let args = [String(decoding: portfolio, as: UTF8.self), String(decoding: prices, as: UTF8.self)]
        let result = js.objectForKeyedSubscript("dashboardModel")?.call(withArguments: args)
        guard js.exception == nil, let json = result?.toString() else { throw AppFailure("The portfolio or price data could not be read.") }
        let bytes = Data(json.utf8)
        var dashboard = try JSONDecoder().decode(Dashboard.self, from: bytes)
        dashboard.evidenceJSON = bytes
        return dashboard
    }
}

struct AppFailure: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

func kes(_ value: Double) -> String {
    "KSh " + value.formatted(.number.precision(.fractionLength(2)))
}

func signedKes(_ value: Double) -> String {
    if value > 0 { return "+" + kes(value) }
    if value < 0 { return "−" + kes(-value) }
    return kes(0)
}

func signedPercent(_ fraction: Double) -> String {
    let text = abs(fraction).formatted(.percent.precision(.fractionLength(2)))
    if fraction > 0 { return "+" + text }
    if fraction < 0 { return "−" + text }
    return text
}

// The on-device ledger is independent of the connected dashboard account.
struct PersonalLedger: Codable {
    enum Kind: String, Codable, CaseIterable {
        case deposit = "Deposit", withdrawal = "Withdrawal", buy = "Buy", sell = "Sell", quote = "Quote"
    }
    struct Entry: Codable, Identifiable {
        let id: UUID
        let date: String
        let kind: Kind
        let symbol: String
        let shares: Int
        let amount: Decimal
        let fee: Decimal
        var cashChange: Decimal {
            switch kind {
            case .deposit: return amount
            case .withdrawal: return -amount
            case .buy: return -(Decimal(shares) * amount + fee)
            case .sell: return Decimal(shares) * amount - fee
            case .quote: return 0
            }
        }
    }

    private(set) var entries: [Entry] = []
    var cash: Decimal { entries.reduce(0) { $0 + $1.cashChange } }
    func quantity(_ symbol: String) -> Int {
        entries.filter { $0.symbol == symbol }.reduce(0) { result, entry in
            result + (entry.kind == .buy ? entry.shares : entry.kind == .sell ? -entry.shares : 0)
        }
    }
    mutating func append(_ entry: Entry) throws {
        guard entry.date.count == 10,
              let day = ISO8601DateFormatter().date(from:entry.date + "T00:00:00Z"),
              ISO8601DateFormatter().string(from:day).prefix(10) == entry.date else {
            throw AppFailure("Invalid activity date.")
        }
        if let last = entries.last, entry.date < last.date {
            // Replay later movements so a backdated withdrawal cannot invalidate a later buy.
            let cut = entries.firstIndex { $0.date > entry.date }!
            var revised = PersonalLedger(entries: Array(entries[..<cut]))
            try revised.append(entry)
            for later in entries[cut...] { try revised.append(later) }
            self = revised
            return
        }
        guard entry.amount > 0, entry.amount <= 1_000_000_000, entry.fee >= 0, entry.fee <= 1_000_000_000 else {
            throw AppFailure("Enter a positive amount and a nonnegative fee.")
        }
        let trade = entry.kind == .buy || entry.kind == .sell
        if trade || entry.kind == .quote {
            guard entry.symbol.range(of: "^[A-Z0-9][A-Z0-9.-]{0,15}$", options: .regularExpression) != nil else {
                throw AppFailure("Enter a ticker of up to 16 letters, digits, periods or hyphens.")
            }
        }
        if trade && !(1...100_000_000).contains(entry.shares) { throw AppFailure("Enter a positive whole-share quantity.") }
        if entry.kind == .sell {
            guard entry.shares <= quantity(entry.symbol) else { throw AppFailure("The sale exceeds the shares held.") }
            guard entry.cashChange >= 0 else { throw AppFailure("Fees exceed the sale proceeds.") }
        }
        guard cash + entry.cashChange >= 0 else { throw AppFailure("Available cash is insufficient. Record a deposit or reduce the amount.") }
        entries.append(entry)
    }

    func model() throws -> Dashboard {
        var trades: [[String: Any]] = []
        var quotes: [String: [String: Any]] = [:]
        var byDay: [String: [String: Any]] = [:]
        for e in entries {
            if e.kind == .buy || e.kind == .sell {
                let total = e.kind == .buy ? -e.cashChange : e.cashChange
                trades.append(["id":e.id.uuidString, "date":e.date, "ticker":e.symbol,
                               "side":e.kind.rawValue.lowercased(), "qty":e.shares,
                               "price":NSDecimalNumber(decimal:e.amount), "total":NSDecimalNumber(decimal:total)])
            }
            if [.quote,.buy,.sell].contains(e.kind) {
                quotes[e.symbol] = ["price":NSDecimalNumber(decimal:e.amount), "asOf":e.date]
                byDay[e.date] = ["date":e.date,"source":"Personal ledger","quotes":quotes]
            }
        }
        let portfolio: [String:Any] = ["account":["cash":NSDecimalNumber(decimal:cash)],"trades":trades]
        let reference = [
            "SCOM":["name":"Safaricom PLC"], "KPLC":["name":"Kenya Power and Lighting Company"],
            "ABSA":["name":"Absa Bank Kenya PLC"], "KCB":["name":"KCB Group PLC"],
            "KPC":["name":"Kenya Pipeline Company"], "EQTY":["name":"Equity Group Holdings"]
        ]
        let prices: [String:Any] = ["stocks":reference,"snapshots":byDay.keys.sorted().compactMap { byDay[$0] }]
        return try Dashboard.load(JSONSerialization.data(withJSONObject:portfolio), JSONSerialization.data(withJSONObject:prices))
    }

    mutating func removeLatest() { _ = entries.popLast() }

    private static func location() throws -> URL {
        let folder = try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
        return folder.appendingPathComponent("personal-ledger-v1.json")
    }
    static func read() throws -> Self? {
        let url = try location()
        guard FileManager.default.fileExists(atPath:url.path) else { return nil }
        return try JSONDecoder().decode(Self.self,from:Data(contentsOf:url))
    }
    func save() throws {
        try JSONEncoder().encode(self).write(to:Self.location(),options:[.atomic,.completeFileProtection])
    }
}
