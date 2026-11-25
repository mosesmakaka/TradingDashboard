import Charts
import SwiftUI

enum AtlasDesign {
    static let inset: CGFloat = 18
    static let spacing: CGFloat = 20
    static let title = Font.system(.largeTitle, design: .serif, weight: .semibold)
    static let heading = Font.system(.title2, design: .serif, weight: .semibold)
    static let transition = Animation.easeInOut(duration: 0.22)
}

/// A static, resolution-independent illustration for the research entry point.
struct IntelligencePrism: View {
    var body: some View {
        Canvas { context, size in
            let center = CGPoint(x: size.width / 2, y: size.height / 2)
            let radius = min(size.width, size.height) * 0.37
            let points = (0..<6).map { index in
                let angle = Double(index) * .pi / 3 - .pi / 2
                return CGPoint(x: center.x + cos(angle) * radius, y: center.y + sin(angle) * radius)
            }
            for index in points.indices {
                var facet = Path()
                facet.move(to: center)
                facet.addLine(to: points[index])
                facet.addLine(to: points[(index + 1) % points.count])
                facet.closeSubpath()
                context.fill(facet, with: .color(index.isMultiple(of: 2) ? ZiidiStyle.champagne.opacity(0.18) : .mint.opacity(0.34)))
                context.stroke(facet, with: .color(.white.opacity(0.65)), lineWidth: 0.7)
            }
            let bounds = CGRect(x: center.x - radius * 1.22, y: center.y - radius * 1.22,
                                width: radius * 2.44, height: radius * 2.44)
            context.stroke(Path(ellipseIn: bounds), with: .color(.mint.opacity(0.55)), lineWidth: 0.8)
        }
        .accessibilityHidden(true)
    }
}

struct LensBanner: View {
    let title: String
    let subtitle: String
    var arrow = false

    var body: some View {
        HStack(spacing: 14) {
            IntelligencePrism().frame(width: 54, height: 60)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(AtlasDesign.heading)
                Text(subtitle).font(.subheadline).foregroundStyle(.white.opacity(0.82))
            }
            Spacer(minLength: 0)
            if arrow {
                Image(systemName: "arrow.up.right").font(.subheadline.weight(.semibold)).accessibilityHidden(true)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .background(ZiidiStyle.ink, in: .rect(cornerRadius: 20))
        .accessibilityElement(children: .combine)
    }
}

struct CompanyDossier<PinAction: View>: View {
    let stock: Dashboard.Instrument
    let data: Dashboard
    let account: AccountConnection
    @ViewBuilder let pinAction: () -> PinAction
    @AppStorage("privacyMode") private var privacyMode = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var selectedDate: Date?

    private struct Quote: Identifiable {
        let date: String
        let time: Date
        let value: Double
        let segment: Int
        var id: String { date }
    }

    private var recorded: [Quote] {
        var segment = 0
        return stock.history.sorted { $0.date < $1.date }.compactMap { point in
            guard let value = point.value, value.isFinite, value > 0,
                  let time = try? Date(point.date, strategy: .iso8601.year().month().day().dateSeparator(.dash))
            else { segment += 1; return nil }
            return Quote(date: point.date, time: time, value: value, segment: segment)
        }
    }

    var body: some View {
        let observations = Array(recorded.suffix(24))
        let selected = selectedDate.flatMap { date in
            observations.min { abs($0.time.timeIntervalSince(date)) < abs($1.time.timeIntervalSince(date)) }
        }
        ScrollView {
            VStack(alignment: .leading, spacing: AtlasDesign.spacing) {
                VStack(alignment: .leading, spacing: 8) {
                    ListingMark(ticker: stock.ticker)
                    Text(stock.name).font(AtlasDesign.title).accessibilityAddTraits(.isHeader)
                    if !stock.sector.isEmpty { Text(stock.sector).foregroundStyle(.secondary) }
                    if data.source == "Synthetic demonstration quotes" { Text("Sample security").font(.caption.weight(.semibold)) }
                    Text("Saved quote · " + (stock.date ?? "Date unavailable"))
                        .font(.subheadline).foregroundStyle(.secondary)
                    LabeledContent("Price") {
                        Text(privacyMode ? "Hidden" : (stock.price.map(kes) ?? "Unavailable"))
                            .font(.title2.weight(.semibold).monospacedDigit())
                    }
                    if let change = stock.marketSignal.change {
                        Label("Recorded move " + signedPercent(change),
                              systemImage: change > 0 ? "arrow.up.right" : change < 0 ? "arrow.down.right" : "minus")
                            .font(.subheadline.monospacedDigit())
                    }
                    pinAction().buttonStyle(.glass)
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                VStack(alignment: .leading, spacing: 10) {
                    Text("Price history").font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
                    if privacyMode {
                        Label("Prices hidden", systemImage: "eye.slash")
                    } else if observations.isEmpty {
                        Text("No dated prices are saved for this instrument.").foregroundStyle(.secondary)
                    } else {
                        priceChart(observations, selected: selected)
                    }
                    if privacyMode == false {
                        NavigationLink("Compare recorded prices") {
                            HistoryScreen(points: stock.history, title: stock.ticker)
                        }
                    }
                }
                .padding(AtlasDesign.inset)
                .ziidiSurface(radius: 20)

                NavigationLink {
                    AssistantScreen(account: account, data: data,
                        initialQuestion: "What do the saved price observations and attributed headlines say about \(stock.ticker)? Distinguish the observed move from possible explanations.")
                } label: {
                    LensBanner(title: "Explain the move", subtitle: "Investigate \(stock.ticker) with Intelligence Lens", arrow: true)
                }
                .buttonStyle(.plain)
                .disabled(privacyMode)

                if account.connected {
                    NavigationLink {
                        ResearchLab(account: account, initialTicker: stock.ticker)
                    } label: {
                        Label("Research and model \(stock.ticker)", systemImage: "slider.horizontal.3")
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }
                    .buttonStyle(.glass)
                }

                IssuerResearchPanel(ticker: stock.ticker)
                ListingNews(stock: stock)
            }
            .frame(maxWidth: 620, alignment: .leading)
            .padding(AtlasDesign.inset)
            .frame(maxWidth: .infinity)
        }
        .background(ZiidiStyle.canvas.ignoresSafeArea())
        .navigationTitle(stock.ticker)
        .navigationBarTitleDisplayMode(.inline)
    }

    private func priceChart(_ quotes: [Quote], selected: Quote?) -> some View {
        return VStack(alignment: .leading, spacing: 8) {
            if let selected {
                Text(selected.date + " · " + kes(selected.value))
                    .font(.subheadline.monospacedDigit())
            } else {
                Text("KSh per share · latest saved observations").font(.footnote).foregroundStyle(.secondary)
            }
            Chart {
                ForEach(quotes) { quote in
                    LineMark(x: .value("Date", quote.time), y: .value("KSh", quote.value), series: .value("Segment", quote.segment))
                        .foregroundStyle(ZiidiStyle.tint)
                    PointMark(x: .value("Date", quote.time), y: .value("KSh", quote.value))
                        .foregroundStyle(ZiidiStyle.tint)
                        .symbolSize(quote.date == selected?.date ? 52 : 14)
                }
            }
            .chartYScale(domain: .automatic(includesZero: false))
            .chartXAxis {
                AxisMarks(values: Array(Set([quotes.first?.time, quotes.last?.time].compactMap { $0 })).sorted()) { _ in
                    AxisValueLabel(format: .dateTime.month(.abbreviated).day())
                }
            }
            .chartXSelection(value: $selectedDate)
            .frame(height: 150)
            .environment(\.timeZone, TimeZone(secondsFromGMT: 0)!)
            .accessibilityLabel("Saved price observations in Kenyan shillings")
            .animation(reduceMotion ? nil : AtlasDesign.transition, value: selectedDate)
            DisclosureGroup("Price observations") {
                ForEach(quotes.reversed()) { quote in
                    LabeledContent(quote.date, value: kes(quote.value)).font(.subheadline.monospacedDigit())
                }
            }
        }
    }
}

@MainActor
final class IssuerIntelligence: ObservableObject {
    static let shared = IssuerIntelligence()

    struct Edition: Decodable {
        let checkedAt: Date
        let companies: [Company]
        let marketSource: Company?
        let breadth: Breadth?
    }

    struct Company: Decodable, Identifiable {
        let ticker, issuer, status: String
        let sourceURL: URL
        let lastSuccessAt: Date?
        let newDisclosures: Int?
        let documents: [Document]
        var id: String { ticker }
    }

    struct Document: Decodable, Identifiable {
        let url: URL
        let title, category: String
        var id: URL { url }
    }

    struct Breadth: Decodable {
        let quoteDate, status: String
        let comparableSymbols, rising, falling, unchanged: Int
        let unusual: Int?
    }

    @Published private(set) var edition: Edition?
    @Published private(set) var unavailable = false
    @Published private(set) var loading = false

    func refresh() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let url = URL(string: AccountConnection.origin + "/api/v1/issuer-intelligence")!
            let session = URLSession(configuration: .ephemeral)
            defer { session.finishTasksAndInvalidate() }
            let (bytes, response) = try await session.data(for: URLRequest(url: url, timeoutInterval: 15))
            guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.url == url else {
                throw AppFailure("Issuer feed unavailable.")
            }
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .custom { decoder in
                let value = try decoder.singleValueContainer().decode(String.self)
                return try Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(value)
            }
            edition = try decoder.decode(Edition.self, from: bytes)
            unavailable = false
        } catch {
            if !Task.isCancelled { unavailable = true }
        }
    }
}

struct IssuerResearchPanel: View {
    var ticker: String? = nil
    @ObservedObject private var feed = IssuerIntelligence.shared

    private var company: IssuerIntelligence.Company? {
        feed.edition?.companies.first { $0.ticker == ticker }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label(ticker == nil ? "Market intelligence" : "Issuer disclosures", systemImage: "building.columns")
                .font(AtlasDesign.heading)
                .accessibilityAddTraits(.isHeader)
            if feed.loading && feed.edition == nil {
                ProgressView("Loading research")
            } else if feed.edition == nil || feed.unavailable {
                Text(feed.edition == nil ? "Issuer research is currently unavailable." : "Could not refresh. Showing the last indexed edition.")
                    .font(.footnote).foregroundStyle(.secondary)
            }

            if let checked = feed.edition?.checkedAt, Date().timeIntervalSince(checked) > 172_800 {
                Text("The index has not run in the past 48 hours.").font(.footnote).foregroundStyle(.secondary)
            }

            if let ticker {
                if let company {
                    Link("Open \(company.issuer) investor relations", destination: company.sourceURL)
                    if let checked = company.lastSuccessAt {
                        Text("Indexed " + checked.formatted(date: .abbreviated, time: .omitted))
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    if company.status != "indexed" {
                        Text(company.status == "stale" ? "Showing the last successful index." : "The source could not be indexed.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    if let count = company.newDisclosures, count > 0 {
                        Text("\(count) new links since the previous index.").font(.footnote)
                    }
                    ForEach(company.documents.prefix(5)) { document in
                        Link(destination: document.url) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(document.title).font(.subheadline.weight(.semibold))
                                Text(document.category).font(.caption).foregroundStyle(.secondary)
                            }
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        }
                    }
                } else if feed.edition != nil {
                    Text("Issuer coverage is not available for \(ticker).").font(.footnote).foregroundStyle(.secondary)
                }
            } else if let edition = feed.edition {
                if let breadth = edition.breadth, breadth.comparableSymbols > 0 {
                    LabeledContent("Saved market session", value: breadth.quoteDate)
                    Text("\(breadth.rising) rose · \(breadth.falling) fell · \(breadth.unchanged) unchanged")
                        .font(.headline.monospacedDigit())
                    Text("Across \(breadth.comparableSymbols) instruments with comparable prices from the same source.")
                        .font(.footnote).foregroundStyle(.secondary)
                    if breadth.status == "stale" { Text("Market analysis refresh failed.").font(.footnote) }
                } else {
                    Text("No comparable saved market prices.").font(.footnote).foregroundStyle(.secondary)
                }
                if let count = edition.breadth?.unusual, count > 0 {
                    Text("\(count) unusual moves against their own saved price history.").font(.footnote)
                }
                if let regulator = edition.marketSource {
                    Link(regulator.issuer + " market reports", destination: regulator.sourceURL)
                    ForEach(regulator.documents.prefix(2)) { document in
                        Link(document.title, destination: document.url).font(.subheadline)
                    }
                }
                let covered = edition.companies.filter { !$0.documents.isEmpty }.count
                Text("Disclosures indexed for \(covered) of \(edition.companies.count) monitored issuers.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .ziidiSurface(radius: 20)
        .task { if feed.edition == nil { await feed.refresh() } }
    }
}

struct AtlasDepthButton: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .rotation3DEffect(.degrees(configuration.isPressed && !reduceMotion ? 5 : 0), axis: (x: 1, y: 0, z: 0), anchor: .top)
            .offset(y: configuration.isPressed && !reduceMotion ? 3 : 0)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: configuration.isPressed)
    }
}
