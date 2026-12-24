import ActivityKit
import Foundation

struct TimerAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var title: String
        var detail: String
        var start: Date
        /// Counts down to this when set; counts up from `start` when not.
        var end: Date?
    }
    var kind: String
    var symbol: String
}
