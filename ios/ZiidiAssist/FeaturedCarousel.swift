/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/FeaturedCarousel.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

/// Horizontal rich research cards. No pulsing, urgency, trading, or invented evidence.
struct FeaturedCarousel: View {
    let cards: [FeaturedCard]
    var onOpen: ((FeaturedCard) -> Void)? = nil
    @Environment(\.privacyMode) private var privacyMode

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: 12) {
                ForEach(cards) { card in
                    Button { onOpen?(card) } label: {
                        VStack(alignment: .leading, spacing: 9) {
                            HStack(alignment: .firstTextBaseline) {
                                Image(systemName: kindSymbol(card.kind)).accessibilityHidden(true)
                                Text(kindTitle(card.kind)).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                                Spacer(minLength: 4)
                                Text(statusText(card.freshness)).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                            }
                            Text(card.title).font(.headline).fixedSize(horizontal: false, vertical: true)
                            if !card.subtitle.isEmpty { Text(card.subtitle).font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true).financialPrivacyMasked() }
                            Spacer(minLength: 0)
                            HStack(alignment: .lastTextBaseline) {
                                VStack(alignment: .leading, spacing: 3) {
                                    if let date = card.date { Text(date).font(.caption.monospacedDigit()).foregroundStyle(.secondary) }
                                    Text(card.sourceLabel).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer(minLength: 4)
                                Image(systemName: "chevron.right").accessibilityHidden(true)
                            }
                        }.padding(14).frame(width: 285, alignment: .leading).frame(minHeight: 158, alignment: .topLeading).background(ZiidiStyle.paper).clipShape(RoundedRectangle(cornerRadius: 16)).overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(ZiidiStyle.tint.opacity(0.18)))
                    }.buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityLabel(accessibilityText(card)).accessibilityHint("Opens dated research evidence")
                }
            }.padding(.horizontal, 16).padding(.vertical, 4)
        }.scrollIndicators(.hidden)
    }

    private func accessibilityText(_ card: FeaturedCard) -> String {
        var parts = [card.title, kindTitle(card.kind), statusText(card.freshness), card.date.map { "Date \($0)" }, "Source \(card.sourceLabel)"].compactMap { $0 }
        if !privacyMode && !card.subtitle.isEmpty { parts.append(card.subtitle) }
        return parts.joined(separator: ". ")
    }
    private func kindTitle(_ kind: String) -> String { kind.replacingOccurrences(of: "_", with: " ").capitalized }
    private func kindSymbol(_ kind: String) -> String { switch kind { case "issuer_result": "doc.text.magnifyingglass"; case "macro_context": "globe"; case "dividend_notice": "calendar"; case "research_tool": "wrench.and.screwdriver"; default: "doc" } }
}
