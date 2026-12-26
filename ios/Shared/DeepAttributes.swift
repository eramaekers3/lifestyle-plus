import ActivityKit
import Foundation

struct DeepAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// The task. Empty for a session with none.
        var task: String
        var start: Date
        var plannedMin: Int?
        /// The app's look when it was last updated.
        var theme: Theme?
        var planEnds: Date? { plannedMin.map { start.addingTimeInterval(Double($0) * 60) } }
    }
}
