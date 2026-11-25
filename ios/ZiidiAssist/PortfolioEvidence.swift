import Foundation
import FoundationModels

/// One immutable dashboard per question. Connected records are fetched only from
/// fixed, read-only interfaces and are retained for this session only.
actor PortfolioEvidence {
    typealias Row = [String: Any]
    enum Remote: Hashable, Sendable { case journal, monitor, performance(String, String) }

    private let snapshot: Row
    private let pins: Set<String>
    private let personal: [Row]
    private let news: [Row]
    private let disclosures: [Row]
    private let fetch: @Sendable (Remote) async throws -> Data
    private var fetched: [Remote: Row] = [:]

    init(snapshot: Data, pins: Set<String>, personal: Data, news: [[String: String]], disclosures: [[String: String]] = [],
         fetch: @escaping @Sendable (Remote) async throws -> Data) throws {
        guard let dashboard = try JSONSerialization.jsonObject(with: snapshot) as? Row else {
            throw CocoaError(.coderReadCorrupt)
        }
        self.snapshot = dashboard
        self.pins = pins
        self.personal = try JSONSerialization.jsonObject(with: personal) as? [Row] ?? []
        self.news = news
        self.disclosures = disclosures
        self.fetch = fetch
    }

    private func remote(_ source: Remote) async throws -> Row {
        if let cached = fetched[source] { return cached }
        let bytes = try await fetch(source)
        guard let result = try JSONSerialization.jsonObject(with: bytes) as? Row else {
            throw CocoaError(.coderReadCorrupt)
        }
        fetched[source] = result
        return result
    }

    func performance(from: String, to: String) async throws -> String {
        let pattern = #"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"#
        guard [from, to].allSatisfy({ $0.utf8.count == 10 && $0.range(of: pattern, options: .regularExpression) != nil }),
              from < to else { return "Supply two ordered YYYY-MM-DD dates." }
        let result = try await remote(.performance(from, to))
        let fields = ["status", "currency", "date", "returnPct", "gainMinor", "netExternalFlowMinor", "dividendsMinor", "feesMinor", "taxesMinor"]
        var summary = result.filter { fields.contains($0.key) }
        summary["from"] = from
        summary["to"] = to
        summary["method"] = "Modified Dietz, end-of-day flows"
        return String(decoding: try JSONSerialization.data(withJSONObject: summary, options: [.sortedKeys]), as: UTF8.self)
    }

    private func records(_ section: String, ticker: String) async throws -> ([Row], String) {
        func rows(_ key: String) -> [Row] { snapshot[key] as? [Row] ?? [] }
        let local = snapshot["localEvidence"] as? Row ?? [:]
        func supplemental(_ key: String) -> [Row] { local[key] as? [Row] ?? [] }
        switch section {
        case "marketIndex": return ([local["marketIndex"] as? Row].compactMap { $0 }, "name value ytdPct asOf")
        case "assumptions": return ([local["assumptions"] as? Row].compactMap { $0 }, "withholdingTaxPct exitFeePct scenarioMonths includeDividends")
        case "reference": return (supplemental(section), "ticker lo52 hi52 chg6m")
        case "pastDividends": return (supplemental(section), "ticker ex pay amount")
        case "depth": return (supplemental(section), "ticker capturedAt side price qty")
        case "unfilled": return (supplemental(section), "ticker side qty limit reserved status")
        case "unreconciled": return (supplemental(section), "ticker side qty total receiptDate status")
        case "appSnapshots": return (supplemental(section), "time value returnPct")
        case "dayChange": return ([local["dayChange"] as? Row].compactMap { $0 }, "value pct count excluded")
        case "holdings":
            return (rows("rows"), "ticker shares px avg cost val pl plPct weight estimated quoteDate change changePct")
        case "trades": return (rows("trades"), "ticker date side qty price gross fee total")
        case "instruments": return (rows("instruments"), "ticker name sector price date change changePct")
        case "watchlist":
            let instruments = rows("instruments")
            let bySymbol = Dictionary(grouping: instruments) { $0["ticker"] as? String ?? "" }
            return (pins.sorted().map { bySymbol[$0]?.first ?? ["ticker": $0] }, "ticker name sector price date change changePct")
        case "priceHistory":
            guard !ticker.isEmpty else { return ([], "ticker required") }
            let instrument = rows("instruments").first { ($0["ticker"] as? String)?.uppercased() == ticker }
            let points = (instrument?["history"] as? [Row] ?? []).reversed().map { point in
                point.merging(["ticker": ticker]) { existing, _ in existing }
            }
            return (points, "ticker date value")
        case "holdingsHistory": return (Array(rows("daily").reversed()), "date value previousDate delta percent")
        case "attribution": return (rows("waterfall"), "label kind start end value")
        case "projectedDividends": return (rows("dividends"), "ticker expectedEx expectedPay amount shares gross net basedOn")
        case "statements": return (rows("statements"), "date amountMinor status")
        case "openItems": return (rows("openItems"), "title detail status")
        case "localLedger": return (Array(personal.reversed()), "date kind symbol shares amount fee")
        case "news": return (news, "publisher title published url")
        case "issuerDisclosures": return (disclosures, "ticker issuer title category url indexed lastIndexed status")
        case "fx":
            let rates = snapshot["fx"] as? Row ?? [:]
            return (rates.keys.sorted().map { ["currency": $0, "kesPerUnit": rates[$0]!, "date": snapshot["fxDate"] ?? NSNull()] }, "currency kesPerUnit date")
        case "journal":
            let journal = try await remote(.journal)
            let entries = journal["entries"] as? [Row] ?? []
            let voided = Set(entries.compactMap { $0["type"] as? String == "void" ? $0["targetId"] as? String : nil })
            let active = entries.filter { row in
                row["type"] as? String != "void" && !voided.contains(row["id"] as? String ?? "")
            }
            return (Array(active.reversed()), "date type ticker category cashMinor amountMinor numerator denominator holdings")
        case "orders", "rules", "events":
            let monitor = try await remote(.monitor)
            let fields = section == "orders" ? "ticker side status updatedAt quantity filled remaining reservedMinor averagePriceMinor feesMinor" :
                section == "rules" ? "ticker kind threshold" : "ticker kind asOf previous value"
            return (monitor[section] as? [Row] ?? [], fields)
        default: return ([], "")
        }
    }

    func page(section: String, ticker: String, search: String, offset: Int) async throws -> String {
        let symbol = ticker.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let (records, fields) = try await records(section, ticker: symbol)
        if fields == "ticker required" { return "Supply an exact ticker for priceHistory." }
        if fields.isEmpty { return "Unknown evidence section." }
        let keys = fields.split(separator: " ").map(String.init)
        var matched = 0
        var page: [Row] = []
        var size = 0
        let start = max(0, offset)
        for row in records {
            if !symbol.isEmpty {
                let identifier = (row["ticker"] ?? row["symbol"] ?? row["label"]) as? String
                if identifier?.uppercased() != symbol { continue }
            }
            var safe = Row()
            for key in keys {
                if let string = row[key] as? String {
                    if section == "issuerDisclosures", key == "url" {
                        if string.utf8.count <= 1024 { safe[key] = string }
                    } else {
                        safe[key] = String(string.prefix(240))
                    }
                } else if let value = row[key] { safe[key] = value }
            }
            if !search.isEmpty && !safe.values.contains(where: { String(describing: $0).localizedCaseInsensitiveContains(search) }) { continue }
            defer { matched += 1 }
            guard matched >= start, page.count < 6, size < 1700 else { continue }
            let bytes = try JSONSerialization.data(withJSONObject: safe)
            if bytes.count > 2000 { safe = ["detail": "Record exceeds the local response limit.", "date": row["date"] ?? NSNull()] }
            page.append(safe)
            size += bytes.count
        }
        let end = min(matched, start + min(page.count, Int.max - start))
        let sectionSource: Any = section == "issuerDisclosures" ? "Issuer disclosure index" : (snapshot["source"] ?? NSNull())
        let sectionDate: Any = section == "issuerDisclosures" ? NSNull() : (snapshot["date"] ?? NSNull())
        let result: Row = ["section": section, "source": sectionSource,
                           "asOf": sectionDate, "matched": matched, "rows": page,
                           "nextOffset": end < matched ? end as Any : NSNull()]
        return String(decoding: try JSONSerialization.data(withJSONObject: result, options: [.sortedKeys]), as: UTF8.self)
    }
}

struct LookupPortfolio: Tool {
    let name = "lookupPortfolio"
    let description = "Read dated portfolio records. Search one section by exact ticker or free text, including a date or sector. Page using nextOffset."
    let evidence: PortfolioEvidence

    let parameters = GenerationSchema(type: GeneratedContent.self, properties: [
        .init(name: "section", description: "One of holdings, trades, instruments, watchlist, priceHistory, holdingsHistory, attribution, projectedDividends, statements, openItems, localLedger, news, issuerDisclosures, fx, journal, orders, rules, events, dayChange, marketIndex, reference, assumptions, pastDividends, depth, unfilled, unreconciled, appSnapshots.", type: String.self),
        .init(name: "ticker", description: "Exact ticker for symbol-based sections. Required for priceHistory. Omit for all rows.", type: String?.self),
        .init(name: "search", description: "Optional text, date prefix or company name.", type: String?.self),
        .init(name: "offset", description: "Zero-based offset. Omit for the first page.", type: Int?.self)
    ])

    func call(arguments: GeneratedContent) async throws -> String {
        do {
            return try await evidence.page(
                section: arguments.value(String.self, forProperty: "section"),
                ticker: (try? arguments.value(String?.self, forProperty: "ticker")) ?? "",
                search: (try? arguments.value(String?.self, forProperty: "search")) ?? "",
                offset: (try? arguments.value(Int?.self, forProperty: "offset")) ?? 0
            )
        } catch is CancellationError { throw CancellationError() }
        catch { return "This evidence source is unavailable for the current account or connection." }
    }
}

struct LookupPeriodPerformance: Tool {
    let name = "lookupPeriodPerformance"
    let description = "Read the connected historical ledger's validated return for an exact date range. A non-ok status indicates incomplete evidence."
    let evidence: PortfolioEvidence

    let parameters = GenerationSchema(type: GeneratedContent.self, properties: [
        .init(name: "from", description: "Opening date, YYYY-MM-DD.", type: String.self),
        .init(name: "to", description: "Closing date, YYYY-MM-DD.", type: String.self)
    ])

    func call(arguments: GeneratedContent) async throws -> String {
        do {
            return try await evidence.performance(
                from: arguments.value(String.self, forProperty: "from"),
                to: arguments.value(String.self, forProperty: "to")
            )
        }
        catch is CancellationError { throw CancellationError() }
        catch { return "The account performance report is unavailable." }
    }
}
