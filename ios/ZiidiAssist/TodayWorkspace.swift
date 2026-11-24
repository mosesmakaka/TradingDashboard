import SwiftUI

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
        let change: Double?
        if let latest = recorded.last, let prior = recorded.dropLast().last,
           session == latest.date, let price, price == latest.value,
           let previous = prior.value, previous > 0 {
            let move = price / previous - 1
            change = move.isFinite ? move : nil
        } else {
            change = nil
        }
        return .init(ticker: ticker, price: price, date: session, change: change, history: recorded.map(\.value))
    }
}

struct TodayWorkspace: View {
    let data: Dashboard
    @ObservedObject var account: AccountConnection
    @ObservedObject private var route = PortfolioNavigation.shared
    @AppStorage(WidgetWatchlist.watchlistKey) private var savedPins = Data()
    @State private var leadStory: NewsItem?
    @State private var loadingNews = true
    let reloadPortfolio: () async -> Void

    private var sample: Bool { data.source == "Synthetic demonstration quotes" }
    private var pins: Set<String> { (try? JSONDecoder().decode(Set<String>.self, from: savedPins)) ?? [] }

    var body: some View {
        let signals = data.instruments.map(\.marketSignal)
        let paired = signals.filter { $0.change != nil && $0.date == data.date }
        let watched = signals.filter { pins.contains($0.ticker) }.sorted(by: WidgetWatchlist.Quote.rankedBefore)
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                hero
                sessionCard(paired)
                watchlist(watched)
                coverage
                if account.connected {
                    VStack(spacing: 10) {
                        NavigationLink {
                            TradingMonitor(account: account)
                        } label: {
                            actionLabel("Alerts & broker orders", icon: "bell.badge",
                                        subtitle: "Review your rules and broker activity")
                        }
                        NavigationLink {
                            ResearchLab(account: account)
                        } label: {
                            actionLabel("Research lab", icon: "chart.line.uptrend.xyaxis",
                                        subtitle: "Explore price moves and test scenarios")
                        }
                    }
                }
            }
            .frame(maxWidth: 620)
            .padding(.horizontal, 18)
            .padding(.bottom, 24)
            .frame(maxWidth: .infinity)
        }
        .background {
            LinearGradient(colors: [ZiidiStyle.tint.opacity(0.08), ZiidiStyle.canvas, ZiidiStyle.canvas],
                           startPoint: .topTrailing, endPoint: .bottomLeading)
                .ignoresSafeArea()
        }
        .navigationTitle("Today")
        .refreshable {
            if account.connected { await reloadPortfolio() }
            await headlines(force: true)
        }
        .task { await headlines() }
    }

    private var hero: some View {
        Button {
            route.tab = "portfolio"
        } label: {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .firstTextBaseline) {
                    Label(sample ? "Sample portfolio" : "Nairobi Securities Exchange", systemImage: "circle.hexagongrid.fill")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(ZiidiStyle.champagne)
                    Spacer(minLength: 4)
                    Image(systemName: "arrow.up.right")
                        .font(.caption.weight(.semibold))
                        .frame(width: 33, height: 33)
                        .background(.white.opacity(0.12), in: .circle)
                        .accessibilityHidden(true)
                }
                Spacer(minLength: 88)
                VStack(alignment: .leading, spacing: 3) {
                    Text("Account value").font(.subheadline).foregroundStyle(.white.opacity(0.88))
                    Text(kes(data.summary.account))
                        .font(.system(.largeTitle, design: .serif, weight: .semibold).leading(.tight))
                        .monospacedDigit().minimumScaleFactor(0.65).lineLimit(1)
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
        .buttonStyle(.plain)
        .accessibilityHint("Opens the portfolio")
    }

    @ViewBuilder private var heroMetrics: some View {
        heroMetric("Cash", value: data.summary.cash)
        heroMetric("Unrealized gain / loss", value: data.summary.pl)
    }

    private func heroMetric(_ title: String, value: Double) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption).foregroundStyle(ZiidiStyle.champagne)
            Text(kes(value)).font(.subheadline.weight(.semibold).monospacedDigit())
        }
        .accessibilityElement(children: .combine)
    }

    private func sessionCard(_ paired: [WidgetWatchlist.Quote]) -> some View {
        let advancing = paired.filter { ($0.change ?? 0) > 0 }.count
        let declining = paired.filter { ($0.change ?? 0) < 0 }.count
        let flat = paired.count - advancing - declining
        return VStack(alignment: .leading, spacing: 12) {
            Label("Market pulse", systemImage: "waveform.path")
                .font(.system(.title2, design: .serif, weight: .semibold)).accessibilityAddTraits(.isHeader)
            if paired.isEmpty {
                Text("Session moves appear when two saved sessions contain matching quotes.")
                    .font(.subheadline).foregroundStyle(.secondary)
            } else {
                GeometryReader { geometry in
                    HStack(spacing: 0) {
                        segment(advancing, of: paired.count, width: geometry.size.width, color: .teal)
                        segment(flat, of: paired.count, width: geometry.size.width, color: .gray)
                        segment(declining, of: paired.count, width: geometry.size.width, color: ZiidiStyle.loss)
                    }
                    .clipShape(.capsule)
                    .overlay { Capsule().strokeBorder(.primary.opacity(0.08), lineWidth: 1) }
                }
                .frame(height: 9).accessibilityHidden(true)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 16) { breadth(advancing, flat, declining) }
                    VStack(alignment: .leading, spacing: 5) { breadth(advancing, flat, declining) }
                }
                .font(.subheadline.weight(.medium))
                Text("\(paired.count) instruments with comparable quotes" + (sample ? " · Sample data" : ""))
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(17)
        .frame(maxWidth: .infinity, alignment: .leading)
        .ziidiSurface(radius: 22)
    }

    private func segment(_ count: Int, of total: Int, width: CGFloat, color: Color) -> some View {
        color.frame(width: width * CGFloat(count) / CGFloat(total))
    }

    @ViewBuilder private func breadth(_ advancing: Int, _ flat: Int, _ declining: Int) -> some View {
        pulseMetric(advancing, title: "Advancing", color: ZiidiStyle.tint)
        pulseMetric(flat, title: "Unchanged", color: .secondary)
        pulseMetric(declining, title: "Declining", color: ZiidiStyle.loss)

    }

    private func pulseMetric(_ count: Int, title: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(count.formatted())
                .font(.system(.title2, design: .serif, weight: .semibold).monospacedDigit())
                .foregroundStyle(color)
            Text(title).font(.caption).foregroundStyle(.secondary)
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
            Text(quote.priceLabel).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            if let change = quote.change {
                Label(change.formatted(.percent.precision(.fractionLength(1))),
                      systemImage: change > 0 ? "arrow.up.right" : change < 0 ? "arrow.down.right" : "minus")
                    .foregroundStyle(change < 0 ? Color.orange : Color.teal)
                    .font(.caption.weight(.semibold))
                    .accessibilityLabel("Session change " + change.formatted(.percent))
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
            if let leadStory {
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
            } else if loadingNews {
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
        leadStory = edition.articles.first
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
