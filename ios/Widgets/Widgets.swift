import ActivityKit
import SwiftUI
import WidgetKit

@main
struct Widgets: WidgetBundle {
    var body: some Widget {
        TodayWidget()
        StackWidget()
        DeepWidget()
    }
}

struct DeepWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DeepAttributes.self) { context in
            DeepCard(state: context.state)
                .padding(16)
                .foregroundStyle(.white)
                .activityBackgroundTint(Look.background)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { DeepCard(state: context.state, island: true).padding(.horizontal, 6) }
            } compactLeading: {
                Image(systemName: "moon.fill").foregroundStyle(Look.tint)
            } compactTrailing: {
                DeepClock(start: context.state.start).frame(maxWidth: 56)
            } minimal: {
                Image(systemName: "moon.fill").foregroundStyle(Look.tint)
            }
        }
    }
}
