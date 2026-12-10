/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/ZiidiAssistApp.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Charts
import SwiftUI

@main
struct ZiidiAssistApp: App {
    @UIApplicationDelegateAdaptor(MonitorDelegate.self) private var pushDelegate
    var body: some Scene {
        WindowGroup { DashboardHome() }
    }
}

private enum ReplayMode { case latest, replay, compare }

struct PortfolioReplay: View {
    private let sessions = Session.example
    @State private var start = 0
    @State private var end = Session.example.count - 1
    @State private var mode = ReplayMode.latest
    @State private var detail: Contribution?
    @Namespace private var glass
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    @Environment(\.accessibilityReduceTransparency) private var reducedTransparency

    private var first: Session { sessions[mode == .compare ? start : max(0, end - 1)] }
    private var last: Session { sessions[end] }
    private var moves: [Contribution] { Contribution.example(from: first, to: last) }
    private func money(_ value: Int) -> String { "KSh " + value.formatted() }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Text("Sample portfolio · November 2026").font(.subheadline).foregroundStyle(.secondary)
                    Text(money(last.total)).font(.system(.largeTitle, design: .rounded).bold()).monospacedDigit()
                    Text("Account value at \(last.dateLabel)").font(.subheadline)
                    Chart {
                        if mode == .compare {
                            RectangleMark(xStart: .value("Start", first.day), xEnd: .value("End", last.day),
                                          yStart: .value("Lower", 98000), yEnd: .value("Upper", 115000))
                                .foregroundStyle(.teal.opacity(0.09))
                        }
                        ForEach(sessions) { session in
                            LineMark(x: .value("November", session.day), y: .value("KSh", session.total))
                                .foregroundStyle(.teal)
                            PointMark(x: .value("November", session.day), y: .value("KSh", session.total))
                                .foregroundStyle(.teal)
                        }
                        RuleMark(x: .value("Selected", last.day)).foregroundStyle(.secondary).lineStyle(.init(dash: [3, 3]))
                    }
                    .chartYScale(domain: 98000...115000)
                    .chartXAxis { AxisMarks(values: sessions.map(\.day)) }
                    .frame(height: 160)
                    controls
                    Divider()
                    Text("Explain the move").font(.title2.bold())
                    Text("\(first.dateLabel) – \(last.dateLabel)   ·   \(money(last.total - first.total)) change")
                    Chart(moves) { item in
                        BarMark(xStart: .value("From", item.start), xEnd: .value("To", item.end), y: .value("Source", item.name))
                            .foregroundStyle(item.change < 0 ? Color.orange : Color.teal)
                    }
                    .chartXScale(domain: 98000...115000)
                    .frame(height: 112)
                    ForEach(moves) { item in
                        Button { detail = item } label: {
                            HStack { Text(item.name); Spacer(); Text(money(item.change)).monospacedDigit(); Image(systemName: "chevron.right").font(.caption) }
                                .frame(minHeight: 44).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                    Divider()
                    Text("Quote coverage").font(.title2.bold())
                    Grid(horizontalSpacing: 8, verticalSpacing: 8) {
                        GridRow {
                            Text("Nov")
                            ForEach(sessions) { session in Text(String(session.day)) }
                        }
                        ForEach(["A", "B"], id: \.self) { ticker in
                            GridRow {
                                Text("Holding " + ticker)
                                ForEach(sessions) { session in
                                    let observed = ticker == "A" || session.priceBDay == session.day
                                    Image(systemName: observed ? "circle.fill" : "circle")
                                        .foregroundStyle(session.id == last.id ? Color.primary : Color.secondary)
                                        .accessibilityLabel("\(session.dateLabel), \(observed ? "observed" : "carried forward")")
                                }
                            }
                        }
                    }.font(.footnote)
                    Text("● Observed   ○ Carried forward").font(.caption)
                    Text("Holding A · observed \(last.dateLabel)")
                    Text(last.priceBDay == last.day ? "Holding B · observed \(last.dateLabel)" : "Holding B · carried forward from \(last.priceBDay) Nov")
                }
                .padding()
                .background(alignment: .top) {
                    LinearGradient(colors: [.teal.opacity(0.16), .clear], startPoint: .topLeading, endPoint: .bottomTrailing)
                        .frame(height: 320)
                }
            }
            .navigationTitle("Portfolio")
            .sheet(item: $detail) { item in
                VStack(alignment: .leading, spacing: 16) {
                    Text(item.name).font(.title.bold())
                    Text(money(item.change)).font(.title2.monospacedDigit())
                    Text(item.detail)
                    Button("Done") { detail = nil }
                }.padding().presentationDetents([.medium])
            }
        }
    }

    private var controls: some View {
        GlassEffectContainer {
            VStack(alignment: .leading, spacing: 12) {
                if mode == .latest {
                    Button("Latest session · Replay", systemImage: "clock.arrow.circlepath") { setMode(.replay) }
                        .buttonStyle(.glass).glassEffectID("replay", in: glass)
                } else {
                    VStack(alignment: .leading) {
                        if mode == .compare { selector("Start", index: $start, range: 0...(end - 1)) }
                        selector(mode == .compare ? "End" : "Session", index: $end,
                                 range: (mode == .compare ? start + 1 : 0)...(sessions.count - 1))
                        HStack {
                            if mode == .replay { Button("Compare dates") { setMode(.compare) } }
                            Spacer()
                            Button("Latest session") { setMode(.latest) }
                        }.frame(minHeight: 44)
                    }.padding()
                    .background(reducedTransparency ? Color(uiColor: .secondarySystemBackground) : .clear, in: RoundedRectangle(cornerRadius: 22))
                    .glassEffect(.regular, in: .rect(cornerRadius: 22))
                    .glassEffectID("replay", in: glass)
                }
            }
        }
    }

    private func selector(_ label: String, index: Binding<Int>, range: ClosedRange<Int>) -> some View {
        VStack(alignment: .leading) {
            Text("\(label) · \(sessions[index.wrappedValue].dateLabel)").monospacedDigit()
            if range.lowerBound < range.upperBound {
                Slider(value: Binding(get: { Double(index.wrappedValue) }, set: { index.wrappedValue = Int($0.rounded()) }),
                       in: Double(range.lowerBound)...Double(range.upperBound), step: 1)
                    .accessibilityLabel(label).accessibilityValue(sessions[index.wrappedValue].dateLabel)
                    .sensoryFeedback(.selection, trigger: index.wrappedValue)
            }
        }
    }

    private func setMode(_ newMode: ReplayMode) {
        withAnimation(reducedMotion ? nil : .smooth) {
            if newMode == .compare {
                end = max(1, end)
                start = min(start, end - 1)
            } else if newMode == .latest {
                end = sessions.count - 1
            }
            mode = newMode
        }
    }
}
