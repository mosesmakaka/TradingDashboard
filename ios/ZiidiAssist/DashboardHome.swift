import AuthenticationServices
import Charts
import SwiftUI
import UniformTypeIdentifiers

struct DashboardHome: View {
    @StateObject private var account = AccountConnection()
    @ObservedObject private var route = PortfolioNavigation.shared
    @State private var showAccount = false
    @State private var localSource = "Sample portfolio"
    @Environment(\.scenePhase) private var phase
    var body: some View {
        Group {
            if let data = account.dashboard {
                TabView(selection:$route.tab) {
                    Tab("Portfolio", systemImage: "chart.xyaxis.line",value:"portfolio") {
                        NavigationStack {
                            PortfolioOverview(data: data, source: account.connected ? "Connected account" : localSource)
                                .toolbar { accountButton }
                                .navigationDestination(isPresented:$route.replayRequested) { HistoryScreen(points:data.daily,title:"Portfolio Replay") }
                                .refreshable { if account.connected { await refresh() } }
                        }
                    }
                    Tab("Market", systemImage: "chart.bar.xaxis",value:"market") { NavigationStack { MarketScreen(data: data).toolbar { accountButton } } }
                    Tab("Records", systemImage: "list.bullet.rectangle",value:"records") { NavigationStack { RecordsScreen(data: data, account: account).toolbar { accountButton } } }
                }.id(account.generation)
            } else {
                VStack(spacing: 20) {
                    Image(systemName: "chart.xyaxis.line").font(.largeTitle).foregroundStyle(.teal)
                    Text("Ziidi Assist").font(.largeTitle.bold())
                    if account.connected {
                        Button("Reload portfolio") { Task { await refresh() } }
                    } else {
                        Button("Open sample portfolio") { sample() }.buttonStyle(.glassProminent)
                    }
                    Button("Account and data") { showAccount = true }.buttonStyle(.glass)
                }
            }
        }
        .onChange(of: phase) { previous, next in
            if previous == .background && next == .active && account.connected && !account.busy {
                Task { await refresh() }
            }
        }
        .tint(.teal)
        .overlay { if phase != .active { Rectangle().fill(.background).ignoresSafeArea().overlay { Label("Ziidi Assist", systemImage:"lock.fill") } } }
        .sheet(isPresented: $showAccount) { AccountScreen(account: account, localSource: $localSource) }
        .alert("Ziidi Assist", isPresented: Binding(get: { account.notice != nil && !showAccount }, set: { if !$0 { account.notice = nil } })) { Button("OK") {} } message: { Text(account.notice ?? "") }
    }
    private var accountButton: some View { Button("Account", systemImage:"person.crop.circle") { showAccount = true } }
    private func refresh() async {
        do { try await account.reload() } catch { account.notice = error.localizedDescription }
    }
    private func sample() {
        do {
            let urls = try ["SamplePortfolio", "SamplePrices"].map { name in
                guard let url = Bundle.main.url(forResource: name, withExtension: "json") else { throw AppFailure("Sample unavailable.") }
                return try Data(contentsOf: url)
            }
            account.dashboard = try Dashboard.load(urls[0], urls[1])
            localSource = "Sample portfolio"
        } catch { account.notice = error.localizedDescription }
    }
}

private struct AccountScreen: View {
    @ObservedObject var account: AccountConnection
    @Binding var localSource: String
    @Environment(\.authorizationController) private var controller
    @Environment(\.dismiss) private var dismiss
    @State private var accountSpecific = false
    @State private var email = ""
    @State private var importing = false
    var body: some View {
        NavigationStack {
            Form {
                if account.connected {
                    Section("Dashboard account") {
                        Button("Refresh saved portfolio") { run { try await account.reload() } }
                        Button("Fetch latest market quotes") { run { _ = try await account.request("/api/refresh", body: [:]); try await account.reload() } }
                        Button("Sign out", role: .destructive) { run {
                            do { _ = try await account.request("/auth/logout", body: [:]) }
                            catch { account.reset(); throw error }
                            account.reset()
                        } }
                    }
                } else {
                    Section("Existing dashboard passkey") {
                        Toggle("Account-specific passkey", isOn: $accountSpecific)
                        if accountSpecific {
                            TextField("Email (leave blank for original owner)", text: $email).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                        }
                        Button("Sign in with passkey", systemImage:"person.badge.key") { run {
                            try await account.signIn(using: controller, email: email, discover: !accountSpecific)
                        } }
                    }
                    Section("Open local dashboard data") {
                        Button("Choose portfolio and prices files", systemImage:"folder") { importing = true }
                        Text("Select both dashboard JSON files from Files. They are read on this device for this session.").font(.footnote)
                        if account.dashboard != nil { Button("Close local portfolio") { account.reset(); dismiss() } }
                    }
                }
                if account.busy { ProgressView() }
                if let notice = account.notice { Text(notice).foregroundStyle(.secondary) }
            }.disabled(account.busy).navigationTitle("Account and data")
                .toolbar { Button("Done") { dismiss() }.disabled(account.busy) }
                .interactiveDismissDisabled(account.busy)
                .fileImporter(isPresented: $importing, allowedContentTypes: [.json], allowsMultipleSelection: true) { result in
                    run {
                        let urls = try result.get()
                        guard urls.count == 2 else { throw AppFailure("Choose both JSON files together.") }
                        let data = try await Task.detached {
                            var portfolio: Data?, prices: Data?
                            for url in urls {
                                let access = url.startAccessingSecurityScopedResource()
                                defer { if access { url.stopAccessingSecurityScopedResource() } }
                                let bytes = try Data(contentsOf: url)
                                let file = try JSONSerialization.jsonObject(with: bytes) as? [String:Any]
                                if file?["trades"] != nil { portfolio = bytes }
                                if file?["snapshots"] != nil { prices = bytes }
                            }
                            guard let portfolio, let prices else { throw AppFailure("One portfolio and one price history are required.") }
                            return try Dashboard.load(portfolio, prices)
                        }.value
                        account.reset()
                        account.dashboard = data
                        localSource = "Local portfolio"
                    }
                }
        }
    }
    private func run(_ operation: @escaping @MainActor () async throws -> Void) {
        guard !account.busy else { return }
        account.busy = true
        account.notice = nil
        Task {
            defer { account.busy = false }
            do { try await operation(); dismiss() } catch { account.notice = error.localizedDescription }
        }
    }
}

private struct PortfolioOverview: View {
    let data: Dashboard
    let source: String
    @State private var currency = "KES"
    private var balance: String {
        guard currency != "KES", let rate = data.fx[currency], rate > 0, data.fxDate != nil else { return kes(data.summary.account) }
        return (data.summary.account/rate).formatted(.currency(code:currency))
    }
    var body: some View {
        List {
            Section {
                VStack(alignment:.leading, spacing:9) {
                    Text(source).font(.caption.bold()).foregroundStyle(.teal)
                    Text(balance).font(.system(.largeTitle, design:.rounded).bold()).minimumScaleFactor(0.65)
                    Text("Account value · " + (data.date ?? "No saved session")).font(.subheadline)
                }.padding(.vertical,10)
                if let fxDate=data.fxDate {
                    Picker("Display currency", selection:$currency) {
                        Text("KES").tag("KES")
                        ForEach(["USD","EUR"].filter { (data.fx[$0] ?? 0)>0 },id:\.self) { Text($0).tag($0) }
                    }
                    if currency != "KES" { Text("Conversion dated "+fxDate).font(.caption) }
                }
                LabeledContent("Available cash", value:kes(data.summary.cash))
                LabeledContent("Shares", value:kes(data.summary.holdings))
                LabeledContent("Shares vs cost", value:kes(data.summary.pl))
            }
            Section("Closing brief") {
                if let last = data.daily.last, let previous = data.daily.dropLast().last, let a = previous.value, let b = last.value {
                    Text("Share value moved by \(kes(b-a)) between \(previous.date) and \(last.date). This includes changes in shares held.")
                } else { Text("Two fully quoted sessions are needed for a comparison.") }
                NavigationLink("Replay saved sessions") { HistoryScreen(points:data.daily, title:"Share value") }
                NavigationLink("Explain unrealized gain or loss") { WaterfallScreen(data:data) }
                if !data.rows.isEmpty { NavigationLink("Stress test holdings") { RiskScreen(data:data) } }
                if source == "Sample portfolio" { NavigationLink("Explore sample cash-flow replay") { PortfolioReplay() } }
            }
            if data.summary.account > 0, data.summary.cash >= 0 {
                Section("Account allocation") {
                    Chart {
                        ForEach(data.rows) { row in
                            SectorMark(angle:.value("Value",row.val),innerRadius:.ratio(0.64),angularInset:1)
                                .foregroundStyle(by:.value("Asset",row.ticker))
                        }
                        if data.summary.cash > 0 {
                            SectorMark(angle:.value("Value",data.summary.cash),innerRadius:.ratio(0.64),angularInset:1)
                                .foregroundStyle(by:.value("Asset","Cash"))
                        }
                    }.frame(height:160)
                }
            }
            Section("Holdings") {
                if data.rows.isEmpty { Text("No open positions") }
                ForEach(data.rows) { row in
                    NavigationLink {
                        List {
                            LabeledContent("Shares", value:row.shares.formatted())
                            LabeledContent("Average cost", value:kes(row.avg))
                            LabeledContent("Price", value:kes(row.px))
                            LabeledContent("Value", value:kes(row.val))
                            LabeledContent("Gain or loss", value:kes(row.pl))
                            Text(row.estimated ? "Estimated from last trade" : "Quote dated " + (row.quoteDate ?? data.date ?? "unknown"))
                            if let instrument = data.instruments.first(where: { $0.id == row.id }) {
                                NavigationLink("Price history") { HistoryScreen(points:instrument.history,title:row.ticker) }
                            }
                        }.navigationTitle(row.ticker)
                    } label: { LabeledContent(row.ticker, value:kes(row.val)) }
                }
            }
            Section("Source") { Text(source == "Sample portfolio" ? "Synthetic demonstration quotes" : data.source ?? "Source unavailable") }
        }.navigationTitle("Portfolio")
    }
}

struct HistoryScreen: View {
    let points: [Dashboard.Point]
    let title: String
    @State private var end: String?
    @State private var start: String?
    @State private var comparing = false
    @Namespace private var controls
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var selected: Dashboard.Point? { points.first { $0.date == end } ?? points.last }
    private var earlier: [Dashboard.Point] { points.filter { $0.date < (selected?.date ?? "") } }
    private var first: Dashboard.Point? { earlier.first { $0.date == start } ?? earlier.last }
    var body: some View {
        List {
            if let selected {
                Section {
                    Text(selected.value.map(kes) ?? "Quote unavailable").font(.title.bold())
                    Chart {
                        ForEach(points) { point in
                            if let value = point.value {
                                PointMark(x:.value("Session",point.date),y:.value("KSh",value)).foregroundStyle(.teal)
                            }
                        }
                        RuleMark(x:.value("Selected",selected.date)).foregroundStyle(.secondary)
                    }.frame(height:170).chartXAxis(.hidden)
                        .chartXSelection(value:$end)
                    Picker("Ending session", selection: Binding(get:{selected.date},set:{end=$0})) {
                        ForEach(points) { Text($0.date).tag($0.date) }
                    }
                    GlassEffectContainer {
                        Button(comparing ? "Done comparing" : "Compare sessions",systemImage:"calendar") {
                            withAnimation(reduceMotion ? nil : .smooth) { comparing.toggle() }
                        }.buttonStyle(.glass).glassEffectID("comparison",in:controls)
                    }
                    if comparing, let first {
                        Picker("Compare from", selection:Binding(get:{first.date},set:{start=$0})) {
                            ForEach(earlier) { Text($0.date).tag($0.date) }
                        }
                        LabeledContent("Change",value:first.value.flatMap { a in selected.value.map { kes($0-a) } } ?? "Incomplete coverage")
                    }
                }
                Section("Saved observations") { ForEach(points.reversed()) { row in LabeledContent(row.date,value:row.value.map(kes) ?? "Missing") } }
            } else { ContentUnavailableView("No saved sessions", systemImage:"chart.xyaxis.line") }
        }.navigationTitle(title)
    }
}

private struct WaterfallScreen: View {
    let data: Dashboard
    var body: some View {
        List {
            Chart(Array(data.waterfall.enumerated()),id:\.offset) { _, step in
                BarMark(xStart:.value("From",step.start),xEnd:.value("To",step.end),y:.value("Source",step.label))
                    .foregroundStyle(step.value < 0 ? Color.orange : .teal)
            }.frame(height:CGFloat(max(140,data.waterfall.count*32)))
            ForEach(Array(data.waterfall.enumerated()),id:\.offset) { _, step in LabeledContent(step.label,value:kes(step.value)) }
        }.navigationTitle("Open-position returns")
    }
}

private struct RiskScreen: View {
    let data: Dashboard
    @State private var top = 0.0
    @State private var rest = 0.0
    var body: some View {
        Form {
            if let largest = data.rows.first {
                let change = (largest.val * top + (data.summary.holdings-largest.val) * rest)/100
                Section("Hypothetical account value") {
                    Text(kes(data.summary.account+change)).font(.title.bold())
                    LabeledContent("Change", value:kes(change))
                }
                Section("Price shocks") {
                    Text("\(largest.ticker) · \(Int(top))%"); Slider(value:$top,in:-50...50,step:1).accessibilityLabel(largest.ticker)
                    Text("Other holdings · \(Int(rest))%"); Slider(value:$rest,in:-50...50,step:1).accessibilityLabel("Other holdings")
                    Button("Reset scenario") { top=0; rest=0 }
                }
            }
        }.navigationTitle("Stress test")
    }
}
