import ActivityKit

struct OrderActivity: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        let id, ticker, side, status, updatedAt: String
        let quantity, filled, remaining, reservedMinor, averagePriceMinor, feesMinor: Int
        var finished: Bool { ["filled","cancelled","expired","rejected"].contains(status) }
    }
    let orderID: String
}
