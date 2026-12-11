/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/PerformanceJournal.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

struct PerformanceJournal: View {
    let account: AccountConnection
    let receipts: [Dashboard.Statement]
    @State private var entries: [Entry] = []
    @State private var failure: String?
    @State private var loading = false
    @State private var activeLoadID: UUID?
    @State private var addEntry = false
    @State private var correction: Entry?

    fileprivate static let path = "/api/v1/ledger/entries"
    fileprivate static let nairobi = TimeZone(identifier: "Africa/Nairobi")!

    fileprivate enum Kind: String, Codable, CaseIterable, Identifiable {
        case opening, checkpoint, deposit, withdrawal, dividend, fee, tax, split, classification, void
        var id: Self { self }
        var title: String {
            switch self {
            case .opening: "Opening statement"
            case .checkpoint: "Statement checkpoint"
            case .classification: "Classify M-Pesa receipt"
            case .void: "Correction"
            default: rawValue.capitalized
            }
        }
    }

    fileprivate struct Entry: Decodable, Identifiable {
        let id, date: String
        let type: Kind
        let ticker, receiptId, receiptGenerationId, category, targetId: String?
        let cashMinor, amountMinor, numerator, denominator: Int?
        let holdings: [String: Int]?
    }

    var body: some View {
        let inactive = Set(entries.compactMap(\.targetId))
        List {
            Section {
                Text("Record opening balances, cash flows and corporate actions for dated performance reports.")
                    .foregroundStyle(.secondary)
                Button("Add journal entry", systemImage: "plus") { addEntry = true }
                    .disabled(loading)
            }
            if loading { ProgressView("Loading journal") }
            if let failure { Text(failure).foregroundStyle(.secondary) }
            if entries.isEmpty && !loading && failure == nil {
                ContentUnavailableView("No journal entries", systemImage: "book",
                                       description: Text("Start with an end-of-day opening statement."))
            }
            ForEach(entries.reversed()) { entry in
                DisclosureGroup {
                    if let cash = entry.cashMinor { LabeledContent("Cash", value: kes(Double(cash) / 100)) }
                    if let amount = entry.amountMinor { LabeledContent("Amount", value: kes(Double(amount) / 100)) }
                    if let ticker = entry.ticker { LabeledContent("Ticker", value: ticker) }
                    if let category = entry.category { LabeledContent("Category", value: category.capitalized) }
                    if let receipt = entry.receiptId { LabeledContent("Receipt ID", value: receipt) }
                    if let target = entry.targetId { LabeledContent("Corrected entry", value: target) }
                    if let numerator = entry.numerator, let denominator = entry.denominator {
                        LabeledContent("Split ratio", value: "\(numerator) for \(denominator)")
                    }
                    if let holdings = entry.holdings {
                        ForEach(holdings.keys.sorted(), id: \.self) { ticker in
                            LabeledContent(ticker, value: holdings[ticker, default: 0].formatted() + " shares")
                        }
                    }
                    if entry.type != .void && !inactive.contains(entry.id) {
                        Button("Correct this entry") { correction = entry }
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(entry.type.title).font(.headline)
                        Text(entry.date + (inactive.contains(entry.id) ? " · Corrected" : ""))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Historical journal")
        .task(id: account.generation) {
            entries = []
            failure = nil
            loading = false
            activeLoadID = nil
            await load()
        }
        .refreshable { await load() }
        .sheet(isPresented: $addEntry, onDismiss: reloadAfterEditing) {
            JournalEntryForm(account: account, receipts: receipts, correction: nil)
        }
        .sheet(item: $correction, onDismiss: reloadAfterEditing) { entry in
            JournalEntryForm(account: account, receipts: receipts, correction: entry)
        }
    }

    private func reloadAfterEditing() { Task { await load() } }

    @MainActor private func load() async {
        let generation = account.generation
        let loadID = UUID()
        activeLoadID = loadID
        struct Response: Decodable { let entries: [Entry] }
        loading = true
        failure = nil
        defer {
            if activeLoadID == loadID { loading = false }
        }
        do {
            let data = try await account.request(Self.path)
            let response = try JSONDecoder().decode(Response.self, from: data)
            guard activeLoadID == loadID, account.generation == generation else { return }
            entries = response.entries
        } catch {
            guard !Task.isCancelled, activeLoadID == loadID, account.generation == generation else { return }
            failure = error.localizedDescription
        }
    }
}

private struct JournalEntryForm: View {
    let account: AccountConnection
    let receipts: [Dashboard.Statement]
    let correction: PerformanceJournal.Entry?
    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale
    @State private var kind = PerformanceJournal.Kind.opening
    @State private var date = Date.now
    @State private var amount = ""
    @State private var holdings = ""
    @State private var ticker = ""
    @State private var numerator = ""
    @State private var denominator = ""
    @State private var receipt = ""
    @State private var category = ""
    @State private var id = UUID().uuidString
    @State private var failure: String?
    @State private var saving = false
    @State private var confirming = false

    private var selectedReceipt: Dashboard.Statement? { receipts.first { $0.id == receipt } }

    var body: some View {
        NavigationStack {
            Form {
                if let correction {
                    Section("Preserved original") {
                        LabeledContent(correction.type.title, value: correction.date)
                        Text("The correction removes this entry from performance calculations. Its original record stays in the journal.")
                            .foregroundStyle(.secondary)
                    }
                } else {
                    Picker("Entry type", selection: $kind) {
                        ForEach(PerformanceJournal.Kind.allCases.filter { $0 != .void }) { Text($0.title).tag($0) }
                    }
                    .onChange(of: kind) { amount = ""; failure = nil }
                    fields
                }
                if correction != nil || kind != .classification {
                    DatePicker("Nairobi date", selection: $date, in: ...Date.now, displayedComponents: .date)
                        .environment(\.timeZone, PerformanceJournal.nairobi)
                }
                if saving { ProgressView("Saving entry") }
                if let failure { Text(failure).foregroundStyle(.secondary) }
            }
            .navigationTitle(correction == nil ? "Journal entry" : "Correct entry")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(saving) }
                ToolbarItem(placement: .confirmationAction) {
                    Button(correction == nil ? "Save" : "Review") {
                        if correction != nil { confirming = true } else { Task { await save() } }
                    }
                    .disabled(saving)
                }
            }
            .confirmationDialog("Apply this correction?", isPresented: $confirming, titleVisibility: .visible) {
                Button("Apply correction", role: .destructive) { Task { await save() } }
            }
            .interactiveDismissDisabled(saving)
        }
    }

    @ViewBuilder private var fields: some View {
        switch kind {
        case .opening, .checkpoint:
            Section {
                TextField("Ending cash (KSh)", text: $amount).keyboardType(.decimalPad)
                TextField("Settled holdings", text: $holdings, axis: .vertical)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled()
            } footer: {
                Text("Enter one ticker and whole-share quantity per line, such as KPLC 25. Leave holdings blank for a cash-only statement.")
            }
        case .classification:
            let cashReceipts = receipts.filter { $0.status == "cash" }
            Picker("Cash receipt", selection: $receipt) {
                Text("Select receipt").tag("")
                ForEach(cashReceipts) { row in
                    Text("\(row.date) · \(kes(Double(row.amountMinor) / 100)) · \(row.description)").tag(row.id)
                }
            }
            .onChange(of: receipt) { category = "" }
            if cashReceipts.isEmpty { Text("Reconcile a statement row as cash before classifying it here.") }
            if let selectedReceipt {
                let choices = selectedReceipt.amountMinor > 0 ? ["deposit", "dividend"] : ["withdrawal", "fee", "tax"]
                Picker("Category", selection: $category) {
                    Text("Select category").tag("")
                    ForEach(choices, id: \.self) { Text($0.capitalized).tag($0) }
                }
            }
        case .split:
            tickerField
            TextField("New shares", text: $numerator).keyboardType(.numberPad)
            TextField("Old shares", text: $denominator).keyboardType(.numberPad)
        default:
            if kind == .dividend { tickerField }
            TextField("Amount (KSh)", text: $amount).keyboardType(.decimalPad)
        }
    }

    private var tickerField: some View {
        TextField("Ticker", text: $ticker).textInputAutocapitalization(.characters).autocorrectionDisabled()
    }

    private func cashMinor() throws -> Int {
        let normalized = amount.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: locale.decimalSeparator ?? ".", with: ".")
        guard normalized.range(of: #"^[0-9]{1,12}(\.[0-9]{1,2})?$"#, options: .regularExpression) != nil,
              let decimal = Decimal(string: normalized, locale: Locale(identifier: "en_US_POSIX")) else {
            throw AppFailure("Enter an amount with up to two decimal places.")
        }
        return NSDecimalNumber(decimal: decimal * 100).intValue
    }

    private func positionMap() throws -> [String: Int] {
        var result: [String: Int] = [:]
        for line in holdings.split(whereSeparator: \.isNewline) {
            let fields = line.split(whereSeparator: \.isWhitespace)
            if fields.isEmpty { continue }
            guard fields.count == 2, let shares = Int(fields[1]), shares > 0,
                  result.updateValue(shares, forKey: fields[0].uppercased()) == nil else {
                throw AppFailure("Enter each ticker once with a positive whole-share quantity.")
            }
        }
        return result
    }

    @MainActor private func save() async {
        guard !saving else { return }
        saving = true
        failure = nil
        defer { saving = false }
        do {
            let style = Date.ISO8601FormatStyle(dateSeparator: .dash, timeZone: PerformanceJournal.nairobi).year().month().day()
            var payload: [String: Any] = ["id": id, "date": date.formatted(style), "type": kind.rawValue]
            if let correction {
                payload["type"] = "void"
                payload["targetId"] = correction.id
            } else {
                let symbol = ticker.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
                switch kind {
                case .opening, .checkpoint:
                    payload["cashMinor"] = try cashMinor()
                    payload["holdings"] = try positionMap()
                case .classification:
                    guard let selectedReceipt, !category.isEmpty else { throw AppFailure("Select a cash receipt and category.") }
                    payload["receiptId"] = selectedReceipt.id
                    if let generationId = selectedReceipt.importGenerationId { payload["receiptGenerationId"] = generationId }
                    payload["date"] = selectedReceipt.date
                    payload["category"] = category
                case .split:
                    guard let newShares = Int(numerator), let oldShares = Int(denominator) else {
                        throw AppFailure("Enter whole numbers for the split ratio.")
                    }
                    payload["ticker"] = symbol
                    payload["numerator"] = newShares
                    payload["denominator"] = oldShares
                default:
                    payload["amountMinor"] = try cashMinor()
                    if kind == .dividend { payload["ticker"] = symbol }
                }
            }
            _ = try await account.request(PerformanceJournal.path, body: payload)
            dismiss()
        } catch { failure = error.localizedDescription }
    }
}
