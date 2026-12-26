import SwiftUI
import WidgetKit

/// What lifestyle+ last said about your days (src/lib/widget.js).
struct DaySnap: Codable {
    struct Item: Codable { var s: Int; var e: Int; var t: String; var c: String? }
    struct Task: Codable { var t: String; var due: String?; var hot: Bool }
    struct Day: Codable { var date: String; var items: [Item] }
    var accent: String?
    /// Today and the next few days: time blocks and calendar events, in order.
    var days: [Day]
    /// What's in Now, top first.
    var tasks: [Task]
    var waiting: Int

    static let sample: DaySnap = {
        let cal = Calendar.current, now = cal.component(.hour, from: Date()) * 60
        let day = Day(date: Snap.day(.now), items: [
            Item(s: now - 30, e: now + 90, t: "Econ paper draft", c: nil), Item(s: now + 120, e: now + 170, t: "CSCE 361", c: "#a7b4ff"),
            Item(s: now + 180, e: now + 240, t: "Lift", c: "#7cc4ff"), Item(s: now + 270, e: now + 330, t: "Dinner with family", c: "#ff86b8"),
        ])
        return DaySnap(accent: "#7fdca0", days: [day], tasks: [Task(t: "Finish econ outline", due: "Today", hot: true), Task(t: "Edit senior photos", due: "Mon", hot: false), Task(t: "Email Professor Lee", due: nil, hot: false)], waiting: 9)
    }()
}

struct DayEntry: TimelineEntry {
    var date: Date
    var snap: DaySnap?
    var tint: Color { Color(hex: snap?.accent, or: Color(red: 0.5, green: 0.86, blue: 0.63)) }
    var minute: Int { let c = Calendar.current.dateComponents([.hour, .minute], from: date); return (c.hour ?? 0) * 60 + (c.minute ?? 0) }
    /// Nil when this day is past what the app told us.
    var today: DaySnap.Day? { snap?.days.first { $0.date == Snap.day(date) } }
    var left: [DaySnap.Item] { (today?.items ?? []).filter { $0.e > minute } }
    var now: DaySnap.Item? { left.filter { $0.s <= minute }.min { $0.e < $1.e } }
    var next: DaySnap.Item? { left.first { $0.s > minute } }
    func color(_ i: DaySnap.Item) -> Color { Color(hex: i.c, or: tint) }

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
    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) { completion(DayEntry(date: .now, snap: Snap.read(DaySnap.self) ?? (context.isPreview ? .sample : nil))) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        // Changes by itself as each thing starts and ends, and at midnight.
        let snap = Snap.read(DaySnap.self), now = Date()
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
    let entry: DayEntry
    var body: some View {
        DayFace(entry: entry, family: family)
            .widgetURL(URL(string: "plus://open/#plan"))
            .containerBackground(for: .widget) { if big(family) { Look.background } }
    }
}
struct StackWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry
    var body: some View {
        StackFace(entry: entry, family: family)
            .widgetURL(URL(string: "plus://open/#stack"))
            .containerBackground(for: .widget) { if big(family) { Look.background } }
    }
}

struct DayFace: View {
    let entry: DayEntry
    let family: WidgetFamily

    var body: some View {
        switch family {
        case .accessoryInline:
            if let n = entry.next { Text("\(Snap.clock(n.s)) \(n.t)") } else { Text(entry.headline) }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.headline).font(.system(.headline, design: .rounded)).lineLimit(1).widgetAccentable()
                Text(entry.detail).font(.system(.subheadline, design: .rounded)).lineLimit(1)
                if entry.now != nil, let n = entry.next { Text("\(Snap.clock(n.s)) \(n.t)").font(.system(.footnote, design: .rounded)).foregroundStyle(.secondary).lineLimit(1) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .systemMedium:
            HStack(alignment: .top, spacing: 16) {
                now.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                Tasks(entry: entry, max: 3).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
            .foregroundStyle(.white)
        case .systemLarge:
            VStack(alignment: .leading, spacing: 14) {
                Schedule(entry: entry, max: 6)
                Spacer(minLength: 0)
                Rectangle().fill(.white.opacity(0.12)).frame(height: 1)
                Tasks(entry: entry, max: 3)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .foregroundStyle(.white)
        default: now.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).foregroundStyle(.white)
        }
    }

    private var now: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(entry.now != nil ? "Now" : entry.next != nil ? "Next" : "Today").font(.system(size: 13, weight: .semibold, design: .rounded)).foregroundStyle(entry.tint).widgetAccentable()
            Text(entry.headline).font(.system(size: 20, weight: .bold, design: .rounded)).lineLimit(2).minimumScaleFactor(0.75)
            Text(entry.detail).font(.system(size: 13, weight: .medium, design: .rounded)).foregroundStyle(.white.opacity(0.7)).lineLimit(1)
            Spacer(minLength: 4)
            if let n = entry.now != nil ? entry.next : entry.left.dropFirst().first { Row(item: n, color: entry.color(n)) }
        }
    }
}

private struct Row: View {
    let item: DaySnap.Item
    let color: Color
    var on = false
    var body: some View {
        HStack(spacing: 8) {
            Capsule().fill(color).frame(width: 4, height: 30).widgetAccentable()
            VStack(alignment: .leading, spacing: 0) {
                Text(item.t).font(.system(size: 14, weight: on ? .bold : .semibold, design: .rounded)).lineLimit(1)
                Text("\(Snap.clock(item.s))–\(Snap.clock(item.e))").font(.system(size: 12, weight: .medium, design: .rounded)).foregroundStyle(.white.opacity(0.62)).lineLimit(1)
            }
            Spacer(minLength: 0)
            if on { Text("Now").font(.system(size: 12, weight: .bold, design: .rounded)).foregroundStyle(color) }
        }
    }
}

private struct Schedule: View {
    let entry: DayEntry
    let max: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(entry.date.formatted(.dateTime.weekday(.wide).month(.abbreviated).day())).font(.system(size: 15, weight: .bold, design: .rounded)).foregroundStyle(entry.tint).widgetAccentable()
            if entry.left.isEmpty { Text(entry.today == nil ? "Open lifestyle+ to plan today" : "Nothing else today").font(.system(size: 14, weight: .medium, design: .rounded)).foregroundStyle(.white.opacity(0.7)) }
            ForEach(Array(entry.left.prefix(max).enumerated()), id: \.offset) { _, i in Row(item: i, color: entry.color(i), on: i.s <= entry.minute) }
        }
    }
}

struct Tasks: View {
    let entry: DayEntry
    let max: Int
    var body: some View {
        let tasks = entry.snap?.tasks ?? []
        VStack(alignment: .leading, spacing: 8) {
            Text("Stack").font(.system(size: 13, weight: .semibold, design: .rounded)).foregroundStyle(entry.tint).widgetAccentable()
            if tasks.isEmpty { Text((entry.snap?.waiting ?? 0) > 0 ? "Pull your next task" : "All clear").font(.system(size: 14, weight: .medium, design: .rounded)).foregroundStyle(.white.opacity(0.7)) }
            ForEach(Array(tasks.prefix(max).enumerated()), id: \.offset) { _, t in
                HStack(alignment: .top, spacing: 7) {
                    Circle().strokeBorder(t.hot ? entry.tint : .white.opacity(0.45), lineWidth: 1.8).frame(width: 14, height: 14).padding(.top, 2)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(t.t).font(.system(size: 13.5, weight: .semibold, design: .rounded)).lineLimit(t.due == nil ? 2 : 1)
                        if let due = t.due { Text(due).font(.system(size: 11.5, weight: .medium, design: .rounded)).foregroundStyle(t.hot ? AnyShapeStyle(entry.tint) : AnyShapeStyle(.white.opacity(0.62))) }
                    }
                }
            }
        }
    }
}

struct StackFace: View {
    let entry: DayEntry
    let family: WidgetFamily
    var body: some View {
        if family == .accessoryRectangular {
            VStack(alignment: .leading, spacing: 1) {
                ForEach(Array((entry.snap?.tasks ?? []).prefix(3).enumerated()), id: \.offset) { i, t in
                    Label(t.t, systemImage: "circle").font(.system(.subheadline, design: .rounded).weight(i == 0 ? .semibold : .regular)).lineLimit(1).widgetAccentable(i == 0)
                }
                if (entry.snap?.tasks ?? []).isEmpty { Text(entry.snap == nil ? "Open lifestyle+" : "Stack is clear").font(.system(.headline, design: .rounded)) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else { Tasks(entry: entry, max: 3).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).foregroundStyle(.white) }
    }
}
