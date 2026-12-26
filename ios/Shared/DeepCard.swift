import SwiftUI

enum Look {
    static let tint = Color(red: 0.6, green: 0.63, blue: 1)
    static let onTint = Color(red: 0.08, green: 0.08, blue: 0.1)
    static let background = Color(red: 0.149, green: 0.149, blue: 0.141)
}

/// A deep work session, on the Lock Screen and with the Dynamic Island held open.
struct DeepCard: View {
    let state: DeepAttributes.ContentState
    /// In the Island the task comes first.
    var island = false

    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 13) {
                Image(systemName: "moon.fill").font(.title2).foregroundStyle(Look.tint)
                VStack(alignment: .leading, spacing: 1) {
                    Text(island && !state.task.isEmpty ? state.task : "Deep work").font(.headline).lineLimit(1).minimumScaleFactor(0.75)
                    if !state.task.isEmpty { Text(island ? "Deep work" : state.task).font(.subheadline).foregroundStyle(.secondary).lineLimit(1) }
                }
                Spacer(minLength: 6)
                DeepClock(start: state.start).font(.system(size: 34, weight: .bold, design: .rounded)).minimumScaleFactor(0.6).frame(maxWidth: 122, alignment: .trailing)
            }
            if let ends = state.planEnds, let min = state.plannedMin {
                // Fills by itself, with the app closed.
                ProgressView(timerInterval: state.start...ends, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() }).tint(Look.tint)
                HStack {
                    Text("\(min) min planned")
                    Spacer()
                    Text("until \(Text(ends, style: .time))").monospacedDigit()
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
        }
    }
}

struct DeepClock: View {
    let start: Date
    var body: some View {
        Text(timerInterval: start...start.addingTimeInterval(12 * 3600), countsDown: false).monospacedDigit().multilineTextAlignment(.trailing).lineLimit(1)
    }
}

#if DEBUG
struct CardPreview: View {
    static let demo = DeepAttributes.ContentState(task: "Econ paper draft", start: Date(timeIntervalSinceNow: -3138), plannedMin: 90)
    var body: some View {
        VStack(spacing: 12) {
            DeepCard(state: Self.demo).padding(16).background(Look.background, in: RoundedRectangle(cornerRadius: 26))
            DayFace(entry: DayEntry(date: .now, snap: .sample), family: .systemMedium).frame(width: 332, height: 138).padding(16).background(Look.background, in: RoundedRectangle(cornerRadius: 26))
            DayFace(entry: DayEntry(date: .now, snap: .sample), family: .systemLarge).frame(width: 332, height: 350).padding(16).background(Look.background, in: RoundedRectangle(cornerRadius: 26))
            HStack(spacing: 24) {
                DayFace(entry: DayEntry(date: .now, snap: .sample), family: .systemSmall).frame(width: 138, height: 138).padding(16).background(Look.background, in: RoundedRectangle(cornerRadius: 26))
                DayFace(entry: DayEntry(date: .now, snap: .sample), family: .accessoryRectangular).frame(width: 160, height: 66)
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(white: 0.35))
        .environment(\.colorScheme, .dark)
    }
}
#endif
