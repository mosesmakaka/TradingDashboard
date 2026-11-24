import SwiftUI
import UniformTypeIdentifiers
import WidgetKit
import FoundationModels

struct MarketScreen: View {
    let data: Dashboard
    @ObservedObject var account: AccountConnection
    @State private var widgetNotice = ""
    @State private var search = ""
    @State private var pinnedOnly = false
    @AppStorage(WidgetWatchlist.watchlistKey) private var saved = Data()
    @AppStorage(WidgetWatchlist.preference) private var widgetEnabled = false
    @ObservedObject private var route = PortfolioNavigation.shared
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
            if !pinnedOnly && search.isEmpty {
                Section {
                    NavigationLink {
                        MarketBrief(data: data, account: account)
                    } label: {
                        Label("Market brief", systemImage: "newspaper")
                    }
                    if account.connected {
                        NavigationLink {
                            ResearchLab(account: account)
                        } label: {
                            Label("Research lab", systemImage: "chart.xyaxis.line")
                        }
                        NavigationLink {
                            TradingMonitor(account: account)
                        } label: {
                            Label("Alerts and broker orders", systemImage: "bell.badge")
                        }
                    }
                }
            }
            if pinnedOnly {
                Section {
                    Toggle("Show watchlist on Home Screen", isOn: Binding(get: { widgetEnabled }, set: setWidgetSharing))
                    if !widgetNotice.isEmpty {
                        Text(widgetNotice).font(.footnote).foregroundStyle(.secondary)
                    }
                } footer: {
                    Text("Shares pinned tickers, their dated quotes and recent quote history with the Ziidi Watchlist widget.")
                }
            }
            if results.isEmpty {
                if pinnedOnly && search.isEmpty {
                    ContentUnavailableView {
                        Label("No pinned instruments", systemImage: "star")
                    } description: {
                        Text("Pin instruments from the market list to keep their recorded prices here.")
                    } actions: {
                        Button("Browse instruments") { pinnedOnly = false }
                    }
                } else {
                    ContentUnavailableView("No matching instruments", systemImage: "magnifyingglass")
                }
            }
            ForEach(results) { stock in
                NavigationLink {
                    List {
                        Section(stock.name) {
                            LabeledContent("Price",value:stock.price.map(kes) ?? "Unavailable")
                            LabeledContent("Quote date",value:stock.date ?? "Unknown")
                            if !stock.sector.isEmpty { LabeledContent("Sector",value:stock.sector) }
                            watchlistButton(stock)
                        }
                        ListingNews(stock:stock)
                        NavigationLink("Compare recorded prices") { HistoryScreen(points:stock.history,title:stock.ticker) }
                    }.navigationTitle(stock.ticker)
                } label: {
                    HStack(spacing:12) {
                        ListingMark(ticker:stock.ticker)
                        VStack(alignment: .leading, spacing: 4) {
                            LabeledContent {
                                Text(stock.price.map(kes) ?? "Unavailable")
                                    .monospacedDigit().foregroundStyle(.primary)
                            } label: {
                                HStack(spacing: 5) {
                                    Text(stock.ticker).font(.headline)
                                    if pins.contains(stock.id) {
                                        Image(systemName: "star.fill")
                                            .imageScale(.small).foregroundStyle(.teal)
                                            .accessibilityLabel("On watchlist")
                                    }
                                }
                            }
                            Text(stock.name).font(.subheadline).foregroundStyle(.secondary)
                            if let date = stock.date {
                                Text("Quote dated " + date).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                    .padding(.vertical, 4)
                }
                .swipeActions(allowsFullSwipe: false) {
                    watchlistButton(stock).tint(.teal)
                }
                .accessibilityAction(named: pins.contains(stock.id) ? Text("Remove from watchlist") : Text("Add to watchlist")) {
                    togglePin(stock.id)
                }
            }
        }
        .searchable(text: $search, prompt: "Ticker or company")
        .navigationTitle("Market")
        .onChange(of: route.watchlistRequested, initial: true) {
            guard route.watchlistRequested else { return }
            pinnedOnly = true
            search = ""
            route.watchlistRequested = false
        }
    }

    private func watchlistButton(_ stock: Dashboard.Instrument) -> some View {
        let pinned = pins.contains(stock.id)
        return Button(pinned ? "Remove from watchlist" : "Add to watchlist",
                      systemImage: pinned ? "star.slash" : "star") {
            togglePin(stock.id)
        }
    }

    private func togglePin(_ id: String) {
        var next = pins
        if next.remove(id) == nil { next.insert(id) }
        if let encoded = try? JSONEncoder().encode(next) { saved = encoded }
        guard widgetEnabled else { return }
        do {
            try WidgetWatchlist.publish(data, pins: next)
            widgetNotice = ""
        } catch { widgetNotice = error.localizedDescription }
    }

    private func setWidgetSharing(_ enabled: Bool) {
        do {
            try WidgetWatchlist.publish(enabled ? data : nil, pins: pins)
            widgetEnabled = enabled
            widgetNotice = ""
        } catch { widgetNotice = error.localizedDescription }
    }
}

extension WidgetWatchlist {
    static func sync(_ data: Dashboard?) {
        guard UserDefaults.standard.bool(forKey: preference) else { return }
        let saved = UserDefaults.standard.data(forKey: watchlistKey) ?? Data()
        let pins = (try? JSONDecoder().decode(Set<String>.self, from: saved)) ?? []
        do { try publish(data, pins: pins) }
        catch { NSLog("Watchlist widget snapshot could not be updated.") }
    }

    static func publish(_ data: Dashboard?, pins: Set<String>) throws {
        guard let url = fileURL() else {
            throw AppFailure("The watchlist widget requires a build with App Groups enabled.")
        }
        let quotes = data?.instruments.compactMap { stock -> Quote? in
            guard pins.contains(stock.ticker) else { return nil }
            let recorded = stock.history.suffix(12)
            let date = stock.date.flatMap { stamp -> String? in
                if stamp.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil { return stamp }
                let parser = ISO8601DateFormatter()
                parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                var observed = parser.date(from: stamp)
                if observed == nil {
                    parser.formatOptions = [.withInternetDateTime]
                    observed = parser.date(from: stamp)
                }
                let nairobi = TimeZone(identifier: "Africa/Nairobi")!
                return observed?.formatted(Date.ISO8601FormatStyle(dateSeparator: .dash, timeZone: nairobi).year().month().day())
            }
            let change: Double?
            if let latest = recorded.last, let prior = recorded.dropLast().last,
               date == latest.date, let price = stock.price, price == latest.value,
               let previous = prior.value, previous > 0 {
                change = price / previous - 1
            } else {
                change = nil
            }
            return Quote(ticker: stock.ticker, price: stock.price, date: date, change: change,
                         history: recorded.map(\.value))
        } ?? []
        let ranked = quotes.sorted {
            let lhs = $0.change.map(abs) ?? -1
            let rhs = $1.change.map(abs) ?? -1
            if lhs != rhs { return lhs > rhs }
            if ($0.price != nil) != ($1.price != nil) { return $0.price != nil }
            return $0.ticker < $1.ticker
        }
        let snapshot = WidgetWatchlist(
            quotes: Array(ranked.prefix(6)), total: ranked.count,
            isSample: data?.source == "Synthetic demonstration quotes"
        )
        if let existing = try? Data(contentsOf: url),
           (try? JSONDecoder().decode(WidgetWatchlist.self, from: existing)) == snapshot { return }
        try JSONEncoder().encode(snapshot).write(to: url, options: .atomic)
        WidgetCenter.shared.reloadTimelines(ofKind: kind)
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
    @State private var confirmStatementRemoval = false
    @State private var removingStatements = false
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
                    NavigationLink("Portfolio performance") { PerformanceReportScreen(account: account) }
                    NavigationLink("Historical journal") { PerformanceJournal(account: account, receipts: data.statements) }
                    NavigationLink("Import M-Pesa CSV") { StatementScreen(account:account) }
                    if !data.statements.isEmpty {
                        Button("Delete imported M-Pesa records", role: .destructive) { confirmStatementRemoval = true }
                            .disabled(removingStatements)
                            .confirmationDialog("Delete all imported M-Pesa records and reverse their applied ledger effects?",
                                                isPresented: $confirmStatementRemoval, titleVisibility: .visible) {
                                Button("Delete imported records", role: .destructive) {
                                    Task { await removeStatements() }
                                }
                            }
                    }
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

    @MainActor private func removeStatements() async {
        guard !removingStatements else { return }
        removingStatements = true
        defer { removingStatements = false }
        do {
            _ = try await account.request("/api/mpesa/delete", body: ["confirm": true])
            do { try await account.reload() }
            catch { account.notice = "Imported records were deleted. Reload to refresh the portfolio." }
        } catch { account.notice = error.localizedDescription }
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

private struct ListingMark: View {
    let ticker: String
    private static let domains = ["KPLC":"kplc.co.ke","SCOM":"safaricom.co.ke","ABSA":"absabank.co.ke"]
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius:12).fill(.teal.opacity(0.13))
            Text(String(ticker.prefix(4))).font(.caption2.bold()).foregroundStyle(.primary)
            if let domain = Self.domains[ticker], let url = URL(string:"https://www.google.com/s2/favicons?domain="+domain+"&sz=128") {
                AsyncImage(url:url) { image in
                    image.resizable().scaledToFit().padding(6).background(.white).clipShape(.rect(cornerRadius:12))
                } placeholder: { Color.clear }
            }
        }.frame(width:44,height:44).accessibilityHidden(true)
    }
}

private struct NewsItem: Identifiable {
    let title: String
    let url: URL
    let date: Date?
    var id: URL { url }

    func matches(_ stock: Dashboard.Instrument) -> Bool {
        let aliases = ["KPLC": ["Kenya Power"], "SCOM": ["Safaricom"], "ABSA": ["Absa"], "KPC": ["Kenya Pipeline"], "EQTY": ["Equity Bank", "Equity Group"]]
        let names = (aliases[stock.ticker] ?? []) + [stock.name, stock.ticker].filter { $0.count >= 3 }
        return names.contains { name in
            title.range(of: #"(?i)\b"# + NSRegularExpression.escapedPattern(for: name) + #"\b"#,
                        options: .regularExpression) != nil
        }
    }

}

private final class BusinessFeed: NSObject, XMLParserDelegate {
    var items: [NewsItem] = []
    private var fields: [String:String] = [:]
    private var active = false
    private var key = ""
    private let dates: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier:"en_US_POSIX")
        formatter.dateFormat = "EEE, dd MMM yyyy HH:mm:ss Z"
        return formatter
    }()
    func parser(_ parser: XMLParser, didStartElement elementName:String, namespaceURI:String?, qualifiedName:String?, attributes:[String:String]) {
        if elementName == "item" { fields = [:]; active = true }
        key = elementName
    }
    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if active && ["title","link","pubDate"].contains(key) { fields[key,default:""] += string }
    }
    func parser(_ parser: XMLParser, foundCDATA data: Data) {
        self.parser(parser,foundCharacters:String(decoding:data,as:UTF8.self))
    }
    func parser(_ parser: XMLParser, didEndElement elementName:String, namespaceURI:String?, qualifiedName:String?) {
        key = ""
        guard elementName == "item" else { return }
        active = false
        guard let title = fields["title"]?.trimmingCharacters(in:.whitespacesAndNewlines), !title.isEmpty,
              let raw = fields["link"]?.trimmingCharacters(in:.whitespacesAndNewlines),
              let url = URL(string:raw),url.scheme == "https",
              ["www.businessdailyafrica.com","businessdailyafrica.com"].contains(url.host ?? "") else { return }
        items.append(NewsItem(title:title,url:url,date:fields["pubDate"].flatMap { dates.date(from:$0.trimmingCharacters(in:.whitespacesAndNewlines)) }))
    }
}

private actor NewsDesk {
    static let shared = NewsDesk()
    private var cache: (Date,[NewsItem])?
    func headlines(force: Bool = false) async throws -> [NewsItem] {
        if !force, let cache,Date().timeIntervalSince(cache.0)<900 { return cache.1 }
        let endpoint = URL(string:"https://www.businessdailyafrica.com/service/rss/bd/1939132/feed.rss")!
        let (data,response) = try await URLSession.shared.data(from:endpoint)
        guard let http=response as? HTTPURLResponse,(200..<300).contains(http.statusCode),data.count<3_000_000 else { throw AppFailure("Feed unavailable.") }
        let feed=BusinessFeed(), parser=XMLParser(data:data)
        parser.delegate=feed
        guard parser.parse(), !feed.items.isEmpty else { throw AppFailure("Feed unavailable.") }
        var seen=Set<URL>()
        let articles=feed.items.filter { seen.insert($0.url).inserted }
        cache=(Date(),articles)
        return articles
    }
}

private struct MarketBrief: View {
    let data: Dashboard
    @ObservedObject var account: AccountConnection
    @State private var articles: [NewsItem] = []
    @State private var loading = false
    @State private var newsUnavailable = false
    @State private var pinnedNewsOnly = false
    @AppStorage(WidgetWatchlist.watchlistKey) private var savedPins = Data()

    private var visibleArticles: [NewsItem] {
        guard pinnedNewsOnly else { return Array(articles.prefix(8)) }
        let pins = (try? JSONDecoder().decode(Set<String>.self, from: savedPins)) ?? []
        let stocks = data.instruments.filter { pins.contains($0.ticker) }
        return Array(articles.filter { item in stocks.contains { item.matches($0) } }.prefix(8))
    }

    private let photo = URL(string: "https://upload.wikimedia.org/wikipedia/commons/f/fe/The_modern_skyline_of_Nairobi.jpg")!

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 0) {
                    AsyncImage(url: photo) { phase in
                        if let image = phase.image {
                            image.resizable().scaledToFill()
                        } else {
                            Image("PortfolioGlass.jpg").resizable().scaledToFill()
                        }
                    }
                    .frame(height: 150).frame(maxWidth: .infinity)
                    .clipped().accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Nairobi market brief").font(.title2.bold())
                        Text(data.date.map { "Latest saved quote session · " + $0 } ?? "No saved quote session")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    .padding()
                }
                .background(.background)
                .clipShape(.rect(cornerRadius: 20))
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
            if account.connected {
                Section("Track the market") {
                    NavigationLink { ResearchLab(account: account) } label: {
                        Label("Research lab", systemImage: "chart.line.uptrend.xyaxis")
                    }
                    NavigationLink { TradingMonitor(account: account) } label: {
                        Label("Alerts and broker orders", systemImage: "bell.badge")
                    }
                }
            }
            Section("Business Daily headlines") {
                Picker("Headlines", selection: $pinnedNewsOnly) {
                    Text("All headlines").tag(false)
                    Text("Watchlist").tag(true)
                }
                .pickerStyle(.segmented)
                if loading && articles.isEmpty { ProgressView("Loading headlines") }
                if newsUnavailable {
                    Text(articles.isEmpty ? "The publisher feed is unavailable." : "Refresh failed. Showing the last loaded headlines.")
                        .foregroundStyle(.secondary)
                    Button("Retry headlines") { Task { await load() } }
                }
                if !loading && !articles.isEmpty && visibleArticles.isEmpty {
                    Text("No recent headlines mention a pinned instrument.").foregroundStyle(.secondary)
                }
                ForEach(visibleArticles) { article in
                    Link(destination: article.url) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(article.title).font(.headline).foregroundStyle(.primary)
                            Text(article.date?.formatted(date: .abbreviated, time: .omitted) ?? "Business Daily")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            Section("Sources") {
                Link("Business Daily Africa", destination: URL(string: "https://www.businessdailyafrica.com/")!)
                Link("NSE listed company announcements", destination: URL(string: "https://www.nse.co.ke/listed-company-announcements/")!)
                Link("NSE corporate actions", destination: URL(string: "https://www.nse.co.ke/corporate-actions/")!)
                Link("Nairobi photo by Nbi101 · CC BY-SA 4.0", destination: URL(string: "https://commons.wikimedia.org/wiki/File:The_modern_skyline_of_Nairobi.jpg")!)
            }
        }
        .navigationTitle("Market brief")
        .task { await load() }
        .refreshable { await load(force: true) }
    }

    @MainActor private func load(force: Bool = false) async {
        guard !loading else { return }
        loading = true
        newsUnavailable = false
        defer { loading = false }
        do {
            articles = try await NewsDesk.shared.headlines(force: force)
        } catch {
            if !Task.isCancelled { newsUnavailable = true }
        }
    }
}

private struct ListingNews: View {
    let stock: Dashboard.Instrument
    @State private var articles: [NewsItem] = []
    @State private var status = "Checking Business Daily…"
    @State private var attempt = 0
    private var archive: (String,String,String)? {
        switch stock.ticker {
        case "ABSA": return ("Absa lifts dividend 17pc on net profit growth to Sh22.9bn","4 Mar 2026","https://www.businessdailyafrica.com/bd/corporate/companies/absa-lifts-dividend-17pc-on-net-profit-growth-to-sh22-9bn-5379836")
        case "KPLC": return ("Kenya Power dividend up 43pc as profit declines","7 Oct 2025","https://www.businessdailyafrica.com/bd/corporate/industry/kenya-power-dividend-up-43pc-as-profit-declines-5220700")
        default: return nil
        }
    }
    var body: some View {
        Section("Related coverage") {
            ForEach(articles) { story in
                Link(destination:story.url) {
                    VStack(alignment:.leading,spacing:5) {
                        Text(story.title).font(.headline).foregroundStyle(.primary)
                        Text(["Business Daily",story.date?.formatted(date:.abbreviated,time:.omitted)].compactMap{$0}.joined(separator:" · ")).font(.caption)
                    }
                }
            }
            if articles.isEmpty { Text(status).font(.subheadline).foregroundStyle(.secondary) }
            if let archive, let url=URL(string:archive.2), !articles.contains(where: { $0.url == url }) {
                Link(destination:url) {
                    VStack(alignment:.leading,spacing:5) {
                        Text(archive.0).foregroundStyle(.primary)
                        Text("Business Daily archive · "+archive.1).font(.caption)
                    }
                }
            }
            if status == "Publisher feed unavailable." {
                Button("Retry") { attempt += 1 }
            }
        }.task(id:stock.ticker+"-"+String(attempt)) {
            articles=[]; status="Checking Business Daily…"
            do {
                let all = try await NewsDesk.shared.headlines()
                try Task.checkCancellation()
                articles = Array(all.filter { $0.matches(stock) }.prefix(5))
                status="No matching headlines in the recent feed."
            } catch { if !Task.isCancelled { status="Publisher feed unavailable." } }
        }
    }
}

private struct PerformanceReportScreen: View {
    let account: AccountConnection
    @State private var from = Calendar(identifier: .gregorian).date(byAdding: .month, value: -1, to: .now) ?? .now
    @State private var to = Date.now
    @State private var report: Report?
    @State private var errorMessage: String?
    @State private var submitting = false

    private let nairobi = TimeZone(identifier: "Africa/Nairobi")!

    var body: some View {
        Form {
            Section("Reporting period") {
                DatePicker("Start date", selection: $from, in: ...Date.now, displayedComponents: .date)
                DatePicker("End date", selection: $to, in: ...Date.now, displayedComponents: .date)
                Button("Calculate performance") { Task { await load() } }
                    .disabled(submitting || dateKey(from) >= dateKey(to))
                if submitting { ProgressView("Loading report") }
                if let errorMessage { Text(errorMessage).foregroundStyle(.secondary) }
            }
            .environment(\.timeZone, nairobi)
            .onChange(of: from) { report = nil; errorMessage = nil }
            .onChange(of: to) { report = nil; errorMessage = nil }
            if let report {
                Section("Performance") {
                    if let notice = report.notice { Text(notice).foregroundStyle(.secondary) }
                    LabeledContent("Period earnings", value: report.money(report.gainMinor))
                    LabeledContent("Period return", value: report.returnPct.map {
                        ($0 / 100).formatted(.percent.precision(.fractionLength(2)))
                    } ?? "Unavailable")
                    LabeledContent("Net deposits", value: report.money(report.netExternalFlowMinor))
                    LabeledContent("Dividends", value: report.money(report.dividendsMinor))
                    LabeledContent("Fees", value: report.money(report.feesMinor))
                    LabeledContent("Taxes", value: report.money(report.taxesMinor))
                    Text("Modified Dietz estimate using end-of-day cash flows. The return covers the selected period.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if let points = report.points, !points.isEmpty {
                    Section("Dated valuations") {
                        ForEach(points.reversed()) { point in
                            VStack(alignment: .leading) {
                                LabeledContent(point.date, value: report.money(point.equityMinor))
                                Text("Cash: " + report.money(point.cashMinor))
                                    .font(.caption).foregroundStyle(.secondary)
                                if !point.missing.isEmpty {
                                    Text("Missing quotes: " + point.missing.joined(separator: ", "))
                                        .font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Portfolio performance")
    }

    private func dateKey(_ date: Date) -> String {
        date.formatted(Date.ISO8601FormatStyle(dateSeparator: .dash, timeZone: nairobi).year().month().day())
    }

    @MainActor private func load() async {
        guard !submitting else { return }
        let start = dateKey(from), end = dateKey(to)
        submitting = true
        report = nil
        errorMessage = nil
        defer { submitting = false }
        do {
            let bytes = try await account.request("/api/v1/ledger/performance?from=\(start)&to=\(end)")
            let result = try JSONDecoder().decode(Report.self, from: bytes)
            if start == dateKey(from), end == dateKey(to) { report = result }
        } catch {
            if start == dateKey(from), end == dateKey(to) { errorMessage = error.localizedDescription }
        }
    }

    private struct Report: Decodable {
        struct Point: Decodable, Identifiable {
            let date: String
            let cashMinor: Int
            let equityMinor: Int?
            let missing: [String]
            var id: String { date }
        }

        let currency, status: String
        let date: String?
        let gainMinor, netExternalFlowMinor, dividendsMinor, feesMinor, taxesMinor: Int?
        let returnPct: Double?
        let points: [Point]?

        func money(_ minor: Int?) -> String {
            minor.map { (Double($0) / 100).formatted(.currency(code: currency)) } ?? "Unavailable"
        }

        var notice: String? {
            let message: String
            switch status {
            case "ok": return nil
            case "opening_statement_required": message = "Add an opening statement dated on or before the start date to the dashboard’s historical journal."
            case "statement_mismatch": message = "The journal balances differ from a recorded statement."
            case "fractional_or_unsupported_split": message = "The journal contains a split that could not be applied to whole shares."
            case "invalid_trade": message = "Review the trade details in the historical journal."
            case "invalid_inventory": message = "A trade would leave a negative or unsupported share balance."
            case "receipt_classification_required": message = "Classify the reconciled cash receipt in the historical journal."
            case "invalid_amount", "invalid_cash_balance", "valuation_out_of_range", "period_totals_out_of_range":
                message = "Review the journal amounts and balances for this period."
            case "missing_endpoint_quotes": message = "Choose start and end dates with observed quotes for all open holdings."
            case "nonpositive_weighted_capital": message = "A return percentage requires positive weighted capital."
            default: message = "The journal could not calculate a complete report."
            }
            return date.map { "\(message) (\($0))" } ?? message
        }
    }
}
