import ActivityKit
import SwiftUI
import WidgetKit

struct TimerWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TimerAttributes.self) { context in
            HStack(spacing: 14) {
                Image(systemName: context.attributes.symbol)
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(Look.tint)
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.state.title).font(.headline).lineLimit(1)
                    if !context.state.detail.isEmpty {
                        Text(context.state.detail).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                Spacer(minLength: 8)
                Clock(state: context.state, over: context.isStale)
                    .font(.system(size: 34, weight: .semibold, design: .rounded))
                    .frame(maxWidth: 130, alignment: .trailing)
            }
            .padding(16)
            .foregroundStyle(.white)
            .activityBackgroundTint(Look.background)
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: context.attributes.symbol).font(.title2).foregroundStyle(Look.tint).padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Clock(state: context.state, over: context.isStale)
                        .font(.system(.title, design: .rounded).weight(.semibold))
                        .frame(maxWidth: 120, alignment: .trailing)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 2) {
                        Text(context.state.title).font(.headline).lineLimit(1)
                        if !context.state.detail.isEmpty {
                            Text(context.state.detail).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: context.attributes.symbol).foregroundStyle(Look.tint)
            } compactTrailing: {
                Clock(state: context.state, over: context.isStale).frame(maxWidth: 52)
            } minimal: {
                Image(systemName: context.attributes.symbol).foregroundStyle(Look.tint)
            }
        }
    }
}

private struct Clock: View {
    let state: TimerAttributes.ContentState
    let over: Bool
    var body: some View {
        Group {
            if let end = state.end {
                if over || end <= state.start { Text("Done") } else { Text(timerInterval: state.start...end, countsDown: true) }
            } else {
                Text(timerInterval: state.start...state.start.addingTimeInterval(12 * 3600), countsDown: false)
            }
        }
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
    }
}
