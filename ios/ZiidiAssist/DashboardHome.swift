/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/DashboardHome.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import AuthenticationServices
import Charts
import SwiftUI
import UniformTypeIdentifiers

struct DashboardHome: View {
    @StateObject private var account = AccountConnection()
    @ObservedObject private var route = PortfolioNavigation.shared
    @State private var showAccount = false
    @State private var entrySheet = false
    @State private var restored = false
    @State private var restoringAccount = true
    @State private var localSource = "Sample portfolio"
    @AppStorage("growth.firstRunFocus") private var firstRunFocus = "portfolio"
    @Environment(\.scenePhase) private var phase
    @AppStorage("privacyMode") private var privacyMode = false

    var body: some View {
        Group {
            if let data = account.dashboard {
                TabView(selection:$route.tab) {
                    Tab("Today", systemImage: "waveform.path", value: "today") {
                        NavigationStack {
                            TodayWorkspace(data: data, account: account, reloadPortfolio: refresh)
                                .toolbar { accountButton }
                        }
                    }
                    Tab("Portfolio", systemImage: "chart.xyaxis.line",value:"portfolio") {
                        NavigationStack {
                            PortfolioOverview(
                                data: data,
                                account: account,
                                source: account.connected ? "Connected account" : account.personal != nil ? "Personal portfolio" : localSource,
                                recordActivity: account.personal != nil ? { entrySheet = true } : nil
                            )
                                .toolbar { accountButton }
                                .navigationDestination(isPresented:$route.replayRequested) { HistoryScreen(points:data.daily,title:"Portfolio Replay") }
                                .refreshable { await refresh() }
                        }
                    }
                    Tab("Market", systemImage: "chart.bar.xaxis", value: "market") {
                        NavigationStack {
                            MarketScreen(data: data, account: account)
                                .refreshable { await refresh(); await IssuerIntelligence.shared.refresh() }
                                .toolbar { accountButton }
                        }
                    }
                    Tab("Records", systemImage: "list.bullet.rectangle",value:"records") { NavigationStack { RecordsScreen(data: data, account: account).refreshable { await refresh() }.toolbar { accountButton } } }
                    // Document Desk is read-only and also available without an account.
                }.id(account.generation)
            } else {
                ZStack {
                    ZiidiStyle.canvas.ignoresSafeArea()
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            if restoringAccount {
                                ProgressView("Opening Ziidi Assist")
                            } else {
                                welcomeEdition
                            }
                        }
                        .controlSize(.large).padding(24).frame(maxWidth: 440, alignment: .leading)
                        .background(.background, in: .rect(cornerRadius: 28))
                        .padding()
                        .frame(maxWidth: .infinity)
                    }
                    .defaultScrollAnchor(.center, for: .alignment)
                }
            }
        }
        .onOpenURL { url in
            guard url == WidgetWatchlist.watchlistURL else { return }
            route.tab = "market"
            route.watchlistRequested = true
        }
        .onReceive(account.$dashboard.dropFirst()) { WidgetWatchlist.sync($0) }
        .onChange(of: phase) { previous, next in
            if previous == .background && next == .active && account.connected && !account.busy {
                Task { try? await account.reload() }
            }
        }
        .task {
            guard !restored else { return }
            restored = true
            defer { restoringAccount = false }
            if !(await account.restoreSession()) {
                do { try account.openPersonal() } catch { account.notice = error.localizedDescription }
            }
        }
        .sheet(isPresented:$entrySheet) { LedgerEntryForm(account:account) }
        .environment(\.privacyMode, privacyMode)
        .tint(ZiidiStyle.tint)
        .overlay { if phase != .active { Rectangle().fill(.background).ignoresSafeArea().overlay { Label("Ziidi Assist", systemImage:"lock.fill") } } }
        .sheet(isPresented: $showAccount) { AccountScreen(account: account, localSource: $localSource, openSample: sample) }
        .alert("Ziidi Assist", isPresented: Binding(get: { account.notice != nil && !showAccount }, set: { if !$0 { account.notice = nil } })) { Button("OK") {} } message: { Text(account.notice ?? "") }
    }
    @ToolbarContentBuilder private var accountButton: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Button(privacyMode ? "Show values" : "Hide values",
                   systemImage: privacyMode ? "eye.slash" : "eye") {
                privacyMode.toggle()
            }
        }
        if account.personal != nil {
            ToolbarItem(placement:.topBarTrailing) {
                Button("Record activity",systemImage:"plus") { entrySheet = true }
            }
        }
        ToolbarItem(placement:.topBarTrailing) { Button("Account",systemImage:"person.crop.circle") { showAccount = true } }
    }
    private var welcomeEdition: some View {
        VStack(alignment: .leading, spacing: 18) {
            ZStack(alignment: .bottomLeading) {
                GeometryReader { proxy in
                    Image("NairobiBlueHour").resizable().scaledToFill()
                        .frame(width: proxy.size.width, height: proxy.size.height)
                        .clipped().overlay(ZiidiStyle.ink.opacity(0.65))
                }
                .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 8) {
                    Label("NAIROBI · MARKET EDITION", systemImage: "sun.horizon.fill")
                        .font(.caption.weight(.bold)).tracking(1.2).foregroundStyle(ZiidiStyle.champagne)
                    Spacer()
                    Text("Your market,\nwith a point of view.")
                        .font(.system(.largeTitle, design: .serif, weight: .bold))
                        .foregroundStyle(.white)
                        .fixedSize(horizontal: false, vertical: true)
                    Text("A calmer way to follow the NSE and understand your portfolio.")
                        .font(.subheadline).foregroundStyle(.white.opacity(0.85))
                }
                .padding(22)
            }
            .frame(minHeight: 210).clipShape(.rect(cornerRadius: 24))
            .accessibilityElement(children: .combine)

            VStack(alignment: .leading, spacing: 4) {
                Text("What brings you here?").font(.title3.weight(.semibold))
                Text("Choose a starting point. You can change direction any time.").font(.footnote).foregroundStyle(.secondary)
            }
            VStack(spacing: 9) {
                focusChoice("portfolio", title: "Understand my portfolio", detail: "Track holdings and recorded performance", icon: "chart.pie.fill")
                focusChoice("companies", title: "Follow NSE companies", detail: "Explore dated prices, news and watchlists", icon: "binoculars.fill")
                focusChoice("learn", title: "See how it works", detail: "Start with a clearly labelled sample", icon: "sparkles.rectangle.stack.fill")
            }
            if account.connected {
                Button("Refresh my portfolio", systemImage: "arrow.clockwise") { Task { await refresh() } }
                    .buttonStyle(.glassProminent).frame(maxWidth: .infinity)
            } else {
                Button(action: beginSelectedJourney) {
                    Label(firstRunFocus == "portfolio" ? "Create my private portfolio" : "Explore the market edition",
                          systemImage: firstRunFocus == "portfolio" ? "wallet.bifold" : "arrow.right")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.glassProminent)
                .accessibilityHint(firstRunFocus == "portfolio" ? "Opens an on-device portfolio. No sign-up is needed." : "Opens the sample or market view without using your personal account data.")
                Button("Sign in or import a portfolio", systemImage: "person.crop.circle") { showAccount = true }
                    .buttonStyle(.glass).frame(maxWidth: .infinity)
            }
            Text("Your account values stay private. The sample contains synthetic data.")
                .font(.caption).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .center)
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        .background(.background, in: .rect(cornerRadius: 28))
    }
    private func focusChoice(_ id: String, title: String, detail: String, icon: String) -> some View {
        let selected = firstRunFocus == id
        return Button { withAnimation(.snappy(duration: 0.22)) { firstRunFocus = id } } label: {
            HStack(spacing: 12) {
                Image(systemName: icon).font(.headline).foregroundStyle(selected ? .white : ZiidiStyle.tint)
                    .frame(width: 42, height: 42).background(selected ? ZiidiStyle.tint : ZiidiStyle.tint.opacity(0.10), in: .rect(cornerRadius: 14))
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                    Text(detail).font(.caption).foregroundStyle(.secondary)
                }
                Spacer(minLength: 4)
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(selected ? ZiidiStyle.tint : Color.secondary.opacity(0.45))
            }
            .padding(11).frame(maxWidth: .infinity, alignment: .leading)
            .background(selected ? ZiidiStyle.tint.opacity(0.07) : Color(uiColor: .secondarySystemBackground), in: .rect(cornerRadius: 17))
            .overlay(RoundedRectangle(cornerRadius: 17).stroke(selected ? ZiidiStyle.tint.opacity(0.4) : .clear, lineWidth: 1))
            .contentShape(.rect(cornerRadius: 17))
        }
        .buttonStyle(.plain).accessibilityAddTraits(selected ? .isSelected : [])
    }
    private func beginSelectedJourney() {
        do {
            if firstRunFocus == "portfolio" {
                try account.openPersonal(create: true)
            } else {
                try sample()
                if firstRunFocus == "companies" { PortfolioNavigation.shared.tab = "market" }
            }
        } catch { account.notice = error.localizedDescription }
    }
    private func refresh() async {
        if account.connected {
            await account.refreshDashboard()
        } else {
            _ = await NewsDesk.shared.headlines(force: true)
        }
    }
    private func sample() throws {
        let files = try ["SamplePortfolio", "SamplePrices"].map { name in
            guard let url = Bundle.main.url(forResource: name, withExtension: "json") else {
                throw AppFailure("Sample unavailable.")
            }
            return try Data(contentsOf: url)
        }
        let model = try Dashboard.load(files[0], files[1])
        account.reset()
        account.dashboard = model
        localSource = "Sample portfolio"
    }
}

private struct AccountScreen: View {
    @ObservedObject var account: AccountConnection
    @Binding var localSource: String
    let openSample: () throws -> Void
    @Environment(\.webAuthenticationSession) private var browser
    @Environment(\.dismiss) private var dismiss
    @AppStorage("privacyMode") private var privacyMode = false
    @State private var importing = false
    @State private var exportingLedger = false
    @State private var restoringLedger = false
    @State private var inviteEmail = ""
    @State private var inviteSent = false
    var body: some View {
        NavigationStack {
            Form {
                if account.connected {
                    Section("Dashboard account") {
                        NavigationLink("Alerts and broker orders") { TradingMonitor(account:account) }
                        Link("Manage passkeys and account access", destination: URL(string: AccountConnection.origin + "/manage")!)
                        Button("Refresh saved portfolio") { run { try await account.reload() } }
                        Button("Fetch latest market quotes") { Task { await account.refreshDashboard() } }
                        Button("Sign out", role: .destructive) { run {
                            do { _ = try await account.request("/auth/logout", body: [:]) }
                            catch { account.reset(); throw error }
                            account.reset()
                        } }
                    }
                    Section {
                        TextField("Their email address", text: $inviteEmail)
                            .textContentType(.emailAddress).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                        Button("Send a private invitation", systemImage: "person.badge.plus") { sendAccountInvitation() }
                            .disabled(!inviteEmail.contains("@") || account.busy)
                        if inviteSent {
                            Label("Invitation sent. They’ll create their own private account.", systemImage: "checkmark.circle.fill")
                                .font(.footnote).foregroundStyle(ZiidiStyle.tint)
                        }
                    } header: {
                        Text("Invite someone")
                    } footer: {
                        Text("Invitations expire after 24 hours. Your portfolio and activity are never shared with the recipient.")
                    }
                } else {
                    if let ledger = account.personal {
                        Section("Personal portfolio backup") {
                            Button("Save backup to Files") { exportingLedger = true }
                                .fileExporter(isPresented:$exportingLedger,document:LedgerBackup(ledger:ledger),contentType:.json,defaultFilename:"Ziidi-Personal-Portfolio") { result in
                                    if case .failure(let error) = result { account.notice = error.localizedDescription }
                                }
                            if ledger.entries.isEmpty {
                                Button("Restore a backup from Files") { restoringLedger = true }
                                    .fileImporter(isPresented:$restoringLedger,allowedContentTypes:[.json]) { result in
                                        run {
                                            let url = try result.get()
                                            let access = url.startAccessingSecurityScopedResource()
                                            defer { if access { url.stopAccessingSecurityScopedResource() } }
                                            let bytes = try Data(contentsOf:url)
                                            let source = try JSONDecoder().decode(PersonalLedger.self,from:bytes)
                                            var validated = PersonalLedger()
                                            var seen = Set<UUID>()
                                            for entry in source.entries {
                                                guard seen.insert(entry.id).inserted else { throw AppFailure("Duplicate entry in backup.") }
                                                try validated.append(entry)
                                            }
                                            try account.storePersonal(validated)
                                        }
                                    }
                            }
                        }
                    }
                    Section("On this iPhone") {
                        if account.personal == nil {
                            Button("Open my on-device portfolio", systemImage: "wallet.bifold") {
                                run { try account.openPersonal(create: true) }
                            }
                        }
                        if account.dashboard == nil || account.personal != nil || localSource != "Sample portfolio" {
                            Button("Explore sample portfolio", systemImage: "chart.bar.xaxis") {
                                run { try openSample() }
                            }
                        }
                    }
                    Section("Existing dashboard passkey") {
                        Button("Sign in with passkey", systemImage:"person.badge.key") { run {
                            try await account.signIn(using: browser)
                        } }
                        Link("Create or recover a dashboard account", destination: URL(string: AccountConnection.origin + "/login")!)
                    }
                    Section("Open local dashboard data") {
                        Button("Choose portfolio and prices files", systemImage:"folder") { importing = true }
                        Text("Select both dashboard JSON files from Files. They are read on this device for this session.").font(.footnote)
                        if account.dashboard != nil { Button("Close local portfolio") { account.reset(); dismiss() } }
                    }
                }
                Section("Appearance") {
                    Toggle("Hide portfolio values",
                           systemImage: privacyMode ? "eye.slash" : "eye",
                           isOn: $privacyMode)
                }
                if let status = account.refreshStatus { Text(status).font(.footnote) }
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
    private func sendAccountInvitation() {
        guard !account.busy else { return }
        let address = inviteEmail.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard address.range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) != nil else {
            account.notice = "Enter a valid email address."
            return
        }
        account.busy = true
        account.notice = nil
        inviteSent = false
        Task {
            defer { account.busy = false }
            do {
                _ = try await account.request("/auth/invites/email", body: ["email": address])
                inviteEmail = ""
                inviteSent = true
            } catch { account.notice = error.localizedDescription }
        }
    }
}

private struct PortfolioOverview: View {
    let data: Dashboard
    let account: AccountConnection
    @AppStorage("privacyMode") private var atlasPrivacy = false
    @State private var allocationAngle: Double?
    let source: String
    let recordActivity: (() -> Void)?
    @State private var currency = "KES"
    private var balance: String {
        guard currency != "KES", let rate = data.fx[currency], rate > 0, data.fxDate != nil else { return kes(data.summary.account) }
        return (data.summary.account/rate).formatted(.currency(code:currency))
    }
    private var estimatedCount: Int { data.rows.filter(\.estimated).count }

    var body: some View {
        List {
            Section {
                summaryCard
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                if let fxDate = data.fxDate {
                    Picker("Account value currency", selection: $currency) {
                        Text("KES").tag("KES")
                        ForEach(["USD", "EUR"].filter { (data.fx[$0] ?? 0) > 0 }, id: \.self) {
                            Text($0).tag($0)
                        }
                    }
                    if currency != "KES" {
                        Text("Conversion dated " + fxDate).font(.caption).foregroundStyle(.secondary)
                    }
                }
                LabeledContent("Available cash") {
                    Text(kes(data.summary.cash)).financialPrivacyMasked(true).monospacedDigit()
                }
                LabeledContent("Shares") {
                    Text(kes(data.summary.holdings)).financialPrivacyMasked(true).monospacedDigit()
                }
                if estimatedCount > 0 {
                    Label {
                        Text(estimatedCount == 1 ? "1 holding uses an estimated price" : "\(estimatedCount) holdings use estimated prices")
                    } icon: {
                        Image(systemName: "clock.badge.exclamationmark").foregroundStyle(.orange)
                    }
                    .font(.subheadline)
                }
            }

            Section("Holdings") {
                if data.rows.isEmpty {
                    Text("No open positions").foregroundStyle(.secondary)
                    if let recordActivity {
                        Button("Record activity", systemImage: "plus", action: recordActivity)
                    }
                }
                ForEach(data.rows.prefix(3)) { holding in
                    HoldingLink(holding: holding, data: data)
                }
                if !data.rows.isEmpty {
                    NavigationLink {
                        HoldingsScreen(data: data)
                    } label: {
                        Label("All holdings (\(data.rows.count))", systemImage: "list.bullet")
                    }
                }
            }

            Section("Share value history") {
                historySummary
                NavigationLink {
                    HistoryScreen(points: data.daily, title: "Share value")
                } label: {
                    Label("Replay saved sessions", systemImage: "clock.arrow.circlepath")
                }
            }

            if data.summary.account > 0, data.summary.cash >= 0 {
                Section("Account allocation") {
                    if atlasPrivacy {
                        Label("Allocation hidden", systemImage: "eye.slash")
                    } else {
                        allocationChart
                    }
                    if !atlasPrivacy {
                        DisclosureGroup("Allocation values") {
                            ForEach(data.rows) { row in
                                LabeledContent(row.ticker, value: weight(row.val))
                            }
                            LabeledContent("Cash", value: weight(data.summary.cash))
                        }
                    }
                }
            }

            Section("Portfolio insights") {
                PortfolioInsightRows(data: data, context: .portfolio)
            }

            Section("Analysis") {
                NavigationLink {
                    WaterfallScreen(data: data)
                } label: {
                    Label("Unrealized gain or loss", systemImage: "chart.bar.xaxis")
                }
                if !data.rows.isEmpty {
                    NavigationLink {
                        RiskScreen(data: data)
                    } label: {
                        Label("Stress test holdings", systemImage: "slider.horizontal.3")
                    }
                }
                if source == "Sample portfolio" {
                    NavigationLink("Explore sample cash-flow replay") { PortfolioReplay() }
                }
            }
            Section("Quote source") {
                Text(source == "Sample portfolio" ? "Synthetic demonstration quotes" : data.source ?? "Source unavailable")
                    .foregroundStyle(.secondary)
            }
        }
        .scrollContentBackground(.hidden)
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle("Portfolio")
    }

    private var allocationChart: some View {
        let holdings = data.rows.filter { $0.val > 0 }.map { (ticker: $0.ticker, value: $0.val) }
        let slices = holdings + (data.summary.cash > 0 ? [(ticker: "Cash", value: data.summary.cash)] : [])
        let selected = allocationAngle.flatMap { angle in
            var upper = 0.0
            return slices.first { slice in
                upper += slice.value
                return angle <= upper
            }
        }
        return VStack(alignment: .leading, spacing: 8) {
            Chart(slices, id: \.ticker) { slice in
                SectorMark(angle: .value("Market value", slice.value), innerRadius: .ratio(0.72), angularInset: 2)
                    .foregroundStyle(by: .value("Asset", slice.ticker))
                    .opacity(selected == nil || selected?.ticker == slice.ticker ? 1 : 0.35)
            }
            .chartAngleSelection(value: $allocationAngle)
            .chartLegend(.hidden)
            .frame(height: 160)
            .accessibilityLabel("Account allocation including cash")
            if let selected {
                LabeledContent(selected.ticker, value: weight(selected.value)).monospacedDigit()
            } else {
                Text("Select a segment to see its share of account value.").font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    private var summaryCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(source, systemImage: "wallet.bifold")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.white.opacity(0.86))
            VStack(alignment: .leading, spacing: 3) {
                Text("Account value")
                    .font(.subheadline)
                Text(balance)
                    .financialPrivacyMasked(true)
                    .font(.system(.largeTitle, design: .rounded, weight: .bold))
                    .monospacedDigit()
                    .minimumScaleFactor(0.72)
            }
            .accessibilityElement(children: .combine)

            VStack(alignment: .leading, spacing: 4) {
                if data.summary.cost > 0 {
                    let change = data.summary.pl / data.summary.cost
                    Label {
                        Text(kes(data.summary.pl) + " (" + change.formatted(.percent.precision(.fractionLength(1))) + ") unrealized")
                            .financialPrivacyMasked(true)
                            .monospacedDigit()
                    } icon: {
                        Image(systemName: change == 0 ? "minus" : change > 0 ? "arrow.up.right" : "arrow.down.right")
                    }
                    .font(.subheadline.weight(.semibold))
                }
                Text(data.date.map { "Valuation dated " + $0 } ?? "No saved quote session")
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.86))
            }
        }
        .padding(22)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .background {
            ZStack {
                Color(red: 0.03, green: 0.18, blue: 0.22)
                GeometryReader { area in
                    Image("PortfolioGlass")
                        .resizable().scaledToFill()
                        .frame(width: area.size.width, height: area.size.height)
                        .clipped()
                        .opacity(0.35)
                }
                LinearGradient(colors: [.black.opacity(0.5), .clear], startPoint: .leading, endPoint: .trailing)
            }
            .clipShape(.rect(cornerRadius: 24))
            .overlay { RoundedRectangle(cornerRadius: 24).strokeBorder(.white.opacity(0.18)) }
            .accessibilityHidden(true)
        }
    }

    @ViewBuilder private var historySummary: some View {
        let recent = Array(data.daily.suffix(12))
        if recent.contains(where: { $0.value != nil }) {
            Chart {
                ForEach(recent) { point in
                    if let value = point.value {
                        PointMark(x: .value("Session", point.date), y: .value("Share value in KSh", value))
                            .foregroundStyle(.teal)
                    }
                }
            }
            .chartXScale(domain: recent.map(\.date))
            .chartXAxis(.hidden)
            .chartYScale(domain: .automatic(includesZero: false))
            .frame(height: 96)
            .accessibilityLabel("Recorded share values for the latest sessions")
        }
        if let last = recent.last, let previous = recent.dropLast().last,
           let start = previous.value, let end = last.value {
            LabeledContent("Latest session change", value: kes(end - start))
            Text("\(previous.date) to \(last.date). Includes changes in shares held.")
                .font(.footnote).foregroundStyle(.secondary)
        } else {
            Text("Two consecutive sessions with full quote coverage are needed for a comparison.")
                .font(.subheadline).foregroundStyle(.secondary)
        }
    }

    private func weight(_ value: Double) -> String {
        (value / data.summary.account).formatted(.percent.precision(.fractionLength(1)))
    }
}

private struct HoldingsScreen: View {
    let data: Dashboard
    @State private var query = ""
    @State private var sort = Sort.value
    @State private var estimatedOnly = false

    private enum Sort: String, CaseIterable, Identifiable {
        case value = "Market value"
        case gain = "Largest gain"
        case loss = "Largest loss"
        case ticker = "Ticker"
        var id: Self { self }

        func precedes(_ lhs: Dashboard.Holding, _ rhs: Dashboard.Holding) -> Bool {
            switch self {
            case .value where lhs.val != rhs.val: return lhs.val > rhs.val
            case .gain where lhs.pl != rhs.pl: return lhs.pl > rhs.pl
            case .loss where lhs.pl != rhs.pl: return lhs.pl < rhs.pl
            default: return lhs.ticker < rhs.ticker
            }
        }
    }

    var body: some View {
        let search = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let instruments = Dictionary(data.instruments.map { ($0.id, $0.name) }, uniquingKeysWith: { first, _ in first })
        let matches = data.rows.filter {
            (!estimatedOnly || $0.estimated) &&
            (search.isEmpty || $0.ticker.localizedCaseInsensitiveContains(search) ||
                (instruments[$0.id]?.localizedCaseInsensitiveContains(search) ?? false))
        }.sorted(by: sort.precedes)
        List {
            Section {
                Picker("Sort by", selection: $sort) {
                    ForEach(Sort.allCases) { Text($0.rawValue).tag($0) }
                }
                Toggle("Estimated prices only", isOn: $estimatedOnly)
            }
            if matches.isEmpty {
                ContentUnavailableView("No matching holdings", systemImage: "magnifyingglass")
            } else {
                Section("\(matches.count) holdings") {
                    ForEach(matches) { holding in
                        HoldingLink(holding: holding, data: data)
                    }
                }
            }
        }
        .searchable(text: $query, prompt: "Ticker or company")
        .navigationTitle("Holdings")
    }
}

private struct HoldingLink: View {
    let holding: Dashboard.Holding
    let data: Dashboard

    var body: some View {
        NavigationLink {
            List {
                Section("Position") {
                    LabeledContent("Market value", value: kes(holding.val))
                    LabeledContent("Unrealized gain or loss", value: kes(holding.pl))
                    if holding.cost > 0 {
                        LabeledContent("Return on cost", value: (holding.pl / holding.cost).formatted(.percent.precision(.fractionLength(1))))
                    }
                    if let changePct = holding.changePct {
                        LabeledContent("Today's change") {
                            Text(signedPercent(changePct / 100))
                                .foregroundStyle(changePct > 0 ? ZiidiStyle.tint : changePct < 0 ? ZiidiStyle.loss : .secondary)
                                .monospacedDigit()
                        }
                    } else if let change = holding.change {
                        LabeledContent("Today's change") {
                            Text(signedKes(change))
                                .foregroundStyle(change > 0 ? ZiidiStyle.tint : change < 0 ? ZiidiStyle.loss : .secondary)
                                .monospacedDigit()
                        }
                    }
                    if data.summary.account > 0 {
                        LabeledContent("Account weight", value: (holding.val / data.summary.account).formatted(.percent.precision(.fractionLength(1))))
                    }
                    LabeledContent("Shares", value: holding.shares.formatted())
                    LabeledContent("Average cost", value: kes(holding.avg))
                }
                Section("Valuation") {
                    LabeledContent("Price per share", value: kes(holding.px))
                    Text(quoteDescription).foregroundStyle(.secondary)
                    if let instrument = data.instruments.first(where: { $0.id == holding.id }) {
                        NavigationLink("Price history") {
                            HistoryScreen(points: instrument.history, title: holding.ticker)
                        }
                    }
                }
                NavigationLink {
                    PurchasePreview(holding: holding, cash: data.summary.cash, accountValue: data.summary.account)
                } label: {
                    Label("Preview a purchase", systemImage: "plus.forwardslash.minus")
                }
            }
            .navigationTitle(holding.ticker)
        } label: {
            VStack(alignment: .leading, spacing: 5) {
                LabeledContent {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(kes(holding.val)).monospacedDigit().foregroundStyle(.primary)
                        if let changePct = holding.changePct {
                            Text(signedPercent(changePct / 100))
                                .foregroundStyle(changePct > 0 ? ZiidiStyle.tint : changePct < 0 ? ZiidiStyle.loss : .secondary)
                                .monospacedDigit()
                        }
                    }
                } label: {
                    Text(holding.ticker).font(.headline)
                }
                LabeledContent {
                    Text("Unrealized " + kes(holding.pl))
                        .monospacedDigit()
                        .foregroundStyle(holding.pl < 0 ? ZiidiStyle.loss : Color.secondary)
                        .accessibilityLabel("Unrealized gain or loss " + kes(holding.pl))
                } label: {
                    Text(quoteDescription)
                }
                .font(.caption)
            }
            .padding(.vertical, 3)
        }
    }

    private var quoteDescription: String {
        if holding.estimated { return "Estimated from last trade" }
        if let date = holding.quoteDate { return "Quote dated " + date }
        return "Quote date unavailable"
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
                    .disabled(!comparing && first == nil)
                    if let first {
                        if comparing {
                            Picker("Compare from", selection:Binding(get:{first.date},set:{start=$0})) {
                                ForEach(earlier) { Text($0.date).tag($0.date) }
                            }
                            LabeledContent("Change",value:first.value.flatMap { a in selected.value.map { kes($0-a) } } ?? "Incomplete coverage")
                        }
                    } else {
                        Text(points.count == 1
                             ? "Save another session to compare values."
                             : "Select a later ending session to compare values.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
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
                Section("Explore scenarios") {
                    Text("Rows change " + largest.ticker + ". Columns change the other holdings. Tap a cell to see its impact above.").font(.caption)
                    Grid(horizontalSpacing: 5, verticalSpacing: 5) {
                        GridRow {
                            Text(" ").accessibilityHidden(true)
                            ForEach([-10,0,10], id: \.self) { b in Text("\(b)%").font(.caption.bold()) }
                        }
                        ForEach([-20,0,20], id: \.self) { a in
                            GridRow {
                                Text("\(a)%").font(.caption.bold())
                                ForEach([-10,0,10], id: \.self) { b in
                                    let impact = (largest.val * Double(a) + (data.summary.holdings-largest.val) * Double(b))/100
                                    let active = top == Double(a) && rest == Double(b)
                                    Button {
                                        top=Double(a); rest=Double(b)
                                    } label: {
                                        Text(impact,format:.number.notation(.compactName).precision(.fractionLength(0...1)))
                                            .font(.caption.monospacedDigit()).frame(maxWidth:.infinity,minHeight:44)
                                            .background((impact < 0 ? Color.orange : Color.teal).opacity(impact == 0 ? 0.06 : 0.2),in:.rect(cornerRadius:8))
                                            .overlay { if active { RoundedRectangle(cornerRadius:8).stroke(.primary,lineWidth:2) } }
                                    }.buttonStyle(.plain)
                                        .accessibilityLabel("\(largest.ticker) \(a) percent, other holdings \(b) percent, change \(kes(impact))")
                                        .accessibilityAddTraits(active ? .isSelected : [])
                                }
                            }
                        }
                    }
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

private struct PurchasePreview: View {
    let holding: Dashboard.Holding
    let cash: Double
    let accountValue: Double
    @State private var quantity = "1"
    @State private var unitPrice: String
    @State private var fee = "0"
    @Environment(\.locale) private var locale

    init(holding: Dashboard.Holding, cash: Double, accountValue: Double) {
        self.holding = holding
        self.cash = cash
        self.accountValue = accountValue
        _unitPrice = State(initialValue: holding.px.formatted(.number.grouping(.never).precision(.fractionLength(0...4))))
    }

    private func amount(_ text: String) -> Double? {
        let value = text.trimmingCharacters(in: .whitespaces)
        let separator = locale.decimalSeparator ?? "."
        let normalized = value.replacingOccurrences(of: separator, with: ".")
        guard normalized.allSatisfy({ $0.isNumber || $0 == "." }),
              let parsed = Double(normalized), parsed.isFinite, parsed <= 1_000_000_000 else { return nil }
        return parsed
    }

    var body: some View {
        Form {
            Section("Hypothetical purchase · " + holding.ticker) {
                LabeledContent("Shares") {
                    TextField("Quantity", text: $quantity).keyboardType(.numberPad).multilineTextAlignment(.trailing)
                }
                LabeledContent("Price per share (KSh)") {
                    TextField("Unit price", text: $unitPrice).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                }
                LabeledContent("Total fees (KSh)") {
                    TextField("Fee", text: $fee).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                }
            }
            if let price = amount(unitPrice), price > 0, let fees = amount(fee),
               let shares = Int(quantity), (1...1_000_000_000).contains(shares) {
                let outlay = price * Double(shares) + fees
                let remaining = cash - outlay
                Section("Cash impact") {
                    LabeledContent("Purchase including fees", value: kes(outlay))
                    LabeledContent(remaining < 0 ? "Additional cash needed" : "Cash remaining", value: kes(abs(remaining)))
                }
                if remaining >= 0 {
                    let newShares = holding.shares + Double(shares)
                    let total = accountValue - outlay + Double(shares) * holding.px
                    Section("Position after purchase") {
                        LabeledContent("Shares held", value: newShares.formatted())
                        LabeledContent("Average cost", value: kes((holding.cost + outlay) / newShares))
                        if total > 0 {
                            LabeledContent("Portfolio weight", value: (newShares * holding.px / total).formatted(.percent.precision(.fractionLength(1))))
                        }
                        Text("Weight uses the current portfolio valuation of " + kes(holding.px) + " per share.").font(.caption)
                    }
                }
            } else { Text("Enter a whole number of shares, a positive price and a nonnegative fee.") }
        }.navigationTitle("Purchase preview").navigationBarTitleDisplayMode(.inline)
    }
}

private struct LedgerEntryForm: View {
    @ObservedObject var account: AccountConnection
    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale
    @State private var activityDate = Date()
    @State private var kind = PersonalLedger.Kind.deposit
    @State private var symbol = ""
    @State private var shares = ""
    @State private var amount = ""
    @State private var fee = "0"
    @State private var errorText = ""

    private var isTrade: Bool { kind == .buy || kind == .sell }
    var body: some View {
        NavigationStack {
            Form {
                Section("Portfolio record") {
                    DatePicker("Nairobi date",selection:$activityDate,in:...Date(),displayedComponents:.date)
                        .environment(\.timeZone,TimeZone(identifier:"Africa/Nairobi")!)
                    Picker("Activity",selection:$kind) {
                        ForEach(PersonalLedger.Kind.allCases,id:\.self) { Text($0.rawValue).tag($0) }
                    }
                    if isTrade || kind == .quote {
                        TextField("Ticker",text:$symbol).textInputAutocapitalization(.characters).autocorrectionDisabled()
                    }
                    if isTrade { TextField("Number of shares",text:$shares).keyboardType(.numberPad) }
                    TextField(isTrade || kind == .quote ? "Price per share (KSh)" : "Amount (KSh)",text:$amount).keyboardType(.decimalPad)
                    if isTrade { TextField("Total fee (KSh)",text:$fee).keyboardType(.decimalPad) }
                }
                if let ledger = account.personal {
                    LabeledContent("Available cash", value:kes(NSDecimalNumber(decimal:ledger.cash).doubleValue))
                }
                Text("Saved to your portfolio on this iPhone. Trades and manual quotes update the last recorded price.").font(.footnote)
                if !errorText.isEmpty { Text(errorText).foregroundStyle(.orange) }
            }.navigationTitle("Record activity")
                .toolbar {
                    ToolbarItem(placement:.cancellationAction) { Button("Cancel") { dismiss() } }
                    ToolbarItem(placement:.confirmationAction) { Button("Save") { save() } }
                }
        }
    }

    private func decimal(_ input:String) -> Decimal? {
        let clean = input.trimmingCharacters(in:.whitespacesAndNewlines)
            .replacingOccurrences(of:locale.decimalSeparator ?? ".",with:".")
        guard clean.range(of:"^[0-9]+([.][0-9]{1,2})?$",options:.regularExpression) != nil else { return nil }
        return Decimal(string:clean,locale:Locale(identifier:"en_US_POSIX"))
    }
    private func save() {
        do {
            guard let value = decimal(amount), let fees = decimal(isTrade ? fee : "0") else {
                throw AppFailure("Enter an amount in KSh with up to two decimal places.")
            }
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier:"en_US_POSIX")
            formatter.timeZone = TimeZone(identifier:"Africa/Nairobi")
            formatter.dateFormat = "yyyy-MM-dd"
            try account.record(.init(id:UUID(),date:formatter.string(from:activityDate),kind:kind,
                symbol:(isTrade || kind == .quote) ? symbol.trimmingCharacters(in:.whitespacesAndNewlines).uppercased() : "",
                shares:isTrade ? Int(shares) ?? 0 : 0,amount:value,fee:fees))
            dismiss()
        } catch { errorText = error.localizedDescription }
    }
}

private struct LedgerBackup: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    let ledger: PersonalLedger

    init(ledger: PersonalLedger) { self.ledger = ledger }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        ledger = try JSONDecoder().decode(PersonalLedger.self,from:data)
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents:try JSONEncoder().encode(ledger))
    }
}
