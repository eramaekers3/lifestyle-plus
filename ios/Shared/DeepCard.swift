import SwiftUI
import WidgetKit

/// A deep work session, on the Lock Screen and with the Dynamic Island held open. In the colors of the app's deep mode.
struct DeepCard: View {
    @Environment(\.paint) private var paint
    let state: DeepAttributes.ContentState
    /// In the Island the task comes first.
    var island = false

    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                Image(systemName: "moon.fill").font(.system(size: 17, weight: .semibold)).foregroundStyle(paint.onTint).frame(width: 40, height: 40).background(paint.tint, in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text(island && !state.task.isEmpty ? state.task : "Deep work").font(paint.title(18)).lineLimit(1).minimumScaleFactor(0.75)
                    if !state.task.isEmpty { Text(island ? "Deep work" : state.task).font(paint.body(14)).foregroundStyle(paint.muted.color).lineLimit(1) }
                }
                Spacer(minLength: 6)
                DeepClock(start: state.start).font(paint.clock(32)).minimumScaleFactor(0.55).frame(maxWidth: 122, alignment: .trailing)
            }
            if let ends = state.planEnds, let min = state.plannedMin {
                // Fills by itself, with the app closed.
                ProgressView(timerInterval: state.start...ends, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() }).tint(paint.tint)
                HStack {
                    Text("\(min) min planned")
                    Spacer()
                    Text("until \(Text(ends, style: .time))").monospacedDigit()
                }
                .font(paint.body(14))
                .foregroundStyle(paint.muted.color)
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
    static let mine: Theme = { var t = Theme(); t.mode = "dark"; t.font = "fraunces"; t.backdrop = "strong"; return t }()
    static let light: Theme = { var t = mine; t.mode = "light"; t.font = "geist"; t.accent = "#7cc4ff"; return t }()
    private let e = DayEntry(date: .now, snap: .sample)
    private func day(_ t: Theme, _ f: WidgetFamily, _ w: CGFloat, _ h: CGFloat) -> some View {
        DayFace(entry: e, family: f).padding(16).frame(width: w, height: h).themed(t).background { Backdrop(theme: t) }.clipShape(RoundedRectangle(cornerRadius: 24))
    }
    var body: some View {
        VStack(spacing: 8) {
            DeepCard(state: Self.demo).padding(16).themed(Self.mine, .deep).background { Backdrop(theme: Self.mine, place: .deep) }.clipShape(RoundedRectangle(cornerRadius: 26))
            day(Self.mine, .systemMedium, 338, 158)
            day(Self.mine, .systemLarge, 338, 354)
            HStack(spacing: 22) { day(Self.mine, .systemSmall, 158, 158); day(Self.light, .systemSmall, 158, 158) }
        }
        .frame(width: 362)
        .fixedSize()
        .scaleEffect(0.7) // so it all fits on a small phone
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(white: 0.35))
    }
}
#endif
