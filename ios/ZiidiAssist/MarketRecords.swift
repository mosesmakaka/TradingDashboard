import SwiftUI
import UniformTypeIdentifiers
import WidgetKit
import FoundationModels

struct MarketScreen: View {
    let data: Dashboard
    @State private var widgetNotice = ""
    @State private var search = ""
    @State private var pinnedOnly = false
    @AppStorage("watchlist.symbols") private var saved = Data()
    private var pins: Set<String> { (try? JSONDecoder().decode(Set<String>.self, from:saved)) ?? [] }
    private var results: [Dashboard.Instrument] {
        data.instruments.filter {
            (!pinnedOnly || pins.contains($0.id)) && (search.isEmpty || ($0.name + " " + $0.id).localizedCaseInsensitiveContains(search))
        }
    }
    var body: some View {
        List {
            Picker("Market view", selection:$pinnedOnly) {
                Text("All instruments").tag(false)
                Text("Watchlist").tag(true)
            }.pickerStyle(.segmented)
            if results.isEmpty { ContentUnavailableView("No matching instruments",systemImage:"magnifyingglass") }
            ForEach(results) { stock in
                NavigationLink {
                    List {
                        Section(stock.name) {
                            LabeledContent("Price",value:stock.price.map(kes) ?? "Unavailable")
                            LabeledContent("Quote date",value:stock.date ?? "Unknown")
                            if !stock.sector.isEmpty { LabeledContent("Sector",value:stock.sector) }
                            Button(pins.contains(stock.id) ? "Remove from watchlist" : "Add to watchlist") {
                                var next = pins
                                if next.contains(stock.id) { next.remove(stock.id) } else { next.insert(stock.id) }
                                if let encoded = try? JSONEncoder().encode(next) { saved = encoded }
                            }
                        }
                        Section("Home Screen widget") {
                            Button("Show this quote in widget") { updateWidget(stock) }
                                .disabled(stock.price == nil || stock.date == nil)
                            Button("Clear widget quote") { updateWidget(nil) }
                            if !widgetNotice.isEmpty { Text(widgetNotice).font(.caption) }
                        }
                        NavigationLink("Compare recorded prices") { HistoryScreen(points:stock.history,title:stock.ticker) }
                    }.navigationTitle(stock.ticker)
                } label: {
                    VStack(alignment:.leading) {
                        LabeledContent(stock.ticker,value:stock.price.map(kes) ?? "—")
                        Text(stock.name).font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }.searchable(text:$search,prompt:"Ticker or company").navigationTitle("Market")
    }
    private func updateWidget(_ stock: Dashboard.Instrument?) {
        guard let folder=FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:"group.com.ziidiassist.portfolio") else {
            widgetNotice="Sharing a quote requires the App Groups signing capability."
            return
        }
        let url=folder.appendingPathComponent("widget-quote.json")
        do {
            if let stock, let price=stock.price, let date=stock.date {
                try JSONEncoder().encode(["ticker":stock.ticker,"quote":kes(price),"date":date]).write(to:url,options:.atomic)
            } else if FileManager.default.fileExists(atPath:url.path) { try FileManager.default.removeItem(at:url) }
            WidgetCenter.shared.reloadTimelines(ofKind:"ZiidiQuote")
            widgetNotice=stock == nil ? "Widget cleared." : "Saved this dated quote to your widget."
        } catch { widgetNotice=error.localizedDescription }
    }
}

struct RecordsScreen: View {
    let data: Dashboard
    let account: AccountConnection
    @State private var search = ""
    @State private var side = "All"
    @State private var confirmUndo = false
    @State private var exporting = false
    @State private var exportNotice = ""
    private var filteredTrades: [Dashboard.Trade] {
        data.trades.filter { trade in
            (side == "All" || trade.side.lowercased() == side.lowercased()) &&
                (search.isEmpty || trade.ticker.localizedCaseInsensitiveContains(search))
        }
    }
    var body: some View {
        List {
            if let ledger = account.personal {
                Section("Personal activity") {
                    if ledger.entries.isEmpty { Text("Use + to record your first deposit.") }
                    else {
                        Button("Remove latest activity", role:.destructive) { confirmUndo = true }
                            .confirmationDialog("Remove the latest dated entry and recalculate this portfolio?",isPresented:$confirmUndo,titleVisibility:.visible) {
                                Button("Remove latest entry", role:.destructive) {
                                    guard var current = account.personal, current.entries.last?.id == ledger.entries.last?.id else { return }
                                    current.removeLatest()
                                    do { try account.storePersonal(current) } catch { account.notice = error.localizedDescription }
                                }
                            }
                    }
                    ForEach(ledger.entries.reversed()) { entry in
                        VStack(alignment:.leading) {
                            LabeledContent(entry.kind.rawValue + (entry.symbol.isEmpty ? "" : " · " + entry.symbol),
                                           value:kes(NSDecimalNumber(decimal:entry.amount).doubleValue))
                            Text(entry.date + (entry.shares > 0 ? " · " + entry.shares.formatted() + " shares at the displayed price" : ""))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            Section("Ledger summary") {
                LabeledContent("Recorded fees",value:kes(data.fees))
                LabeledContent("Realized gain or loss",value:kes(data.realized))
            }
            NavigationLink("AI Assistance") { AssistantScreen(account:account,data:data) }
            if account.connected {
                Section {
                    NavigationLink("Import M-Pesa CSV") { StatementScreen(account:account) }
                }
            }
            if !data.statements.isEmpty {
                Section("M-Pesa records") {
                    ForEach(data.statements) { row in
                        if account.connected && row.status == "pending" {
                            NavigationLink(row.date + " · " + kes(Double(row.amountMinor)/100)) {
                                MatchStatement(row:row, symbols:data.instruments.map(\.ticker), account:account)
                            }
                        } else {
                            LabeledContent(row.description,value:row.status.capitalized)
                        }
                    }
                }
            }
            Section("Trades") {
                Picker("Trade side", selection: $side) {
                    ForEach(["All", "Buy", "Sell"], id: \.self) { Text($0).tag($0) }
                }.pickerStyle(.segmented)
                if filteredTrades.isEmpty { Text(data.trades.isEmpty ? "No trades recorded" : "No matching trades") }
                if !filteredTrades.isEmpty {
                    LabeledContent("Fees in selection", value: kes(filteredTrades.reduce(0) { $0 + $1.fee }))
                    Button("Export selection to CSV", systemImage: "square.and.arrow.up") { exporting = true }
                }
                if !exportNotice.isEmpty { Text(exportNotice).font(.caption) }
                ForEach(Array(filteredTrades.enumerated()),id:\.offset) { _,trade in
                        DisclosureGroup {
                            LabeledContent("Shares",value:trade.qty.formatted())
                            LabeledContent("Price per share",value:kes(trade.price))
                            LabeledContent("Fee",value:kes(trade.fee))
                        } label: {
                            VStack(alignment:.leading) {
                                LabeledContent(trade.ticker,value:kes(trade.total))
                                Text(trade.date+" · "+trade.side.capitalized).font(.caption)
                            }
                        }
                }
            }
            Section("Projected dividends") {
                if data.dividends.isEmpty { Text("No projected dividends in the next six months.") }
                ForEach(Array(data.dividends.enumerated()),id:\.offset) { _,d in LabeledContent(d.ticker+" · "+d.expectedPay,value:kes(d.net)) }
            }
            Section("Open items") {
                if data.openItems.isEmpty { Text("No open items") }
                ForEach(Array(data.openItems.enumerated()),id:\.offset) { _,item in
                    VStack(alignment:.leading) { Text(item.title); if let detail=item.detail { Text(detail).font(.caption) } }
                }
            }
        }.searchable(text:$search,prompt:"Filter trade ticker").navigationTitle("Records")
            .fileExporter(isPresented: $exporting, document: TradeCSV(trades: filteredTrades), contentType: .commaSeparatedText, defaultFilename: "Ziidi-Trades") { result in
                switch result {
                case .success: exportNotice = "CSV saved."
                case .failure(let error): exportNotice = error.localizedDescription
                }
            }
    }
}

private struct AssistantScreen: View {
    let account: AccountConnection
    let data: Dashboard
    @State private var onDevice = true
    @State private var question = ""
    @State private var answer = ""
    @State private var busy = false
    var body: some View {
        Form {
            if account.connected {
                Picker("Answer using",selection:$onDevice) {
                    Text("On this iPhone").tag(true); Text("Dashboard AI").tag(false)
                }
            }
            Section("Ask about this portfolio") {
                TextField("What drove my portfolio return?",text:$question,axis:.vertical)
                Button("Ask AI Assistance") {
                    busy = true
                    Task {
                        defer { busy = false }
                        do {
                            if onDevice {
                                let evidence = "Quote date: "+(data.date ?? "unknown") +
                                    ". Account: "+kes(data.summary.account)+". Cash: "+kes(data.summary.cash) +
                                    ". Open-position P&L: "+kes(data.summary.pl)+". Recorded fees: "+kes(data.fees)
                                if SystemLanguageModel.default.availability == .available {
                                    let session=LanguageModelSession(instructions:"Explain only the supplied dated portfolio evidence. Preserve figures exactly. If the question needs missing data, say which data is missing.")
                                    answer=try await session.respond(to:evidence+"\nQuestion: "+question).content
                                } else { answer="On-device AI is unavailable. Recorded figures follow.\n\n"+evidence }
                                return
                            }
                            struct Reply: Decodable { let text: String; let asOf: String? }
                            let bytes = try await account.request("/api/insights",body:["question":question])
                            let reply = try JSONDecoder().decode(Reply.self,from:bytes)
                            answer = [reply.asOf.map { "Quote date · "+$0 },reply.text].compactMap{$0}.joined(separator:"\n\n")
                        } catch { answer = error.localizedDescription }
                    }
                }.disabled(busy || question.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || question.count > 1200)
            }
            if busy { ProgressView() }
            if !answer.isEmpty { Text(answer).textSelection(.enabled) }
        }.navigationTitle("AI Assistance")
    }
}

private struct StatementScreen: View {
    struct Preview: Decodable {
        struct Row: Decodable, Identifiable { let id,date,description,currency:String; let amountMinor:Int }
        let transactions:[Row]
        let duplicateIds:[String]
    }
    let account: AccountConnection
    @State private var importing = false
    @State private var csv = ""
    @State private var preview: Preview?
    @State private var message = ""
    @State private var busy = false
    var body: some View {
        List {
            Button("Choose CSV for private account preview") { importing = true }
            if let preview {
                Section("\(preview.transactions.count) records · \(preview.duplicateIds.count) duplicates") {
                    ForEach(preview.transactions) { row in
                        VStack(alignment:.leading) {
                            LabeledContent(row.date,value:row.currency+" "+(Double(row.amountMinor)/100).formatted())
                            Text(row.description).font(.caption)
                            if preview.duplicateIds.contains(row.id) { Text("Already imported").font(.caption.bold()) }
                        }
                    }
                    Button("Confirm import into my account") {
                        busy = true
                        Task {
                            defer { busy = false }
                            do {
                                _ = try await account.request("/api/mpesa/import",body:["csv":csv,"consent":true])
                                self.preview=nil; csv=""; message="Statement imported."
                                do { try await account.reload() } catch { message += " Reload the portfolio for updated records." }
                            } catch { message=error.localizedDescription }
                        }
                    }
                }
            }
            if busy { ProgressView() }
            if !message.isEmpty { Text(message) }
        }.disabled(busy).navigationTitle("Statement import")
            .fileImporter(isPresented:$importing,allowedContentTypes:[.commaSeparatedText,.plainText]) { result in
                Task {
                    busy=true; preview=nil; csv=""; message=""
                    defer { busy=false }
                    do {
                        let url=try result.get()
                        let access=url.startAccessingSecurityScopedResource()
                        defer { if access { url.stopAccessingSecurityScopedResource() } }
                        let size=try url.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0
                        guard size<=100*1024 else { throw AppFailure("The statement exceeds the server’s 100 KB CSV limit.") }
                        let text=try String(contentsOf:url,encoding:.utf8)
                        let bytes=try await account.request("/api/mpesa/preview",body:["csv":text])
                        preview=try JSONDecoder().decode(Preview.self,from:bytes)
                        csv=text
                    } catch { message=error.localizedDescription }
                }
            }
    }
}

private struct MatchStatement: View {
    let row: Dashboard.Statement
    let symbols: [String]
    let account: AccountConnection
    @State private var action = "cash"
    @State private var ticker = ""
    @State private var quantity = ""
    @State private var price = ""
    @State private var confirm = false
    @State private var working = false
    @State private var message = ""
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Form {
            Section(row.date) {
                Text(row.description)
                Text(kes(Double(row.amountMinor)/100))
            }
            Section("Record as") {
                Picker("Mapping",selection:$action) {
                    Text("Cash adjustment").tag("cash"); Text("Trade").tag("trade"); Text("Ignore").tag("ignore")
                }
                if action == "trade" {
                    Picker("Ticker",selection:$ticker) { Text("Select").tag(""); ForEach(symbols,id:\.self) { Text($0).tag($0) } }
                    TextField("Whole shares",text:$quantity).keyboardType(.numberPad)
                    TextField("Price per share (KSh)",text:$price).keyboardType(.decimalPad)
                }
                Button("Review mapping") { confirm=true }
                    .disabled(working || (action=="trade" && (ticker.isEmpty || (Int(quantity) ?? 0)<1 || (Double(price) ?? 0)<=0)))
            }
            if !message.isEmpty { Text(message) }
        }.navigationTitle("Reconcile record")
            .confirmationDialog("Apply this mapping to your portfolio ledger?",isPresented:$confirm,titleVisibility:.visible) {
                Button("Apply "+action+" mapping") {
                    working=true
                    Task {
                        defer { working=false }
                        var decision:[String:Any] = ["id":row.id,"action":action]
                        if action == "trade", let qty=Int(quantity), let unit=Double(price) {
                            decision["ticker"]=ticker; decision["qty"]=qty; decision["price"]=unit
                            decision["side"]=row.amountMinor<0 ? "buy" : "sell"
                        }
                        do {
                            _ = try await account.request("/api/mpesa/reconcile",body:["confirm":true,"decisions":[decision]])
                            do { try await account.reload() } catch { account.notice="Mapping saved. Reload to update records." }
                            dismiss()
                        } catch { message=error.localizedDescription }
                    }
                }
            }
    }
}

private struct TradeCSV: FileDocument {
    static var readableContentTypes: [UTType] { [.commaSeparatedText] }
    let bytes: Data

    init(trades: [Dashboard.Trade]) {
        func field(_ text: String) -> String {
            let first = text.trimmingCharacters(in: .whitespacesAndNewlines).first
            let safe = first.map { "=+-@".contains($0) } == true ? "'" + text : text
            return "\"" + safe.replacingOccurrences(of: "\"", with: "\"\"") + "\""
        }
        let records = trades.map { trade in
            [field(trade.date),field(trade.ticker),field(trade.side),String(trade.qty),
             String(trade.price),String(trade.fee),String(trade.total)].joined(separator: ",")
        }
        bytes = Data((["date,ticker,side,shares,price_kes,fee_kes,total_kes"] + records).joined(separator: "\r\n").utf8)
    }

    init(configuration: ReadConfiguration) throws {
        guard let contents = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        bytes = contents
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: bytes)
    }
}
