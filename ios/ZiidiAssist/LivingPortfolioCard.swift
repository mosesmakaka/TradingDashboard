import SwiftUI
import Charts

public struct LivingPortfolioCard: View {
    public init(data: Dashboard) {
        self.data = data
    }

    let data: Dashboard
    @State private var timeframe: Timeframe = .m3
    @State private var selected: Dashboard.Point?
    @State private var selectedDate: String?
    @Environment(\.privacyMode) private var privacyMode

    public enum Timeframe: CaseIterable, Identifiable {
        case m1, m3, m6, y1, all

        public var id: Self { self }

        public var title: String {
            switch self {
                case .m1: return "1M"
                case .m3: return "3M"
                case .m6: return "6M"
                case .y1: return "1Y"
                case .all: return "All"
            }
        }

        public var window: Int? {
            switch self {
                case .m1: return 22
                case .m3: return 66
                case .m6: return 132
                case .y1: return 264
                case .all: return nil
            }
        }
    }

    var base: [Dashboard.Point] { data.daily.filter { $0.value != nil } }
    var series: [Dashboard.Point] {
        if let window = timeframe.window {
            return Array(base.suffix(window))
        }
        return base
    }

    var latest: Dashboard.Point? {
        series.last(where: { $0.value != nil })
    }

    var previous: Dashboard.Point? {
        guard series.count > 1 else { return nil }
        return series.dropLast().last(where: { $0.value != nil })
    }

    var change: Double? {
        if let latestVal = latest?.value, let prevVal = previous?.value {
            return latestVal - prevVal
        }
        return nil
    }

    public var body: some View {
        VStack(spacing: 14) {
            // Header
            HStack {
                Text("Portfolio")
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                Picker("", selection: $timeframe) {
                    ForEach(Timeframe.allCases) { tf in
                        Text(tf.title).tag(tf)
                    }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .frame(width: 160)
            }

            // Value area
            VStack(spacing: 2) {
                if let latestValue = latest?.value {
                    Text(kes(latestValue))
                        .financialPrivacyMasked(true)
                        .monospacedDigit()
                        .font(.title2.weight(.semibold))
                        .minimumScaleFactor(0.5)
                        .lineLimit(1)
                        .contentTransition(.numericText())
                        .accessibilityLabel(Text("Current portfolio value"))
                } else {
                    Text(kes(0))
                        .financialPrivacyMasked(true)
                        .monospacedDigit()
                        .font(.title2.weight(.semibold))
                        .minimumScaleFactor(0.5)
                        .lineLimit(1)
                        .contentTransition(.numericText())
                }

                // Change label
                Group {
                    if let change = change {
                        HStack(spacing: 4) {
                            if change > 0 {
                                Image(systemName: "arrow.up")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.green)
                                Text("+KSh \(Int(change))")
                            } else if change < 0 {
                                Image(systemName: "arrow.down")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.red)
                                Text("−KSh \(Int(-change))")
                            } else {
                                Image(systemName: "minus")
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.secondary)
                                Text("KSh 0")
                            }
                        }
                        .financialPrivacyMasked(true)
                        .monospacedDigit()
                        .font(.caption)
                        .minimumScaleFactor(0.5)
                        .lineLimit(1)
                        .accessibilityLabel(Text("Change in portfolio value"))
                    }
                }
            }

            // Chart
            Chart {
                ForEach(series) { point in
                    if let val = point.value {
                        PointMark(
                            x: .value("Date", point.date, unit: .day),
                            y: .value("Value", val)
                        )
                    }
                }
            }
            .chartXAxis(.hidden)
            .chartYAxis(.hidden)
            .chartXSelection(value: Binding(
                get: { selectedDate },
                set: { newValue in
                    selectedDate = newValue
                    if let newValue = newValue {
                        selected = series.first(where: { $0.date.formatted(date: .numeric, time: .omitted) == newValue })
                    } else {
                        selected = nil
                    }
                }
            ))
            .frame(height: 120)
            .accessibilityLabel("Portfolio value")

            if let selected = selected,
               let val = selected.value {
                VStack(spacing: 1) {
                    Text(selected.date.formatted(date: .abbreviated, time: .omitted))
                    Text(kes(val))
                }
                .financialPrivacyMasked(true)
                .font(.caption2.monospacedDigit())
                .foregroundStyle(.secondary)
                .accessibilityElement(children: .combine)
            }
        }
        .padding(16)
        .background(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(
                    LinearGradient(
                        colors: [Color.teal.opacity(0.15), Color.teal.opacity(0.05)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.13), lineWidth: 1)
                )
        )
    }
}
