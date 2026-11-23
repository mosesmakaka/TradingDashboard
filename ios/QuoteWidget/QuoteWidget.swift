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

@main struct QuoteWidget: Widget {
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
