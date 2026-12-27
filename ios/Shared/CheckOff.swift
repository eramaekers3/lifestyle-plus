import AppIntents
import SwiftUI
import WidgetKit

/// A task checked off on a widget. Kept until the page has it too, so one tapped with no signal still counts.
struct Check: Codable, Equatable {
    var id: String
    /// The step that was showing, for a layered task.
    var step: String?
    var at: String
    /// The server has it.
    var sent = false
    var key: String { "\(id) \(step ?? "") \(at)" }
}

enum Checks {
    private static let lock = NSLock() // two quick taps run at the same time
    static var all: [Check] { Snap.load("checks").flatMap { try? JSONDecoder().decode([Check].self, from: $0) } ?? [] }
    static func change(_ edit: (inout [Check]) -> Void) {
        lock.lock()
        defer { lock.unlock() }
        let old = all
        var new = old
        edit(&new)
        if new != old { Snap.save("checks", new.isEmpty ? nil : try? JSONEncoder().encode(new)) }
    }
    static func add(_ id: String, step: String?) {
        let c = Check(id: id, step: step, at: Date.ISO8601FormatStyle(includingFractionalSeconds: true).format(Date()))
        change { if !$0.contains(where: { $0.id == c.id && $0.step == c.step }) { $0.append(c) } }
    }
    /// Sends what the server doesn't have yet. If it can't, the next tap or opening lifestyle+ does.
    static func send() async {
        let waiting = all.filter { !$0.sent }
        guard !waiting.isEmpty else { return }
        let body = waiting.map { c -> [String: Any] in
            var o: [String: Any] = ["id": c.id, "at": c.at]
            if let step = c.step { o["step"] = step }
            return o
        }
        guard (try? await PhoneKey.post("api/check", ["checks": body], timeout: 10)) != nil else { return }
        change { list in for i in list.indices where waiting.contains(list[i]) { list[i].sent = true } }
    }
}

/// The circle beside a task on a widget.
struct CheckOff: AppIntent {
    static let title: LocalizedStringResource = "Check off a task"
    static let isDiscoverable = false
    @Parameter(title: "Task") var task: String
    @Parameter(title: "Step") var step: String?
    init() {}
    init(_ task: String, step: String?) { self.task = task; self.step = step }

    func perform() async throws -> some IntentResult {
        Checks.add(task, step: step)
        await Checks.send()
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

extension DaySnap {
    /// Without what's been checked off since the page last looked. A layered task moves on to its next step.
    func without(_ checks: [Check]) -> DaySnap {
        guard !checks.isEmpty else { return self }
        var out = self
        out.tasks = tasks.compactMap { task in
            var t = task
            for c in checks where c.id == t.id {
                guard let step = c.step else { return nil }
                guard var left = t.steps, let i = left.firstIndex(where: { $0.id == step }) else { continue }
                left.remove(at: i)
                guard let next = left.first else { return nil }
                t.steps = left
                if let name = t.name { t.t = next.label.isEmpty ? name : "\(next.label) · \(name)" }
            }
            return t
        }
        return out
    }
}

/// Fills in the moment it's tapped, while the check is being saved.
struct TaskCheck: ToggleStyle {
    @Environment(\.paint) private var paint
    let hot: Bool
    func makeBody(configuration: Configuration) -> some View {
        ZStack {
            if configuration.isOn { Image(systemName: "checkmark.circle.fill").resizable().foregroundStyle(paint.tint).widgetAccentable() }
            else { Circle().strokeBorder(hot ? paint.tint : paint.muted.color.opacity(0.7), lineWidth: 1.8) }
        }
        .frame(width: 17, height: 17)
        // Room for a thumb, without moving anything.
        .padding(.leading, 12).padding(.trailing, 8).padding(.vertical, 8)
        .contentShape(Rectangle())
    }
}
