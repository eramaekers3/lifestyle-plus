import ActivityKit
import Foundation

/// Puts the deep work session on the Lock Screen. The page says when it starts, changes and ends.
enum DeepActivity {
    @MainActor static func restyle(_ theme: Theme) async {
        for a in Activity<DeepAttributes>.activities {
            var state = a.content.state
            state.theme = theme
            await a.update(ActivityContent(state: state, staleDate: nil))
        }
    }
    @MainActor static func install(on web: Web) {
        web.on("deep.set") { args in
            guard let started = args["startedAt"] as? Double else { return nil }
            let planned = args["plannedMin"] as? Int
            let state = DeepAttributes.ContentState(task: args["task"] as? String ?? "", start: Date(timeIntervalSince1970: started / 1000), plannedMin: planned.flatMap { $0 > 0 ? $0 : nil }, theme: ThemeBridge.now)
            let content = ActivityContent(state: state, staleDate: nil)
            if let running = Activity<DeepAttributes>.activities.first(where: { $0.activityState == .active || $0.activityState == .stale }) {
                await running.update(content)
            } else if ActivityAuthorizationInfo().areActivitiesEnabled {
                _ = try Activity.request(attributes: DeepAttributes(), content: content)
            }
            return nil
        }
        web.on("deep.end") { _ in
            for a in Activity<DeepAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
            return nil
        }
    }
}
