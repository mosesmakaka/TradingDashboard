/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/TodayWorkspace.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI
import Charts

extension Dashboard.Instrument {
    var marketSignal: WidgetWatchlist.Quote {
        let recorded = history.suffix(12)
        let session = date.flatMap { stamp -> String? in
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
        let dailyFraction = changePct.flatMap { value -> Double? in
            let fraction = value / 100
            return fraction.isFinite ? fraction : nil
        }
        return .init(ticker: ticker, price: price, date: session, change: dailyFraction, history: recorded.map(\.value))
    }
}

struct TodayWorkspace: View {
    let data: Dashboard
    @ObservedObject var account: AccountConnection
    @ObservedObject private var route = PortfolioNavigation.shared
    @AppStorage(WidgetWatchlist.watchlistKey) private var savedPins = Data()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("privacyMode") private var atlasPrivacy = false
    @State private var stories: [NewsItem] = []
    @AppStorage("today.layout") private var layout = "portfolio"
    @State private var loadingNews = true
    @State private var researchRevision = 0
    @Environment(\.privacyMode) private var privacyMode
    let reloadPortfolio: () async -> Void

    private var sample: Bool { data.source == "Synthetic demonstration quotes" }
    private var pins: Set<String> { (try? JSONDecoder().decode(Set<String>.self, from: savedPins)) ?? [] }

    var body: some View {
        let signals = data.instruments.map(\.marketSignal)
        let reported = signals.filter { $0.change != nil && $0.date != nil && $0.date == data.date }
        let watched = signals.filter { pins.contains($0.ticker) }.sorted(by: WidgetWatchlist.Quote.rankedBefore)
        ScrollView {
            VStack(alignment: .leading, spacing: AtlasDesign.spacing) {
                masthead
                if let status = account.refreshStatus {
                    Text(status).font(.footnote).foregroundStyle(.secondary)
                }
                if layout == "market" {
                    sessionCard(reported)
                    watchlist(watched)
                    research
                    coverage
                    hero
                    portfolioInsights
                } else {
                    hero
                    if layout != "compact" { LivingPortfolioCard(data: data) }
                    portfolioInsights
                    sessionCard(reported)
                    watchlist(watched)
                    research
                    if layout != "compact" { coverage }
                }
                TodayCompiledCard(account: account)
                if account.connected {
                    NavigationLink { TradingMonitor(account: account) } label: {
                        actionLabel("Alerts & broker orders", icon: "bell.badge",
                                    subtitle: "Review your rules and broker activity")
                    }
                }
            }
            .frame(maxWidth: 620)
            .padding(.horizontal, AtlasDesign.inset)
            .padding(.bottom, 24)
            .frame(maxWidth: .infinity)
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .scrollBounceBehavior(.always)
        .navigationTitle("Today")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await refreshEdition() }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Menu("Today layout", systemImage: "slider.horizontal.3") {
                    Picker("Today layout", selection: $layout) {
                        Text("Portfolio first").tag("portfolio")
                        Text("Market first").tag("market")
                        Text("Compact").tag("compact")
                    }
                    Button("Refresh Today", systemImage: "arrow.clockwise") { Task { await refreshEdition() } }
                }
            }
        }
        .task {
            async let news: Void = headlines()
            async let research: Void = IssuerIntelligence.shared.refresh()
            _ = await (news, research)
        }
    }

    private var portfolioInsights: some View {
        PortfolioInsightRows(data: data, context: .today)
            .padding(16).ziidiSurface(radius: 20)
    }

    private var research: some View {
        VStack(spacing: 10) {
            InlineMarketResearch(preferred: Set(data.rows.map(\.ticker)), revision: researchRevision)
            NavigationLink { ResearchLab(account: account) } label: {
                actionLabel("Research Lab", icon: "chart.xyaxis.line",
                            subtitle: "Explore market breadth, rates and disclosures")
            }
        }
    }

    private func refreshEdition() async {
        researchRevision += 1
        if account.connected { await reloadPortfolio() }
        async let news: Void = headlines(force: true)
        async let research: Void = IssuerIntelligence.shared.refresh()
        _ = await (news, research)
    }

    private var masthead: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text("Nairobi Securities Exchange")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(ZiidiStyle.tint)
            Text("Market edition")
                .font(AtlasDesign.title)
                .accessibilityAddTraits(.isHeader)
        }
        .padding(.top, 8)
    }

    private var hero: some View {
        Button {
            route.tab = "portfolio"
        } label: {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .firstTextBaseline) {
                    Label(sample ? "Sample portfolio" : "Your portfolio", systemImage: "wallet.bifold")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(ZiidiStyle.champagne)
                    Spacer(minLength: 4)
                    Image(systemName: "arrow.up.right")
                        .font(.caption.weight(.semibold))
                        .frame(width: 33, height: 33)
                        .background(.white.opacity(0.12), in: .circle)
                        .accessibilityHidden(true)
                }
                Spacer(minLength: 32)
                VStack(alignment: .leading, spacing: 3) {
                    Text("Account value").font(.subheadline).foregroundStyle(.white.opacity(0.88))
                    Text(kes(data.summary.account)).financialPrivacyMasked(true)
                        .font(.system(.largeTitle, design: .serif, weight: .bold).leading(.tight))
                        .monospacedDigit().minimumScaleFactor(0.75)
                        .contentTransition(.numericText())
                        .animation(reduceMotion || atlasPrivacy ? nil : AtlasDesign.transition, value: data.summary.account)
                }
                .accessibilityElement(children: .combine)
                Text(data.date.map { "Valuation · " + $0 } ?? "Awaiting a recorded valuation")
                    .font(.footnote).foregroundStyle(.white.opacity(0.86))
                Rectangle().fill(.white.opacity(0.23)).frame(height: 1).accessibilityHidden(true)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 26) { heroMetrics }
                    VStack(alignment: .leading, spacing: 10) { heroMetrics }
                }
            }
            .padding(22)
            .frame(maxWidth: .infinity, alignment: .leading)
            .foregroundStyle(.white)
            .background {
                GeometryReader { geometry in
                    Image("NairobiBlueHour")
                        .resizable().scaledToFill()
                        .frame(width: geometry.size.width, height: geometry.size.height)
                        .clipped()
                }
                .background(Color(red: 0.02, green: 0.15, blue: 0.20))
                .overlay {
                    LinearGradient(stops: [
                        .init(color: ZiidiStyle.ink.opacity(0.60), location: 0),
                        .init(color: ZiidiStyle.ink.opacity(0.05), location: 0.28),
                        .init(color: ZiidiStyle.ink.opacity(0.79), location: 0.61),
                        .init(color: ZiidiStyle.ink, location: 1)
                    ], startPoint: .top, endPoint: .bottom)
                }
                .accessibilityHidden(true)
            }
            .clipShape(.rect(cornerRadius: 28))
            .overlay {
                RoundedRectangle(cornerRadius: 28)
                    .strokeBorder(.white.opacity(0.20), lineWidth: 1)
                    .allowsHitTesting(false)
            }
            .shadow(color: ZiidiStyle.ink.opacity(0.20), radius: 15, y: 7)
        }
        .buttonStyle(AtlasDepthButton())
        .accessibilityHint("Opens the portfolio")
    }

    @ViewBuilder private var heroMetrics: some View {
        if data.dayChange.count > 0 {
            heroChangeMetric("Today", value: data.dayChange.value, percentFraction: data.dayChange.pct / 100)
        }
        heroMetric("Cash", value: data.summary.cash)
        heroMetric("Unrealized P&L", value: data.summary.pl)
    }

    private func heroMetric(_ title: String, value: Double) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption).foregroundStyle(ZiidiStyle.champagne)
            Text(kes(value)).financialPrivacyMasked(true).font(.subheadline.weight(.semibold).monospacedDigit())
        }
        .accessibilityElement(children: .combine)
    }

    private func heroChangeMetric(_ title: String, value: Double, percentFraction: Double) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption).foregroundStyle(ZiidiStyle.champagne)
            Text(signedKes(value) + " (" + signedPercent(percentFraction) + ")")
                .financialPrivacyMasked(true)
                .font(.subheadline.weight(.semibold).monospacedDigit())
        }
        .accessibilityElement(children: .combine)
    }

    private func sessionCard(_ reported: [WidgetWatchlist.Quote]) -> some View {
        let advancing = reported.filter { ($0.change ?? 0) > 0 }.count
        let declining = reported.filter { ($0.change ?? 0) < 0 }.count
        let flat = reported.count - advancing - declining
        let mint = Color(red: 0.48, green: 0.91, blue: 0.76)
        let coral = Color(red: 1, green: 0.64, blue: 0.48)

        return VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .firstTextBaseline) {
                Text("Market pulse")
                    .font(.system(.title2, design: .serif, weight: .semibold))
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 4)
                Image(systemName: "waveform.path").foregroundStyle(mint).accessibilityHidden(true)
            }
            if reported.isEmpty {
                Text("Daily market breadth appears when exchange quotes report daily change.")
                    .font(.subheadline).foregroundStyle(.white.opacity(0.79))
            } else {
                GeometryReader { geometry in
                    HStack(spacing: 0) {
                        mint.frame(width: geometry.size.width * CGFloat(advancing) / CGFloat(reported.count))
                        Color.white.opacity(0.42).frame(width: geometry.size.width * CGFloat(flat) / CGFloat(reported.count))
                        coral.frame(width: geometry.size.width * CGFloat(declining) / CGFloat(reported.count))
                    }
                    .clipShape(.capsule)
                }
                .frame(height: 7).accessibilityHidden(true)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 20) {
                        pulseMetric(advancing, title: "Advancing", color: mint)
                        pulseMetric(flat, title: "Unchanged", color: .white)
                        pulseMetric(declining, title: "Declining", color: coral)
                    }
                    VStack(alignment: .leading, spacing: 9) {
                        pulseMetric(advancing, title: "Advancing", color: mint)
                        pulseMetric(flat, title: "Unchanged", color: .white)
                        pulseMetric(declining, title: "Declining", color: coral)
                    }
                }
                Text("\(reported.count) instruments with change on the valuation date" + (sample ? " · Sample data" : ""))
                    .font(.footnote).foregroundStyle(.white.opacity(0.74))
            }
        }
        .padding(19)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .background {
            RoundedRectangle(cornerRadius: 24)
                .fill(LinearGradient(colors: [Color(red: 0.08, green: 0.24, blue: 0.22), ZiidiStyle.ink],
                                     startPoint: .topTrailing, endPoint: .bottomLeading))
                .strokeBorder(.white.opacity(0.13), lineWidth: 1)
        }
    }

    private func pulseMetric(_ count: Int, title: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(count.formatted())
                .font(.system(.title, design: .serif, weight: .medium).monospacedDigit())
                .foregroundStyle(color)
            Text(title).font(.caption).foregroundStyle(.white.opacity(0.81))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func watchlist(_ watched: [WidgetWatchlist.Quote]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Watchlist").font(.system(.title2, design: .serif, weight: .semibold)).accessibilityAddTraits(.isHeader)
                Spacer()
                Button(watched.isEmpty ? "Find stocks" : "View all") {
                    route.watchlistRequested = !watched.isEmpty
                    route.tab = "market"
                }
                .font(.subheadline.weight(.semibold))
            }
            if watched.isEmpty {
                Text("Pin instruments in Market to follow their saved quotes here and on your Home Screen.")
                    .font(.subheadline).foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .ziidiSurface(radius: 18)
            } else {
                ScrollView(.horizontal) {
                    HStack(spacing: 9) {
                        ForEach(watched.prefix(6)) { quote in
                            Button {
                                route.watchlistRequested = true
                                route.tab = "market"
                            } label: {
                                quoteTile(quote)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .scrollIndicators(.hidden)
            }
        }
    }

    private func quoteTile(_ quote: WidgetWatchlist.Quote) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(quote.ticker).font(.headline)
            Text(quote.priceLabel).financialPrivacyMasked(true).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            if let change = quote.change {
                Label(signedPercent(change),
                      systemImage: change > 0 ? "arrow.up.right" : change < 0 ? "arrow.down.right" : "minus")
                    .foregroundStyle(change < 0 ? ZiidiStyle.loss : change > 0 ? ZiidiStyle.tint : .secondary)
                    .font(.caption.weight(.semibold).monospacedDigit())
                    .accessibilityLabel("Daily change " + signedPercent(change))
            }
            if quote.history.indices.dropFirst().contains(where: { quote.history[$0 - 1] != nil && quote.history[$0] != nil }) {
                TrendLine(values: quote.history)
                    .stroke((quote.change ?? 0) < 0 ? ZiidiStyle.loss : ZiidiStyle.tint,
                            style: StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
                    .frame(width: 92, height: 20)
                    .accessibilityHidden(true)
            }
            Text(quote.date ?? "Quote date unavailable").font(.caption2).foregroundStyle(.secondary)
        }
        .padding(14)
        .frame(minWidth: 115, minHeight: 103, alignment: .topLeading)
        .ziidiSurface(radius: 18)
        .accessibilityElement(children: .combine)
    }

    private var coverage: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Market news").font(.system(.title2, design: .serif, weight: .semibold)).accessibilityAddTraits(.isHeader)
            ForEach(stories) { leadStory in
                Link(destination: leadStory.url) {
                    VStack(alignment: .leading, spacing: 0) {
                        if leadStory.imageURL != nil {
                            NewsThumbnail(article: leadStory).frame(height: 140)
                        }
                        VStack(alignment: .leading, spacing: 5) {
                            Text(leadStory.byline).font(.caption.weight(.semibold)).foregroundStyle(.teal)
                            Text(leadStory.title).font(.system(.title3, design: .serif, weight: .semibold)).foregroundStyle(.primary)
                        }
                        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .ziidiSurface(radius: 20)
                    .clipShape(.rect(cornerRadius: 20))
                }
            }
            if loadingNews && stories.isEmpty {
                ProgressView("Loading headlines")
            }
            NavigationLink {
                MarketBrief(data: data, account: account)
            } label: {
                actionLabel("Read the market brief", icon: "newspaper", subtitle: "Publishers, disclosures and watchlist coverage")
            }
        }
    }

    private func actionLabel(_ title: String, icon: String, subtitle: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.title3)
                .frame(width: 40, height: 40)
                .foregroundStyle(ZiidiStyle.tint)
                .background {
                    RoundedRectangle(cornerRadius: 13).fill(
                        LinearGradient(colors: [ZiidiStyle.tint.opacity(0.19), ZiidiStyle.tint.opacity(0.06)],
                                       startPoint: .topLeading, endPoint: .bottomTrailing)
                    )
                }
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.headline).foregroundStyle(.primary)
                Text(subtitle).font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 2)
            Image(systemName: "chevron.right").font(.caption.weight(.semibold))
                .foregroundStyle(.secondary).accessibilityHidden(true)
        }
        .padding(13)
        .ziidiSurface(radius: 18)
    }

    @MainActor private func headlines(force: Bool = false) async {
        let edition = await NewsDesk.shared.headlines(force: force)
        guard !Task.isCancelled else { return }
        stories = Array(edition.articles.prefix(3))
        loadingNews = false
    }
}

enum ZiidiStyle {
    static let tint = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.44, green: 0.85, blue: 0.76, alpha: 1)
            : UIColor(red: 0.03, green: 0.37, blue: 0.33, alpha: 1)
    })
    static let canvas = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.05, green: 0.09, blue: 0.11, alpha: 1)
            : UIColor(red: 0.96, green: 0.96, blue: 0.93, alpha: 1)
    })
    static let paper = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.10, green: 0.15, blue: 0.17, alpha: 1)
            : UIColor(red: 0.995, green: 0.995, blue: 0.98, alpha: 1)
    })
    static let ink = Color(red: 0.02, green: 0.11, blue: 0.15)
    static let champagne = Color(red: 0.97, green: 0.88, blue: 0.71)
    static let loss = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 1, green: 0.66, blue: 0.45, alpha: 1)
            : UIColor(red: 0.65, green: 0.30, blue: 0.16, alpha: 1)
    })
}

extension View {
    func ziidiSurface(radius: CGFloat) -> some View {
        background {
            RoundedRectangle(cornerRadius: radius)
                .fill(ZiidiStyle.paper)
                .strokeBorder(ZiidiStyle.tint.opacity(0.12), lineWidth: 1)
                .shadow(color: ZiidiStyle.ink.opacity(0.07), radius: 8, y: 3)
        }
    }
}
