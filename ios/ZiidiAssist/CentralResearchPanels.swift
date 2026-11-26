import SwiftUI

struct InlineMarketResearch: View {
    var ticker: String? = nil
    var preferred: Set<String> = []
    var revision = 0
    @AppStorage(WidgetWatchlist.watchlistKey) private var savedPins = Data()
    @ObservedObject private var intelligence = IssuerIntelligence.shared
    @State private var following = false
    @State private var response: CentralIntelligenceAPI.Feed?
    @State private var responseKey: String?
    @State private var unavailable = false
    @State private var showingAll = false

    private var pins: [String] {
        let saved = (try? JSONDecoder().decode(Set<String>.self, from: savedPins)) ?? []
        let available = Set(intelligence.edition?.logoDirectory?.logos.map(\.ticker) ?? [])
        return Array(Set(saved.map(CentralIntelligenceAPI.canonicalTicker))
            .intersection(available).sorted().prefix(20))
    }

    private var scope: [String] {
        if let ticker { return [CentralIntelligenceAPI.canonicalTicker(ticker)] }
        return following ? pins : []
    }

    private var key: String { (ticker == nil ? "market" : "company") + "|" + scope.joined(separator: ",") }

    private var cards: [CentralIntelligenceAPI.Feed.Card] {
        guard responseKey == key, let response else { return [] }
        guard ticker == nil, !following, !preferred.isEmpty else { return response.cards }
        let symbols = Set(preferred.map(CentralIntelligenceAPI.canonicalTicker))
        return response.cards.filter { $0.ticker.map(symbols.contains) ?? false }
            + response.cards.filter { !($0.ticker.map(symbols.contains) ?? false) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(ticker == nil ? "What to watch" : "Company developments")
                .font(AtlasDesign.heading).accessibilityAddTraits(.isHeader)
            if ticker == nil, !pins.isEmpty {
                Toggle("Watchlist only", isOn: $following).font(.subheadline)
            }
            if unavailable {
                Text(responseKey == key ? "Couldn’t refresh. Showing the previous update." : "Research is temporarily unavailable.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            if responseKey == key, let response {
                Text("Checked " + response.asOf.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption).foregroundStyle(.secondary)
                if cards.isEmpty {
                    Text("No sourced developments for this selection.").font(.subheadline).foregroundStyle(.secondary)
                }
                ForEach(cards.prefix(showingAll ? 12 : 4)) { card in
                    story(card)
                }
                if cards.count > 4 {
                    Button(showingAll ? "Show fewer updates" : "Show all updates") { showingAll.toggle() }
                }
            } else if !unavailable {
                ProgressView("Checking market research")
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).ziidiSurface(radius: 20)
        .task(id: "\(revision)|\(key)") { await load() }
    }

    private func story(_ card: CentralIntelligenceAPI.Feed.Card) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            if let image = card.imageURL, image.scheme == "https" {
                AsyncImage(url: image) { phase in
                    if let artwork = phase.image {
                        artwork.resizable().scaledToFill()
                            .frame(maxWidth: .infinity).frame(height: 112)
                            .clipped().clipShape(.rect(cornerRadius: 12))
                            .accessibilityHidden(true)
                    }
                }
            }
            HStack(alignment: .top, spacing: 8) {
                if let logo = card.logoURL, logo.scheme == "https", logo.host == CentralIntelligenceAPI.origin.host {
                    AsyncImage(url: logo) { phase in
                        if let mark = phase.image {
                            mark.resizable().scaledToFit().frame(width: 24, height: 24).accessibilityHidden(true)
                        }
                    }
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text([card.ticker, card.kind.capitalized].compactMap { $0 }.joined(separator: " · "))
                        .font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    if card.url.scheme == "https" {
                        Link(card.title, destination: card.url).font(.subheadline.weight(.semibold))
                    }
                }
            }
            if let detail = card.detail { Text(detail).font(.footnote) }
            let date = card.date.map { $0.formatted(date: .abbreviated, time: .omitted) }
            Text([card.source, date.map { card.dateBasis.capitalized + " " + $0 },
                  card.sourceStatus == "indexed" ? nil : "Source " + card.sourceStatus]
                .compactMap { $0 }.joined(separator: " · "))
                .font(.caption).foregroundStyle(.secondary)
            if let video = card.videoURL, video.scheme == "https" {
                Link(destination: video) { Label("Watch source video", systemImage: "play.circle") }.font(.footnote)
            }
            if let scenario = card.scenario {
                DisclosureGroup("What would change the outlook") {
                    Text("Supports · " + scenario.supporting).font(.footnote)
                    Text("Weakens · " + scenario.weakening).font(.footnote)
                }
            }
        }
        .padding(.vertical, 5)
    }

    private func load() async {
        unavailable = false
        let requestedKey = key
        let symbols = scope
        if following && ticker == nil && symbols.isEmpty {
            following = false
            return
        }
        let intent = ticker != nil ? "company" : following ? "following" : "market"
        var query = [URLQueryItem(name: "intent", value: intent)]
        if !symbols.isEmpty { query.append(.init(name: "tickers", value: symbols.joined(separator: ","))) }
        do {
            let feed = try await CentralIntelligenceAPI.fetch(CentralIntelligenceAPI.Feed.self, "v1/feed", query: query)
            guard feed.version == 1 else { throw CentralIntelligenceAPI.Failure.unavailable }
            if !Task.isCancelled { response = feed; responseKey = requestedKey }
        } catch {
            if !Task.isCancelled { unavailable = true }
        }
    }
}
