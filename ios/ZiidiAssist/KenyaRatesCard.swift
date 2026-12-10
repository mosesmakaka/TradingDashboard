/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : ios/ZiidiAssist/KenyaRatesCard.swift
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import Charts
import SwiftUI

struct KenyaRatesCard: View {
    struct Indicators: Decodable {
        struct Point: Decodable, Identifiable {
            let date: String
            let value: Double
            var id: String { date }
        }
        struct Reading: Decodable, Identifiable {
            let id, label, unit, date: String
            let value: Double
            let priorDate: String?
            let change: Double?
            let retained: Bool?
            let history: [Point]?
        }
        let source, status: String
        let url: URL
        let readings: [Reading]
    }

    let indicators: Indicators
    @State private var selectedID: String?
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Label("Shilling & rates", systemImage: "banknote")
                .font(.title3.weight(.semibold))
            if let reading = indicators.readings.first(where: { $0.id == selectedID }) ?? indicators.readings.first {
                readingGrid(reading.id)
                detail(reading)
            } else {
                Text("Waiting for dated observations from the central bank.")
                    .font(.subheadline).foregroundStyle(.secondary)
            }
            if indicators.url.scheme == "https", indicators.url.host() == "www.centralbank.go.ke" {
                Link(destination: indicators.url) { Label(indicators.source, systemImage: "arrow.up.right.square") }
                    .font(.footnote)
            }
        }
        .padding(.vertical, 6)
    }

    private func readingGrid(_ selected: String) -> some View {
        let columns = Array(repeating: GridItem(.flexible(), alignment: .leading), count: typeSize.isAccessibilitySize ? 1 : 2)
        return LazyVGrid(columns: columns, alignment: .leading, spacing: 8) {
            ForEach(indicators.readings) { item in tile(item, selected: selected) }
        }
    }

    private func tile(_ item: Indicators.Reading, selected: String) -> some View {
        let amount = item.value.formatted(.number.precision(.fractionLength(0...4))) + (item.unit == "percent" ? "%" : " KES")
        return Button {
            selectedID = item.id
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text(item.label).font(.caption.weight(.semibold))
                Text(amount)
                    .font(.headline.monospacedDigit())
            }
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .padding(.horizontal, 10)
            .background((item.id == selected ? ZiidiStyle.tint : Color.secondary).opacity(0.09), in: .rect(cornerRadius: 9))
            .overlay {
                if item.id == selected { RoundedRectangle(cornerRadius: 9).strokeBorder(ZiidiStyle.tint, lineWidth: 1.5) }
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.label + ", " + item.value.formatted() + " " + item.unit + ", " + item.date)
        .accessibilityAddTraits(item.id == selected ? .isSelected : [])
    }

    private func detail(_ reading: Indicators.Reading) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(reading.unit == "percent" ? reading.label : reading.unit)
                .font(.subheadline.weight(.semibold))
            if let points = reading.history, points.count > 1 {
                let dates = points.map(\.date)
                Chart(points) { point in
                    PointMark(x: .value("Source period", point.date), y: .value(reading.unit, point.value))
                        .foregroundStyle(ZiidiStyle.tint)
                        .accessibilityLabel(point.date)
                        .accessibilityValue(point.value.formatted() + " " + reading.unit)
                }
                .chartXScale(domain: dates)
                .chartXAxis { AxisMarks(values: [dates[0], dates[dates.count - 1]]) }
                .chartYScale(domain: .automatic(includesZero: false))
                .frame(height: 86)
            }
            if let change = reading.change, let prior = reading.priorDate {
                Text(change.formatted(.number.sign(strategy: .always()).precision(.fractionLength(0...3)))
                     + (reading.unit == "percent" ? " bp" : " KES") + " since " + prior)
                    .font(.subheadline.monospacedDigit())
            }
            Text((reading.retained == true || indicators.status == "retained" ? "Last saved · " : "Source period · ") + reading.date)
                .font(.caption).foregroundStyle(.secondary)
        }
    }
}
