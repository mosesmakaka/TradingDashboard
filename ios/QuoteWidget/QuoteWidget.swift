/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/QuoteWidget/QuoteWidget.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import ActivityKit
import SwiftUI
import WidgetKit

private struct QuoteEntry: TimelineEntry {
    let date: Date
    var ticker: String?
    var quote: String?
    var asOf: String?
}

private struct QuoteProvider: TimelineProvider {
    func placeholder(in context: Context) -> QuoteEntry {
        QuoteEntry(date:.now,ticker:"DEMO",quote:"KSh 42.00",asOf:"Sample quote")
    }
    func getSnapshot(in context: Context, completion: @escaping (QuoteEntry)->Void) {
        completion(context.isPreview ? placeholder(in:context) : read())
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<QuoteEntry>)->Void) {
        completion(Timeline(entries:[read()],policy:.never))
    }
    private func read() -> QuoteEntry {
        guard let folder=FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:"group.com.ziidiassist.portfolio"),
              let bytes=try? Data(contentsOf:folder.appendingPathComponent("widget-quote.json")),
              let quote=try? JSONDecoder().decode([String:String].self,from:bytes) else { return QuoteEntry(date:.now) }
        return QuoteEntry(date:.now,ticker:quote["ticker"],quote:quote["quote"],asOf:quote["date"])
    }
}

struct QuoteWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind:"ZiidiQuote",provider:QuoteProvider()) { entry in
            VStack(alignment:.leading,spacing:6) {
                Label("Ziidi Assist",systemImage:"chart.xyaxis.line").font(.caption.bold()).foregroundStyle(.teal)
                if let ticker=entry.ticker {
                    Text(ticker).font(.title2.bold())
                    Text(entry.quote ?? "Unavailable").monospacedDigit()
                    Text(entry.asOf ?? "Date unavailable").font(.caption2)
                } else { Text("Choose a quote in Market").font(.headline) }
            }.containerBackground(.background,for:.widget)
        }.configurationDisplayName("Market quote").description("A dated quote you selected in Ziidi Assist.").supportedFamilies([.systemSmall])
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
