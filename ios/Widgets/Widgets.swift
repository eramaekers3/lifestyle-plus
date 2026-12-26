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
            let theme = context.state.theme ?? Theme.saved
            DeepCard(state: context.state)
                .padding(16)
                .themed(theme, .deep)
                .liveBackground(theme, .deep)
        } dynamicIsland: { context in
            let theme = context.state.theme ?? Theme.saved
            let paint = Paint(theme, dark: true, deep: true)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { DeepCard(state: context.state, island: true).padding(.horizontal, 6).themed(theme, .deep) }
            } compactLeading: {
                Image(systemName: "moon.fill").foregroundStyle(paint.tint)
            } compactTrailing: {
                DeepClock(start: context.state.start).font(paint.clock(15)).minimumScaleFactor(0.7).frame(maxWidth: 58)
            } minimal: {
                Image(systemName: "moon.fill").foregroundStyle(paint.tint)
            }
            .keylineTint(paint.tint)
        }
    }
}
