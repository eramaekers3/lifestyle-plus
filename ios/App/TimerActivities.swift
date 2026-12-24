import ActivityKit
import Foundation

/// Timers on the Lock Screen and in the Dynamic Island. The page says what's running; one per kind.
enum TimerActivities {
    @MainActor static func install(on web: Web) {
        web.on("timer.set") { args in
            guard let kind = args["kind"] as? String, let started = args["startedAt"] as? Double else { return nil }
            let end = (args["endsAt"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }
            let state = TimerAttributes.ContentState(
                title: args["title"] as? String ?? "",
                detail: args["detail"] as? String ?? "",
                start: Date(timeIntervalSince1970: started / 1000),
                end: end
            )
            let content = ActivityContent(state: state, staleDate: end)
            if let running = Activity<TimerAttributes>.activities.first(where: { $0.attributes.kind == kind && $0.activityState != .ended && $0.activityState != .dismissed }) {
                await running.update(content)
            } else if ActivityAuthorizationInfo().areActivitiesEnabled {
                _ = try Activity.request(attributes: TimerAttributes(kind: kind, symbol: args["symbol"] as? String ?? "timer"), content: content)
            }
            return nil
        }
        web.on("timer.end") { args in
            for a in Activity<TimerAttributes>.activities where a.attributes.kind == args["kind"] as? String {
                await a.end(nil, dismissalPolicy: .immediate)
            }
            return nil
        }
    }
}
