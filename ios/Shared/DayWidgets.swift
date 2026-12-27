import SwiftUI
import WidgetKit

/// What lifestyle+ last said about your days (src/lib/widget.js).
struct DaySnap: Codable {
    struct Item: Codable { var s: Int; var e: Int; var t: String; var c: String? }
    struct Step: Codable { var id: String; var label: String }
    struct Task: Codable {
        var id: String?
        var t: String
        /// Its own name and open steps, when it has steps (`t` says both).
        var name: String?
        var steps: [Step]?
        var due: String?
        var hot: Bool
    }
    struct Day: Codable { var date: String; var items: [Item] }
    var accent: String?
    /// Today and the next few days: time blocks and calendar events, in order.
    var days: [Day]
    /// What's in Now, top first.
    var tasks: [Task]
    var waiting: Int

    /// What to show now: the page's last word, minus what you've checked off since.
    static var saved: DaySnap? { Snap.read(DaySnap.self)?.without(Checks.all) }

    static let sample: DaySnap = {
        let cal = Calendar.current, now = cal.component(.hour, from: Date()) * 60
        let day = Day(date: Snap.day(.now), items: [
            Item(s: max(0, now - 30), e: now + 90, t: "Econ paper draft", c: nil), Item(s: now + 120, e: now + 170, t: "CSCE 361", c: "#a7b4ff"),
            Item(s: now + 180, e: now + 240, t: "Lift", c: "#7cc4ff"), Item(s: now + 270, e: now + 330, t: "Dinner with family", c: "#ff86b8"),
        ])
        return DaySnap(accent: "#7fdca0", days: [day], tasks: [Task(id: "a", t: "Finish econ outline", due: "Today", hot: true), Task(id: "b", t: "Edit senior photos", due: "Mon", hot: false), Task(id: "c", t: "Email Professor Lee", due: nil, hot: false)], waiting: 9)
    }()
}

struct DayEntry: TimelineEntry {
    var date: Date
    var snap: DaySnap?
    var minute: Int { let c = Calendar.current.dateComponents([.hour, .minute], from: date); return (c.hour ?? 0) * 60 + (c.minute ?? 0) }
    /// Nil when this day is past what the app told us.
    var today: DaySnap.Day? { snap?.days.first { $0.date == Snap.day(date) } }
    var left: [DaySnap.Item] { (today?.items ?? []).filter { $0.e > minute } }
    var now: DaySnap.Item? { left.filter { $0.s <= minute }.min { $0.e < $1.e } }
    var next: DaySnap.Item? { left.first { $0.s > minute } }

    var headline: String { snap == nil ? "Open lifestyle+" : now?.t ?? next?.t ?? (today == nil ? "Plan today" : "Free") }
    var detail: String {
        if snap == nil { return "to fill this in" }
        if let now { return "until \(Snap.clock(now.e))" }
        if let next { return "\(Snap.clock(next.s))–\(Snap.clock(next.e))" }
        return today == nil ? "Open lifestyle+" : "Nothing else today"
    }
}

struct DayProvider: TimelineProvider {
    func placeholder(in context: Context) -> DayEntry { DayEntry(date: .now, snap: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) { completion(DayEntry(date: .now, snap: DaySnap.saved ?? (context.isPreview ? .sample : nil))) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        // Changes by itself as each thing starts and ends, and at midnight.
        let snap = DaySnap.saved, now = Date()
        var times: Set<Date> = [now]
        for day in snap?.days ?? [] {
            if let d = Snap.date(day.date) { times.insert(d) }
            for i in day.items { for m in [i.s, i.e] { if let d = Snap.date(day.date, minute: min(m, 1439)) { times.insert(d) } } }
        }
        if let past = snap?.days.last.flatMap({ Snap.date($0.date) }).flatMap({ Calendar.current.date(byAdding: .day, value: 1, to: $0) }) { times.insert(past) }
        completion(Timeline(entries: times.filter { $0 >= now }.sorted().prefix(80).map { DayEntry(date: $0, snap: snap) }, policy: .atEnd))
    }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "life.today", provider: DayProvider()) { DayWidgetView(entry: $0) }
            .configurationDisplayName("Today")
            .description("What you’re on now, what’s next, and the top of your stack.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
    }
}
struct StackWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "life.stack", provider: DayProvider()) { StackWidgetView(entry: $0) }
            .configurationDisplayName("Stack")
            .description("The tasks you’ve pulled into Now.")
            .supportedFamilies([.systemSmall, .accessoryRectangular])
    }
}

private func big(_ f: WidgetFamily) -> Bool { [.systemSmall, .systemMedium, .systemLarge].contains(f) }

struct DayWidgetView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode
    let entry: DayEntry
    var body: some View {
        let theme = Theme.saved
        DayFace(entry: entry, family: family, flat: mode != .fullColor)
            .themed(theme, mode == .fullColor ? .page : .dark)
            .widgetURL(URL(string: "plus://open/#plan"))
            .containerBackground(for: .widget) { if big(family) { Backdrop(theme: theme) } }
    }
}
struct StackWidgetView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode
    let entry: DayEntry
    var body: some View {
        let theme = Theme.saved
        StackFace(entry: entry, family: family)
            .themed(theme, mode == .fullColor ? .page : .dark)
            .widgetURL(URL(string: "plus://open/#stack"))
            .containerBackground(for: .widget) { if big(family) { Backdrop(theme: theme) } }
    }
}

struct DayFace: View {
    @Environment(\.paint) private var paint
    let entry: DayEntry
    let family: WidgetFamily
    /// Tinted Home Screens lose their colors, so a filled block would hide its words.
    var flat = false

    var body: some View {
        switch family {
        case .accessoryInline:
            if let n = entry.next { Text("\(Snap.clock(n.s)) \(n.t)") } else { Text(entry.headline) }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.headline).font(paint.title(17)).lineLimit(1).widgetAccentable()
                Text(entry.detail).font(paint.body(15)).lineLimit(1)
                if entry.now != nil, let n = entry.next { Text("\(Snap.clock(n.s)) \(n.t)").font(paint.body(13)).foregroundStyle(.secondary).lineLimit(1) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .systemMedium:
            HStack(alignment: .top, spacing: 16) {
                now.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                Tasks(entry: entry, max: 3).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        case .systemLarge:
            VStack(alignment: .leading, spacing: 12) {
                Schedule(entry: entry, max: 5, flat: flat)
                Spacer(minLength: 0)
                Tasks(entry: entry, max: 3, wide: true)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        default: now.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }

    private var now: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(entry.now != nil ? "Now" : entry.next != nil ? "Next" : "Today").font(paint.body(13, strong: true)).foregroundStyle(paint.tintWord).widgetAccentable()
            Text(entry.headline).font(paint.title(21)).lineLimit(2).minimumScaleFactor(0.75)
            Text(entry.detail).font(paint.body(13)).foregroundStyle(paint.muted.color).lineLimit(1)
            Spacer(minLength: 4)
            if let n = entry.now != nil ? entry.next : entry.left.dropFirst().first { Block(item: n, flat: flat, tall: true) }
        }
    }
}

/// A time block, filled like the ones on the Plan page: solid while you're in it.
private struct Block: View {
    @Environment(\.paint) private var paint
    let item: DaySnap.Item
    var on = false
    let flat: Bool
    /// Its time goes under its name.
    var tall = false
    var body: some View {
        let c = RGB(item.c) ?? paint.accent, solid = on && !flat
        let time = Text("\(Snap.clock(item.s))–\(Snap.clock(item.e))").font(paint.body(12)).foregroundStyle(solid ? RGB(0x101215).color.opacity(0.75) : paint.muted.color)
        let name = Text(item.t).font(paint.body(13.5, strong: true)).foregroundStyle(solid ? RGB(0x101215).color : paint.ink.color)
        Group {
            if tall { VStack(alignment: .leading, spacing: 0) { name; time }.frame(maxWidth: .infinity, alignment: .leading) }
            else { HStack(spacing: 8) { name; Spacer(minLength: 0); time.layoutPriority(1) } }
        }
        .lineLimit(1)
        .padding(.horizontal, 10)
        .padding(.vertical, tall ? 5 : 0)
        .frame(minHeight: 28)
        .background(flat ? paint.track : solid ? c.color : c.mix(0.28, paint.surface).color, in: RoundedRectangle(cornerRadius: paint.corner(12), style: .continuous))
    }
}

private struct Schedule: View {
    @Environment(\.paint) private var paint
    let entry: DayEntry
    let max: Int
    let flat: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(entry.date.formatted(.dateTime.weekday(.wide).month(.abbreviated).day())).font(paint.title(19)).padding(.bottom, 3)
            if entry.left.isEmpty { Text(entry.today == nil ? "Open lifestyle+ to plan today" : "Nothing else today").font(paint.body(14)).foregroundStyle(paint.muted.color) }
            ForEach(Array(entry.left.prefix(max).enumerated()), id: \.offset) { _, i in Block(item: i, on: i.s <= entry.minute, flat: flat) }
        }
    }
}

struct Tasks: View {
    @Environment(\.paint) private var paint
    let entry: DayEntry
    let max: Int
    /// When it's due goes beside the task.
    var wide = false

    @ViewBuilder private func check(_ t: DaySnap.Task) -> some View {
        if let id = t.id {
            Toggle(isOn: false, intent: CheckOff(id, step: t.steps?.first?.id)) { Text("Done: \(t.t)") }
                .toggleStyle(TaskCheck(hot: t.hot))
                .accessibilityLabel("Mark “\(t.t)” done")
                .padding(.leading, -12).padding(.trailing, -8).padding(.vertical, -8)
        } else {
            // From a version of the page that didn't say which task it was.
            Circle().strokeBorder(t.hot ? paint.tint : paint.muted.color.opacity(0.7), lineWidth: 1.8).frame(width: 17, height: 17)
        }
    }

    var body: some View {
        let tasks = entry.snap?.tasks ?? []
        VStack(alignment: .leading, spacing: 8) {
            Text("Stack").font(wide ? paint.title(17) : paint.body(13, strong: true)).foregroundStyle(wide ? paint.ink.color : paint.tintWord).widgetAccentable(!wide)
            if tasks.isEmpty { Text((entry.snap?.waiting ?? 0) > 0 ? "Pull your next task" : "All clear").font(paint.body(14)).foregroundStyle(paint.muted.color) }
            ForEach(Array(tasks.prefix(max).enumerated()), id: \.element.key) { _, t in
                let due = t.due.map { Text($0).font(paint.body(12)).foregroundStyle(t.hot ? paint.tintWord : paint.muted.color) }
                HStack(alignment: .top, spacing: 7) {
                    check(t).padding(.top, 1)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(t.t).font(paint.body(13.5, strong: true)).lineLimit(wide || t.due != nil ? 1 : 2)
                        if !wide, let due { due }
                    }
                    if wide { Spacer(minLength: 4); if let due { due.lineLimit(1).layoutPriority(1).padding(.top, 1) } }
                }
            }
        }
    }
}

private extension DaySnap.Task {
    /// So a finished one leaves and the rest move up.
    var key: String { "\(id ?? t) \(steps?.first?.id ?? "")" }
}

struct StackFace: View {
    @Environment(\.paint) private var paint
    let entry: DayEntry
    let family: WidgetFamily
    var body: some View {
        if family == .accessoryRectangular {
            VStack(alignment: .leading, spacing: 1) {
                ForEach(Array((entry.snap?.tasks ?? []).prefix(3).enumerated()), id: \.offset) { i, t in
                    Label(t.t, systemImage: "circle").font(paint.body(15, strong: i == 0)).lineLimit(1).widgetAccentable(i == 0)
                }
                if (entry.snap?.tasks ?? []).isEmpty { Text(entry.snap == nil ? "Open lifestyle+" : "Stack is clear").font(paint.title(17)) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else { Tasks(entry: entry, max: 3).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading) }
    }
}
