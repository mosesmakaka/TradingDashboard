/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/LivingPortfolioCard.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import SwiftUI
import Charts

struct LivingPortfolioCard: View {
    let data: Dashboard

    @State private var timeframe: Timeframe = .m3
    @State private var selectedDate: Date?
    @Environment(\.privacyMode) private var privacyMode

    init(data: Dashboard) {
        self.data = data
    }

    enum Timeframe: CaseIterable, Identifiable {
        case m1, m3, m6, y1, all

        var id: Self { self }

        var title: String {
            switch self {
            case .m1: return "1M"
            case .m3: return "3M"
            case .m6: return "6M"
            case .y1: return "1Y"
            case .all: return "All"
            }
        }

        var calendarMonths: Int? {
            switch self {
            case .m1: return 1
            case .m3: return 3
            case .m6: return 6
            case .y1: return 12
            case .all: return nil
            }
        }
    }

    private struct ChartPoint: Identifiable {
        let id: String
        let date: Date
        let dateString: String
        let value: Double
    }

    private static let nairobiTimeZone = TimeZone(identifier: "Africa/Nairobi")!

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = nairobiTimeZone
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    private var allPoints: [ChartPoint] {
        data.daily.compactMap { point in
            guard let value = point.value,
                  let date = Self.dayFormatter.date(from: point.date) else { return nil }
            return ChartPoint(id: point.date, date: date, dateString: point.date, value: value)
        }
    }

    private var series: [ChartPoint] {
        guard let months = timeframe.calendarMonths, let latestDate = allPoints.last?.date else {
            return allPoints
        }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = Self.nairobiTimeZone
        guard let cutoff = calendar.date(byAdding: .month, value: -months, to: latestDate) else {
            return allPoints
        }
        return allPoints.filter { $0.date >= cutoff }
    }

    private var scrubbedPoint: ChartPoint? {
        guard let selectedDate else { return nil }
        return series.min(by: {
            abs($0.date.timeIntervalSince(selectedDate)) < abs($1.date.timeIntervalSince(selectedDate))
        })
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .center) {
                Text("Share holdings")
                    .font(.system(.title3, design: .serif, weight: .semibold))
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                if let active = scrubbedPoint {
                    Text(active.date, format: .dateTime.month(.abbreviated).day().year())
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                } else if let date = data.date {
                    Text(date)
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                }
            }

            VStack(alignment: .leading, spacing: 6) {
                let displayedValue = scrubbedPoint?.value ?? data.summary.holdings
                Text(kes(displayedValue))
                    .financialPrivacyMasked(true)
                    .monospacedDigit()
                    .font(.title2.weight(.semibold))
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
                    .contentTransition(.numericText())
                    .accessibilityLabel(scrubbedPoint == nil ? "Current holdings value" : "Holdings value on selected date")

                if scrubbedPoint == nil {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 14) {
                            if data.dayChange.count > 0 {
                                changeBadge(label: "Today", amount: data.dayChange.value, percentFraction: data.dayChange.pct / 100)
                            }
                            if data.summary.cost > 0 {
                                changeBadge(label: "Unrealized", amount: data.summary.pl, percentFraction: data.summary.plPct / 100)
                            }
                        }
                        VStack(alignment: .leading, spacing: 4) {
                            if data.dayChange.count > 0 {
                                changeBadge(label: "Today", amount: data.dayChange.value, percentFraction: data.dayChange.pct / 100)
                            }
                            if data.summary.cost > 0 {
                                changeBadge(label: "Unrealized", amount: data.summary.pl, percentFraction: data.summary.plPct / 100)
                            }
                        }
                    }
                } else {
                    Text("Market value on selected date")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            if series.isEmpty {
                Text("No saved valuation history in this calendar window.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, minHeight: 90, alignment: .center)
            } else {
                let minVal = series.map(\.value).min() ?? 0
                Chart {
                    ForEach(series) { point in
                        AreaMark(
                            x: .value("Date", point.date, unit: .day),
                            yStart: .value("Baseline", minVal),
                            yEnd: .value("Value", point.value)
                        )
                        .foregroundStyle(
                            LinearGradient(
                                colors: [ZiidiStyle.tint.opacity(0.24), ZiidiStyle.tint.opacity(0.01)],
                                startPoint: .top,
                                endPoint: .bottom
                            )
                        )

                        LineMark(
                            x: .value("Date", point.date, unit: .day),
                            y: .value("Value", point.value)
                        )
                        .foregroundStyle(ZiidiStyle.tint)
                        .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))

                        if series.count <= 8 {
                            PointMark(
                                x: .value("Date", point.date, unit: .day),
                                y: .value("Value", point.value)
                            )
                            .foregroundStyle(ZiidiStyle.tint)
                            .symbolSize(24)
                        }
                    }

                    if let active = scrubbedPoint {
                        RuleMark(x: .value("Selected", active.date, unit: .day))
                            .foregroundStyle(.secondary.opacity(0.5))
                            .lineStyle(StrokeStyle(lineWidth: 1, dash: [3, 3]))
                        PointMark(
                            x: .value("Date", active.date, unit: .day),
                            y: .value("Value", active.value)
                        )
                        .foregroundStyle(ZiidiStyle.tint)
                        .symbolSize(48)
                    }
                }
                .chartXAxis(.hidden)
                .chartYAxis(.hidden)
                .chartYScale(domain: .automatic(includesZero: false))
                .chartXSelection(value: $selectedDate)
                .frame(height: 120)
                .opacity(privacyMode ? 0.15 : 1)
                .accessibilityLabel("Portfolio share value history")
            }

            Picker("Timeframe", selection: $timeframe) {
                ForEach(Timeframe.allCases) { tf in
                    Text(tf.title).tag(tf)
                }
            }
            .pickerStyle(.segmented)
        }
        .padding(18)
        .ziidiSurface(radius: 22)
    }

    private func changeBadge(label: String, amount: Double, percentFraction: Double) -> some View {
        let color: Color = amount > 0 ? ZiidiStyle.tint : amount < 0 ? ZiidiStyle.loss : .secondary
        return HStack(spacing: 4) {
            Text(label)
                .foregroundStyle(.secondary)
            Image(systemName: amount > 0 ? "arrow.up.right" : amount < 0 ? "arrow.down.right" : "minus")
                .foregroundStyle(color)
            Text(signedKes(amount) + " (" + signedPercent(percentFraction) + ")")
                .financialPrivacyMasked(true)
                .foregroundStyle(color)
        }
        .monospacedDigit()
        .font(.caption.weight(.semibold))
        .lineLimit(1)
        .minimumScaleFactor(0.75)
    }
}
