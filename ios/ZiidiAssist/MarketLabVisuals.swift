/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/MarketLabVisuals.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Charts
import SwiftUI

struct MarketLabEdition: Decodable {
    let checkedAt: Date
    let prices: Prices
    let followUps: [FollowUp]?

    struct FollowUp: Decodable, Identifiable {
        let id, ticker, title, nextCheck: String
        let urls: [URL]
    }
    let research: Research
    let indicators: KenyaRatesCard.Indicators?

    struct Prices: Decodable {
        let status, providerStatus: String
        let quoteDate, previousDate: String?
        let ageDays: Int?
        let rosterCount, comparableCount, advancing, unchanged, declining: Int
        let medianMovePct: Double?
        let sources: [String]
        let sectors: [Sector]
        let movers: [Mover]

        struct Sector: Decodable, Identifiable {
            let sector: String
            let count: Int
            let medianMovePct: Double
            var id: String { sector }
        }
        struct Mover: Decodable, Identifiable {
            let ticker: String
            let sector, source: String?
            let changePct, price: Double
            var id: String { ticker }
        }
    }

    struct Research: Decodable {
        let days: [Day]
        let topics: [Topic]
        let sectors: [Sector]
        let highlights: [Highlight]
        let indexedSourceCount, retainedSourceCount, unavailableSourceCount: Int

        struct Day: Decodable, Identifiable {
            let date: String
            let issuer, official, reporting: Int
            var total: Int { issuer + official + reporting }
            var id: String { date }
        }
        struct Topic: Decodable, Identifiable {
            let topic: String
            let count: Int
            var id: String { topic }
        }
        struct Sector: Decodable, Identifiable {
            let sector: String
            let count: Int
            var id: String { sector }
        }
        struct Highlight: Decodable, Identifiable {
            let title, source, kind, dateBasis, topic, sourceStatus: String
            let url: URL
            let date: Date
            let tickers, sectors: [String]
            var id: URL { url }
            var nairobiDay: String {
                var format = Date.ISO8601FormatStyle().year().month().day().dateSeparator(.dash)
                format.timeZone = TimeZone(secondsFromGMT: 10_800)!
                return date.formatted(format)
            }
        }
    }

    private static var cacheFile: URL {
        URL.cachesDirectory.appending(path: "public-market-lab-v1.json")
    }

    static func saved() -> Self? {
        guard let data = try? Data(contentsOf: cacheFile), data.count <= 512_000 else { return nil }
        return try? CentralIntelligenceAPI.decode(Self.self, from: data)
    }

    static func save(_ data: Data) {
        try? data.write(to: cacheFile, options: .atomic)
    }
}

struct MarketLabVisuals: View {
    let edition: MarketLabEdition
    let ticker: String?
    let retained: Bool
    @Environment(\.privacyMode) private var privacyMode
    @State private var selectedDate: String?
    @State private var grouping = Grouping.topic

    private enum Grouping: String, CaseIterable, Identifiable {
        case topic = "Topic"
        case sector = "Sector"
        var id: Self { self }
    }

    private var research: MarketLabEdition.Research { edition.research }
    private var day: MarketLabEdition.Research.Day? { research.days.first { $0.date == selectedDate } }
    private var datedLinks: [MarketLabEdition.Research.Highlight] {
        guard let day else { return research.highlights }
        return research.highlights.filter { $0.nairobiDay == day.date }
    }
    private let issuerColor = Color(red: 0.41, green: 0.84, blue: 0.73)
    private let officialColor = Color(red: 0.98, green: 0.79, blue: 0.47)
    private let reportingColor = Color(red: 0.54, green: 0.74, blue: 0.98)

    var body: some View {
        Section {
            activity
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
        } footer: {
            VStack(alignment: .leading, spacing: 3) {
                Text((retained ? "Saved edition · " : "Edition checked ") + edition.checkedAt.formatted(date: .abbreviated, time: .shortened))
                if retained {
                    Text("Refresh failed. Swipe down to try again.")
                } else if Date.now.timeIntervalSince(edition.checkedAt) >= 1800 {
                    Label("Latest collection is overdue", systemImage: "clock.badge.exclamationmark")
                }
                Text("Issuer and official documents use first-indexed dates. Reporting uses publication dates.")
                Text("\(research.indexedSourceCount) indexed · \(research.retainedSourceCount) retained · \(research.unavailableSourceCount) unavailable sources")
            }
        }
        if let items = edition.followUps, !items.isEmpty {
            let scoped = items.filter { ticker == nil || $0.ticker == CentralIntelligenceAPI.canonicalTicker(ticker ?? "") }
            if !scoped.isEmpty {
                Section("What to watch") {
                    ForEach(scoped) { item in
                        NavigationLink {
                            LabSourceList(title: item.ticker, rows: research.highlights.filter { item.urls.contains($0.url) })
                        } label: {
                            VStack(alignment: .leading, spacing: 5) {
                                Text(item.ticker).font(.caption.bold()).foregroundStyle(ZiidiStyle.tint)
                                Text(item.title).font(.headline)
                                Label(item.nextCheck, systemImage: "scope").font(.subheadline).foregroundStyle(.secondary)
                            }.padding(.vertical, 4)
                        }
                    }
                }
            }
        }
        if let ticker {
            let symbol = CentralIntelligenceAPI.canonicalTicker(ticker)
            let matches = research.highlights.filter { $0.tickers.contains(symbol) }
            Section("\(ticker) in this edition") {
                if matches.isEmpty { Text("No linked evidence in this seven-day window.").foregroundStyle(.secondary) }
                else { evidenceLink(symbol, rows: matches) }
            }
        }
        if !research.topics.isEmpty || !research.sectors.isEmpty { researchMap }
        if !privacyMode {
            priceSection
            if let indicators = edition.indicators {
                Section("Kenyan rates & currency") { KenyaRatesCard(indicators: indicators) }
            }
        } else {
            Section { Label("Price and rate figures hidden", systemImage: "eye.slash").foregroundStyle(.secondary) }
        }
    }

    private var activity: some View {
        VStack(alignment: .leading, spacing: 14) {
            Label("Nairobi research activity", systemImage: "waveform.path.ecg")
                .font(.subheadline.weight(.semibold)).foregroundStyle(ZiidiStyle.champagne)
                .accessibilityAddTraits(.isHeader)
            VStack(alignment: .leading, spacing: 2) {
                let count = day?.total ?? research.days.reduce(0) { $0 + $1.total }
                Text(count.formatted()).font(.system(.largeTitle, design: .serif, weight: .bold)).monospacedDigit()
                Text(day.map { "source links · " + labDayLabel($0.date) } ?? "source links over seven days")
                    .font(.subheadline)
            }.accessibilityElement(children: .combine)
            if research.days.contains(where: { $0.total > 0 }) {
                Chart(research.days) { item in
                    BarMark(x: .value("Nairobi day", item.date), y: .value("Links", item.issuer), width: .ratio(0.58))
                        .foregroundStyle(issuerColor)
                        .accessibilityLabel("\(labDayLabel(item.date)), issuer").accessibilityValue("\(item.issuer)")
                    BarMark(x: .value("Nairobi day", item.date), y: .value("Links", item.official), width: .ratio(0.58))
                        .foregroundStyle(officialColor)
                        .accessibilityLabel("\(labDayLabel(item.date)), official").accessibilityValue("\(item.official)")
                    BarMark(x: .value("Nairobi day", item.date), y: .value("Links", item.reporting), width: .ratio(0.58))
                        .foregroundStyle(reportingColor)
                        .accessibilityLabel("\(labDayLabel(item.date)), reporting").accessibilityValue("\(item.reporting)")
                    if item.date == day?.date {
                        RuleMark(x: .value("Selected day", item.date))
                            .foregroundStyle(.white.opacity(0.6)).lineStyle(StrokeStyle(dash: [3, 3]))
                    }
                }
                .chartXSelection(value: $selectedDate)
                .chartXAxis {
                    AxisMarks(values: research.days.map(\.date)) { value in
                        AxisValueLabel {
                            if let date = value.as(String.self) {
                                Text(String(date.suffix(2))).foregroundStyle(.white.opacity(0.85))
                            }
                        }
                    }
                }
                .chartYAxis {
                    AxisMarks(values: .automatic(desiredCount: 3)) { _ in
                        AxisGridLine().foregroundStyle(.white.opacity(0.17))
                        AxisValueLabel().foregroundStyle(.white.opacity(0.8))
                    }
                }
                .frame(height: 118)
            } else {
                Text("No dated links were collected in this window.").font(.subheadline)
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 14) { legend }
                VStack(alignment: .leading, spacing: 5) { legend }
            }.font(.caption)
            Divider().overlay(.white.opacity(0.25))
            ViewThatFits(in: .horizontal) {
                HStack { dayPicker; Spacer(); activitySources }
                VStack(alignment: .leading) { dayPicker; activitySources }
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .background(ZiidiStyle.ink, in: RoundedRectangle(cornerRadius: 20))
    }

    @ViewBuilder private var legend: some View {
        Label("Issuer", systemImage: "building.2.fill").foregroundStyle(issuerColor)
        Label("Official", systemImage: "building.columns.fill").foregroundStyle(officialColor)
        Label("Reporting", systemImage: "newspaper.fill").foregroundStyle(reportingColor)
    }

    private var dayPicker: some View {
        Menu {
            Picker("Evidence window", selection: $selectedDate) {
                Text("All seven days").tag(nil as String?)
                ForEach(research.days) { day in Text(labDayLabel(day.date)).tag(Optional(day.date)) }
            }
        } label: {
            Label(day.map { labDayLabel($0.date) } ?? "All days", systemImage: "calendar")
                .font(.subheadline.weight(.semibold)).frame(minHeight: 44)
        }
        .buttonStyle(.borderless).tint(.white)
    }

    private var activitySources: some View {
        NavigationLink {
            LabSourceList(title: day.map { labDayLabel($0.date) } ?? "Edition sources", rows: datedLinks)
        } label: {
            Label("Read sources", systemImage: "arrow.up.right").font(.subheadline.weight(.semibold))
                .foregroundStyle(issuerColor).frame(minHeight: 44)
        }.buttonStyle(.borderless)
    }

    private var researchMap: some View {
        let entries = grouping == .topic ? research.topics.map { ($0.topic, $0.count) }
                                         : research.sectors.map { ($0.sector, $0.count) }
        let most = max(1, entries.map(\.1).max() ?? 0)
        return Section {
            Picker("Group sources by", selection: $grouping) {
                ForEach(Grouping.allCases) { option in Text(option.rawValue).tag(option) }
            }.pickerStyle(.segmented)
            if entries.isEmpty {
                Text("No links matched a sector in this edition.").foregroundStyle(.secondary)
            }
            ForEach(entries, id: \.0) { name, count in
                NavigationLink {
                    LabSourceList(title: name.capitalized, rows: research.highlights.filter {
                        grouping == .topic ? $0.topic == name : $0.sectors.contains(name)
                    })
                } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        LabeledContent(name.capitalized, value: count.formatted()).font(.subheadline.weight(.medium))
                        ProgressView(value: Double(count), total: Double(most))
                            .tint(ZiidiStyle.tint).accessibilityHidden(true)
                    }.padding(.vertical, 3)
                }.accessibilityLabel("\(name), \(count) source links")
            }
        } header: { Text("Where coverage clusters") } footer: {
            Text(grouping == .topic ? "Links collected over the seven-day window." : "Links mentioning companies in each sector. One link can cover multiple sectors.")
        }
    }

    @ViewBuilder private var priceSection: some View {
        let prices = edition.prices
        Section {
            if prices.status == "available", prices.comparableCount > 0 {
                VStack(alignment: .leading, spacing: 12) {
                    if let median = prices.medianMovePct {
                        Text(signedPercent(median / 100)).font(AtlasDesign.heading.monospacedDigit())
                        Text("Median move across \(prices.comparableCount) paired listings").font(.subheadline)
                    }
                    let all = Double(prices.comparableCount)
                    ForEach([("Advanced", prices.advancing), ("Unchanged", prices.unchanged), ("Declined", prices.declining)], id: \.0) { name, count in
                        ProgressView(value: Double(count), total: all) { LabeledContent(name, value: count.formatted()) }
                            .tint(name == "Advanced" ? ZiidiStyle.tint : name == "Declined" ? ZiidiStyle.loss : .gray)
                    }
                }.padding(.vertical, 5)
                if !prices.sectors.isEmpty {
                    NavigationLink("Compare sector moves") { LabPriceSectors(prices: prices) }
                }
                if !prices.movers.isEmpty {
                    NavigationLink("Largest recorded moves") { LabMovers(prices: prices) }
                }
            } else {
                Label("Comparable prices unavailable", systemImage: "chart.bar.xaxis")
                Text(prices.status == "provider-unconfigured" ? "The public quote provider hasn’t been connected." :
                     prices.status == "provider-unavailable" ? "The public quote provider is unavailable." :
                     "Two comparable observations are needed for a listing.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        } header: { Text("NSE price breadth") } footer: {
            if let from = prices.previousDate, let to = prices.quoteDate {
                Text("\(from) → \(to) · \(prices.comparableCount) of \(prices.rosterCount) listed counters")
                if prices.providerStatus == "retained" { Text("Showing the last successful quote collection.") }
                if let age = prices.ageDays, age > 0 { Text("Latest saved price was \(age) calendar days before this edition.") }
                if !prices.sources.isEmpty { Text(prices.sources.joined(separator: " · ")) }
            }
        }
    }

    private func evidenceLink(_ title: String, rows: [MarketLabEdition.Research.Highlight]) -> some View {
        NavigationLink {
            LabSourceList(title: title, rows: rows)
        } label: {
            LabeledContent("Open company sources", value: rows.count.formatted())
        }
    }
}

private func labDayLabel(_ raw: String) -> String {
    let style = Date.ISO8601FormatStyle().year().month().day().dateSeparator(.dash)
    guard let date = try? style.parse(raw) else { return raw }
    var format = Date.FormatStyle(date: .abbreviated, time: .omitted)
    format.timeZone = TimeZone(secondsFromGMT: 0)!
    return date.formatted(format)
}

private struct LabSourceList: View {
    let title: String
    let rows: [MarketLabEdition.Research.Highlight]

    var body: some View {
        List {
            if rows.isEmpty {
                ContentUnavailableView("No source links", systemImage: "doc.text.magnifyingglass")
            }
            ForEach(rows) { row in
                VStack(alignment: .leading, spacing: 6) {
                    Text(row.source).font(.caption.weight(.bold)).foregroundStyle(ZiidiStyle.tint)
                    if row.url.scheme?.lowercased() == "https", row.url.host != nil, row.url.user == nil, row.url.password == nil {
                        Link(row.title, destination: row.url).font(.headline)
                    } else { Text(row.title).font(.headline) }
                    Text([row.dateBasis.capitalized + " " + labDayLabel(row.nairobiDay),
                          row.sourceStatus == "retained" ? "Retained source" : nil,
                          row.tickers.isEmpty ? nil : row.tickers.joined(separator: " · ")]
                        .compactMap { $0 }.joined(separator: " · "))
                        .font(.caption).foregroundStyle(.secondary)
                }.padding(.vertical, 3)
            }
        }.navigationTitle(title)
    }
}

private struct LabPriceSectors: View {
    let prices: MarketLabEdition.Prices

    var body: some View {
        List {
            Section("Median price move") {
                ForEach(prices.sectors) { row in
                    VStack(alignment: .leading, spacing: 3) {
                        LabeledContent(row.sector, value: signedPercent(row.medianMovePct / 100))
                            .font(.headline.monospacedDigit())
                        Text("\(row.count) comparable listings").font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }.navigationTitle("Sector moves")
    }
}

private struct LabMovers: View {
    let prices: MarketLabEdition.Prices

    var body: some View {
        List {
            Section {
                Chart(prices.movers) { item in
                    BarMark(x: .value("Price change (%)", item.changePct), y: .value("Listing", item.ticker))
                        .foregroundStyle(item.changePct < 0 ? ZiidiStyle.loss : ZiidiStyle.tint)
                }.frame(height: CGFloat(max(1, prices.movers.count)) * 32 + 30)
                    .accessibilityLabel("Largest recorded price changes in percent")
                ForEach(prices.movers) { item in
                    VStack(alignment: .leading, spacing: 5) {
                        LabeledContent(item.ticker, value: signedPercent(item.changePct / 100))
                            .font(.headline.monospacedDigit())
                        Text([kes(item.price), item.sector, item.source].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            } header: {
                Text([prices.previousDate, prices.quoteDate].compactMap { $0 }.joined(separator: " → "))
            }
        }.navigationTitle("Largest moves")
    }
}
