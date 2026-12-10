/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/ResearchLibraryGrid.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI

/// Two-column Research Lab library. Status is always text + symbol, never colour alone.
struct ResearchLibraryGrid<ResearchLabDestination: View>: View {
    let tools: [ResearchTool]
    @ViewBuilder var researchLabDestination: () -> ResearchLabDestination

    private let columns = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

    var body: some View {
        LazyVGrid(columns: columns, spacing: 12) {
            ForEach(tools) { tool in
                if tool.id == "research-lab" {
                    NavigationLink { researchLabDestination() } label: { card(tool) }
                        .buttonStyle(.plain)
                } else {
                    // Shell navigation metadata is rendered without inventing an Alpha route.
                    card(tool)
                }
            }
        }.padding(.horizontal, 16)
    }

    private func card(_ tool: ResearchTool) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                Image(systemName: tool.icon).imageScale(.large).accessibilityHidden(true)
                Spacer(minLength: 4)
                Image(systemName: statusSymbol(tool.status)).accessibilityHidden(true)
            }
            Text(tool.title).font(.headline).fixedSize(horizontal: false, vertical: true)
            Text(tool.subtitle).font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            Text(tool.status).font(.caption.weight(.semibold)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }.padding(14).frame(maxWidth: .infinity, minHeight: 165, alignment: .topLeading).background(ZiidiStyle.paper).clipShape(RoundedRectangle(cornerRadius: 16)).overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(ZiidiStyle.tint.opacity(0.18))).accessibilityElement(children: .combine).accessibilityLabel("\(tool.title). \(tool.subtitle). \(tool.status)").accessibilityHint(tool.id == "research-lab" ? "Opens existing Research Lab" : "Read-only research tool")
    }

    private func statusSymbol(_ status: String) -> String { let value = status.lowercased(); if value.contains("available") { return "checkmark.circle" }; if value.contains("source-dependent") || value.contains("source dependent") { return "info.circle" }; return "doc" }
}
