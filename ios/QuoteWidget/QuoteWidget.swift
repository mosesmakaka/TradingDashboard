import ActivityKit
import SwiftUI
import WidgetKit

private struct QuoteEntry: TimelineEntry {
    let date: Date
    let watchlist: WidgetWatchlist?
    var sharedContainerAvailable = true
}

private struct QuoteProvider: TimelineProvider {
    func placeholder(in context: Context) -> QuoteEntry {
        let quotes = [
            WidgetWatchlist.Quote(ticker: "DEMO-A", price: 42, date: "2026-11-20", change: 0.024, history: [39, 40, nil, 40, 41, 42]),
            WidgetWatchlist.Quote(ticker: "DEMO-B", price: 98, date: "2026-11-20", change: -0.01, history: [104, 101, 103, 102, 99, 98]),
            WidgetWatchlist.Quote(ticker: "DEMO-C", price: 24, date: "2026-11-20", change: 0, history: [22, 24, 23, 24, 24, 24])
        ]
        return QuoteEntry(date: .now, watchlist: .init(quotes: quotes, total: quotes.count, isSample: true))
    }

    func getSnapshot(in context: Context, completion: @escaping (QuoteEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : read())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<QuoteEntry>) -> Void) {
        completion(Timeline(entries: [read()], policy: .after(.now.addingTimeInterval(3600))))
    }

    private func read() -> QuoteEntry {
        guard let url = WidgetWatchlist.fileURL() else {
            return QuoteEntry(date: .now, watchlist: nil, sharedContainerAvailable: false)
        }
        let snapshot = (try? Data(contentsOf: url)).flatMap {
            try? JSONDecoder().decode(WidgetWatchlist.self, from: $0)
        }
        return QuoteEntry(date: .now, watchlist: snapshot)
    }
}

struct QuoteWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetWatchlist.kind, provider: QuoteProvider()) { entry in
            WatchlistWidgetView(entry: entry)
        }
        .configurationDisplayName("Ziidi Watchlist")
        .description("See dated quotes, session moves and price trends from your pinned instruments.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

private struct WatchlistWidgetView: View {
    let entry: QuoteEntry
    @Environment(\.widgetFamily) private var family

    private var limit: Int {
        switch family {
        case .systemSmall: 1
        case .systemMedium: 3
        default: 6
        }
    }

    var body: some View {
        let watchlist = entry.watchlist ?? WidgetWatchlist(quotes: [], total: 0, isSample: false)
        VStack(alignment: .leading, spacing: family == .systemLarge ? 7 : 5) {
            HStack(spacing: 4) {
                Label(watchlist.isSample ? "Sample watchlist" : "Watchlist", systemImage: "waveform.path")
                    .font(.caption.bold())
                    .foregroundStyle(.teal)
                    .widgetAccentable()
                Spacer(minLength: 2)
                if watchlist.total > limit {
                    Text("+\(watchlist.total - limit)")
                        .font(.caption2.monospacedDigit())
                        .foregroundStyle(.secondary)
                        .accessibilityLabel("\(watchlist.total - limit) more pinned instruments")
                }
            }
            if let first = watchlist.quotes.first, family == .systemSmall {
                Spacer(minLength: 0)
                Text(first.ticker).font(.headline)
                Text(first.priceLabel).font(.title3.weight(.semibold).monospacedDigit())
                    .lineLimit(1).minimumScaleFactor(0.65)
                TrendLine(values: first.history)
                    .stroke(changeColor(first.change), style: .init(lineWidth: 2, lineCap: .round, lineJoin: .round))
                    .frame(minHeight: 10, idealHeight: 18, maxHeight: 28)
                    .accessibilityHidden(true)
                HStack(spacing: 4) {
                    move(first)
                    Spacer(minLength: 1)
                    dateLabel(first, compact: true)
                }
            } else if !watchlist.quotes.isEmpty {
                if family == .systemLarge {
                    Text("Latest moves among pinned instruments").font(.caption2).foregroundStyle(.secondary)
                }
                ForEach(watchlist.quotes.prefix(limit)) { quote in
                    HStack(spacing: 7) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(quote.ticker).font(.caption.bold()).lineLimit(1)
                            dateLabel(quote, compact: family == .systemMedium)
                        }
                        Spacer(minLength: 1)
                        TrendLine(values: quote.history)
                            .stroke(changeColor(quote.change), style: .init(lineWidth: 1.6, lineCap: .round, lineJoin: .round))
                            .frame(width: family == .systemMedium ? 43 : 62, height: 17)
                            .accessibilityHidden(true)
                        Text(quote.priceLabel).font(.caption.monospacedDigit())
                            .lineLimit(1).minimumScaleFactor(0.68)
                        move(quote).frame(minWidth: 54, alignment: .trailing)
                    }
                    .accessibilityElement(children: .combine)
                    if family == .systemLarge && quote.id != watchlist.quotes.prefix(limit).last?.id { Divider() }
                }
                Spacer(minLength: 0)
            } else {
                Spacer(minLength: 0)
                Text(emptyMessage).font(.subheadline.weight(.medium))
                Spacer(minLength: 0)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .containerBackground(for: .widget) {
            LinearGradient(colors: [.teal.opacity(0.13), Color(uiColor: .systemBackground)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
        }
        .widgetURL(WidgetWatchlist.watchlistURL)
        .privacySensitive()
    }

    private var emptyMessage: String {
        if !entry.sharedContainerAvailable { return "This build can’t access the shared watchlist." }
        if entry.watchlist == nil || entry.watchlist?.sharingEnabled == false {
            return "Open Market → Watchlist to share your pinned stocks."
        }
        return "Pin stocks in Market to see their quotes here."
    }

    private func dateLabel(_ quote: WidgetWatchlist.Quote, compact: Bool) -> some View {
        Text(quote.date.map { compact ? String($0.suffix(5)) : $0 } ?? "Undated")
            .font(.caption2.monospacedDigit())
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .accessibilityLabel(quote.date.map { "Quote dated " + $0 } ?? "Quote date unavailable")
    }

    @ViewBuilder private func move(_ quote: WidgetWatchlist.Quote) -> some View {
        if let change = quote.change {
            Label(change.formatted(.percent.precision(.fractionLength(1))),
                  systemImage: change > 0 ? "arrow.up.right" : change < 0 ? "arrow.down.right" : "minus")
                .labelStyle(.titleAndIcon)
                .foregroundStyle(changeColor(change))
                .font(.caption2.weight(.semibold).monospacedDigit())
                .lineLimit(1).minimumScaleFactor(0.73)
                .accessibilityLabel("Session change " + change.formatted(.percent.precision(.fractionLength(1))))
        } else {
            Text("—").font(.caption2).foregroundStyle(.secondary)
                .accessibilityLabel("Session change unavailable")
        }
    }

    private func changeColor(_ change: Double?) -> Color {
        guard let change, change != 0 else { return .secondary }
        return change < 0 ? .orange : .teal
    }
}

private struct TrendLine: Shape {
    let values: [Double?]

    func path(in rect: CGRect) -> Path {
        let observed = values.compactMap { $0 }
        guard values.count > 1, let low = observed.min(), let high = observed.max() else { return Path() }
        var path = Path()
        var previous: CGPoint?
        for (index, value) in values.enumerated() {
            guard let value else { previous = nil; continue }
            let level = high == low ? 0.5 : (value - low) / (high - low)
            let point = CGPoint(x: rect.width * Double(index) / Double(values.count - 1),
                                y: 2 + (rect.height - 4) * (1 - level))
            if let previous {
                path.move(to: previous)
                path.addLine(to: point)
            }
            previous = point
        }
        return path
    }
}

struct BrokerOrderWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for:OrderActivity.self) { context in
            VStack(alignment:.leading) {
                Text("\(context.state.ticker) · \(context.state.status.capitalized)").font(.headline)
                Text("\(context.state.filled) of \(context.state.quantity) shares filled")
                Text("Reserved \((Double(context.state.reservedMinor)/100).formatted(.currency(code:"KES")))")
                Text("Broker report · \(context.state.updatedAt)").font(.caption)
            }.padding().privacySensitive()
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Text(context.state.ticker) }
                DynamicIslandExpandedRegion(.trailing) { Text(context.state.status.capitalized) }
                DynamicIslandExpandedRegion(.bottom) { Text("\(context.state.filled) filled · \(context.state.remaining) remaining") }
            } compactLeading: { Text(context.state.ticker) }
              compactTrailing: { Text("\(context.state.filled)/\(context.state.quantity)") }
              minimal: { Image(systemName:"list.bullet.rectangle") }
        }
    }
}

@main struct ZiidiWidgetBundle: WidgetBundle {
    var body: some Widget { QuoteWidget(); BrokerOrderWidget() }
}
