import Charts
import SwiftUI
import CoreFoundation

struct ResearchLab: View {
    @ObservedObject var account: AccountConnection
    @State private var tools: [Tool] = []
    @State private var failure: String?
    @State private var loading = false

    var body: some View {
        List {
            if loading && tools.isEmpty { ProgressView("Loading research tools") }
            if let failure {
                ContentUnavailableView {
                    Label("Research unavailable", systemImage: "chart.xyaxis.line")
                } description: {
                    Text(failure)
                } actions: {
                    Button("Retry") { Task { await load() } }
                }
            }
            ForEach(Tool.Group.allCases) { group in
                let members = tools.filter { $0.group == group }
                if !members.isEmpty {
                    Section(group.rawValue) {
                        ForEach(members) { tool in
                            NavigationLink {
                                ResearchCalculation(account: account, tool: tool)
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Label(tool.title, systemImage: group.icon).font(.headline)
                                    if let summary = tool.summary {
                                        Text(summary).font(.subheadline).foregroundStyle(.secondary)
                                    }
                                }
                                .padding(.vertical, 3)
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Research lab")
        .task { await load() }
        .refreshable { await load() }
    }

    @MainActor private func load() async {
        guard !loading else { return }
        loading = true
        failure = nil
        defer { loading = false }
        do {
            struct Catalog: Decodable { let tools: [Tool] }
            let data = try await account.request("/api/v1/research")
            tools = try JSONDecoder().decode(Catalog.self, from: data).tools
            if tools.isEmpty { failure = "No tools are available for this account." }
        } catch {
            if !Task.isCancelled { failure = error.localizedDescription }
        }
    }

    fileprivate struct Tool: Decodable, Identifiable {
        enum Group: String, CaseIterable, Identifiable {
            case market = "Market signals"
            case portfolio = "Portfolio analysis"
            case planning = "Trade planning"
            var id: Self { self }
            var icon: String {
                switch self {
                case .market: "waveform.path"
                case .portfolio: "chart.pie"
                case .planning: "slider.horizontal.3"
                }
            }
        }

        let tool: String
        let fields: [String]
        var id: String { tool }
        var title: String { tool.replacingOccurrences(of: "-", with: " ").capitalized }

        var group: Group {
            switch tool {
            case "breadth", "movers", "momentum", "drawdown", "breakout", "relative-strength", "correlation": .market
            case "concentration", "stress", "allocation-drift": .portfolio
            default: .planning
            }
        }

        var summary: String? {
            switch tool {
            case "breadth": "Count advances and declines across paired quotes."
            case "movers": "Rank price moves between the last two saved sessions."
            case "momentum": "Measure a stock’s observed price change over several sessions."
            case "drawdown": "Find the largest recorded peak-to-trough decline."
            case "breakout": "Compare the latest quote with its preceding range."
            case "relative-strength": "Compare two instruments’ price returns."
            case "correlation": "Measure how closely paired price changes moved together."
            case "concentration": "See account weights and dependence on individual holdings."
            case "stress": "Estimate the effect of a price shock on account equity."
            case "allocation-drift": "Compare current exposure with a target weight."
            case "exit-targets": "Estimate model break-even and target exit prices after fees."
            case "position-size": "Model a share count within available cash and a loss budget."
            case "reward-risk": "Compare modeled reward and risk per share after fees."
            case "book-fill": "Estimate fills against the saved order book."
            case "order-preview": "Check the cash and inventory effects of an assumed fill."
            default: nil
            }
        }
    }
}

private struct ResearchCalculation: View {
    let account: AccountConnection
    let tool: ResearchLab.Tool
    @Environment(\.locale) private var locale
    @State private var values: [String: String] = [:]
    @State private var report: [String: Any]?
    @State private var failure: String?
    @State private var running = false

    var body: some View {
        Form {
            Section {
                if let summary = tool.summary { Text(summary).foregroundStyle(.secondary) }
                ForEach(tool.fields, id: \.self) { field in
                    input(field)
                }
                Button("Run calculation", systemImage: "play.fill") { Task { await run() } }
                    .disabled(running)
                if running { ProgressView("Calculating") }
                if let failure { Text(failure).foregroundStyle(.secondary) }
            }
            .onChange(of: values) { report = nil; failure = nil }

            if let report, let result = report["result"] as? [String: Any] {
                let currency = report["currency"] as? String ?? "KES"
                if tool.id == "breadth" || tool.id == "movers" {
                    chart(result)
                }
                Section("Results") {
                    if let status = result["status"] as? String, status != "ok" {
                        Label(Self.title(status), systemImage: "info.circle").foregroundStyle(.secondary)
                    }
                    ForEach(result.keys.sorted().filter { $0 != "status" }, id: \.self) { key in
                        if let value = result[key] {
                            ResearchResultField(key: key, value: value, currency: currency)
                        }
                    }
                }
                Section("Data used") {
                    LabeledContent("Latest saved quote date", value: report["quoteDate"] as? String ?? "Unavailable")
                    if let from = report["cashAsOf"] as? String { LabeledContent("Cash recorded", value: from) }
                    if let sources = report["sources"] as? [String], !sources.isEmpty {
                        Text(sources.joined(separator: ", ")).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle(tool.title)
    }

    @ViewBuilder private func chart(_ result: [String: Any]) -> some View {
        if tool.id == "breadth", let paired = result["paired"] as? Int, paired > 0 {
            let signals = [
                ("Advanced", result["advances"] as? Int ?? 0, Color.teal),
                ("Declined", result["declines"] as? Int ?? 0, Color.orange),
                ("Unchanged", result["unchanged"] as? Int ?? 0, Color.gray)
            ]
            Section("Market breadth") {
                ForEach(signals.indices, id: \.self) { index in
                    let (label, count, color) = signals[index]
                    ProgressView(value: Double(count), total: Double(paired)) {
                        LabeledContent(label, value: count.formatted())
                    }
                    .tint(color)
                }
            }
        }
        if tool.id == "movers", let rows = result["rows"] as? [[String: Any]], !rows.isEmpty {
            let moves = rows.compactMap { row -> (String, Double)? in
                guard let ticker = row["ticker"] as? String, let change = row["changePct"] as? Double else { return nil }
                return (ticker, change)
            }.sorted { abs($0.1) > abs($1.1) }
            Section("Largest session moves") {
                Chart(Array(moves.prefix(6).enumerated()), id: \.offset) { _, move in
                    BarMark(x: .value("Change (%)", move.1), y: .value("Ticker", move.0))
                        .foregroundStyle(move.1 < 0 ? Color.orange : Color.teal)
                }
                .frame(height: 150)
                .accessibilityLabel("Largest recorded changes between the last two saved sessions")
            }
        }
    }

    @ViewBuilder private func input(_ field: String) -> some View {
        let key = field.replacingOccurrences(of: "?", with: "")
        let label = Self.title(key) + (field.hasSuffix("?") ? " (optional)" : "")
        let binding = Binding(get: { values[key] ?? "" }, set: { values[key] = $0 })
        switch key {
        case "side":
            Picker("Side", selection: binding) {
                Text("Select side").tag("")
                Text("Buy").tag("buy")
                Text("Sell").tag("sell")
            }
        case "ticker", "benchmark":
            TextField(label, text: binding).textInputAutocapitalization(.characters).autocorrectionDisabled()
        case "periods", "quantity":
            TextField(label, text: binding).keyboardType(.numberPad)
        default:
            TextField(label, text: binding).keyboardType(.numbersAndPunctuation)
        }
    }

    @MainActor private func run() async {
        guard !running else { return }
        let submitted = values
        running = true
        report = nil
        failure = nil
        defer { running = false }
        do {
            var body: [String: Any] = [:]
            for field in tool.fields {
                let key = field.replacingOccurrences(of: "?", with: "")
                let text = submitted[key, default: ""].trimmingCharacters(in: .whitespacesAndNewlines)
                if text.isEmpty && field.hasSuffix("?") { continue }
                guard !text.isEmpty else { throw AppFailure("Enter " + Self.title(key).lowercased() + ".") }
                switch key {
                case "ticker", "benchmark": body[key] = text.uppercased()
                case "side": body[key] = text
                default:
                    let normalized = text.replacingOccurrences(of: locale.decimalSeparator ?? ".", with: ".")
                    guard let number = Double(normalized), number.isFinite else {
                        throw AppFailure("Enter a number for " + Self.title(key).lowercased() + ".")
                    }
                    body[key] = number
                }
            }
            let response = try await account.request("/api/v1/research/" + tool.id, body: body)
            let result = try JSONSerialization.jsonObject(with: response) as? [String: Any]
            guard let result, result["result"] is [String: Any] else { throw AppFailure("Unexpected research response.") }
            if submitted == values { report = result }
        } catch {
            if submitted == values && !Task.isCancelled { failure = error.localizedDescription }
        }
    }

    fileprivate static func title(_ key: String) -> String {
        let labels = [
            "feePct": "Fee (%)", "shockPct": "Price shock (%)", "returnPct": "Target return (%)",
            "targetPct": "Target weight (%)", "periods": "Saved-session intervals (1–89)",
            "benchmark": "Benchmark ticker", "entry": "Entry price", "stop": "Stop price",
            "target": "Target price", "quantity": "Whole shares", "holdingsHHI": "Holdings concentration index",
            "pricedObservations": "Observations with quotes", "pairs": "Matched intervals"
        ]
        return labels[key] ?? key.replacingOccurrences(of: "([a-z0-9])([A-Z])", with: "$1 $2", options: .regularExpression)
            .replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "Pct", with: "%").capitalized
    }
}

private struct ResearchResultField: View {
    let key: String
    let value: Any
    let currency: String

    var body: some View {
        if let rows = value as? [[String: Any]] {
            DisclosureGroup(key == "rows" ? "Instruments (\(rows.count))" : "Fill levels (\(rows.count))") {
                if rows.isEmpty { Text("No records").foregroundStyle(.secondary) }
                ForEach(rows.indices, id: \.self) { index in
                    let row = rows[index]
                    DisclosureGroup(row["ticker"] as? String ?? "Level \(index + 1)") {
                        ForEach(row.keys.filter { $0 != "ticker" }.sorted(), id: \.self) { field in
                            LabeledContent(ResearchCalculation.title(field), value: label(row[field], key: field))
                        }
                    }
                }
            }
        } else {
            LabeledContent(ResearchCalculation.title(key), value: label(value, key: key))
        }
    }

    private func label(_ input: Any?, key: String) -> String {
        if let list = input as? [String] { return list.joined(separator: ", ") }
        if let text = input as? String { return text }
        guard let number = input as? NSNumber else { return "Unavailable" }
        if CFGetTypeID(number) == CFBooleanGetTypeID() { return number.boolValue ? "Yes" : "No" }
        let value = number.doubleValue
        if key.hasSuffix("Pct") { return (value / 100).formatted(.percent.precision(.fractionLength(2))) }
        if key.hasSuffix("Price") || ["price", "cash", "equity", "stressedEquity", "change", "gross", "fees", "cashAfter", "holdingsValue", "valueGap", "entryCost", "modeledStopLoss", "riskPerShare", "rewardPerShare", "priorHigh", "priorLow"].contains(key) {
            return value.formatted(.currency(code: currency))
        }
        if key == "excessPercentagePoints" { return value.formatted(.number.precision(.fractionLength(0...2))) + " pp" }
        return value.formatted(.number.precision(.fractionLength(0...3)))
    }
}
