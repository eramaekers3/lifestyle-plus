import EventKit
import EventKitUI
import UIKit

/// The phone's own calendars (iCloud, Google, whatever is in the Calendar app): reads them for the
/// timeline, opens Apple's event editor, and keeps the time blocks you send there up to date.
/// The page's side is src/lib/phoneCalendar.js.
///
/// Only events made from a block are ever changed or deleted here without the editor. They carry the
/// block's address as their link, so they're recognized after a reinstall too.
enum Calendars {
    private static let store = EKEventStore()
    private static let sentKey = "calendar.blocks"
    private static let editing = Editing()

    private static var allowed: Bool { EKEventStore.authorizationStatus(for: .event) == .fullAccess }

    @MainActor static func install(on web: Web) {
        web.on("calendar.state") { _ in state() }
        web.on("calendar.connect") { _ in
            if !allowed { _ = try await store.requestFullAccessToEvents() }
            store.reset()
            return state()
        }
        web.on("calendar.settings") { _ in
            if let url = URL(string: UIApplication.openSettingsURLString) { await UIApplication.shared.open(url) }
            return nil
        }
        web.on("calendar.events") { args in
            try check()
            return events(from: try date(args["from"]), to: try date(args["to"]), in: args["calendars"] as? [String] ?? [])
        }
        web.on("calendar.edit") { args in
            try check()
            return try await edit(args)
        }
        web.on("calendar.sync") { args in
            try check()
            return sync(args["set"] as? [[String: Any]] ?? [], drop: args["drop"] as? [String] ?? [])
        }
        // Something changed in the Calendar app (or here): the page reads it again.
        NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: store, queue: .main) { _ in
            MainActor.assumeIsolated { web.run("window.dispatchEvent(new Event('plus:calendar'))") }
        }
    }

    private static func check() throws {
        guard allowed else { throw BridgeError("lifestyle+ can’t see your calendars. Turn on Calendars for it in iPhone Settings.") }
    }

    private static func date(_ ms: Any?) throws -> Date {
        guard let ms = ms as? Double else { throw BridgeError("That event has no time.") }
        return Date(timeIntervalSince1970: ms / 1000)
    }
    private static func ms(_ d: Date) -> Double { (d.timeIntervalSince1970 * 1000).rounded() }

    // MARK: Reading

    private static func state() -> [String: Any] {
        let access = switch EKEventStore.authorizationStatus(for: .event) {
        case .fullAccess: "on"
        case .notDetermined: "ask"
        default: "blocked"
        }
        guard access == "on" else { return ["access": access, "calendars": [[String: Any]]()] }
        let list = store.calendars(for: .event).map { c -> [String: Any] in
            [
                "id": c.calendarIdentifier, "name": c.title, "color": hex(c.cgColor), "account": c.source?.title ?? "",
                "canAdd": c.allowsContentModifications, "extra": c.type == .birthday || c.type == .subscription,
            ]
        }
        return ["access": access, "calendars": list, "main": store.defaultCalendarForNewEvents?.calendarIdentifier ?? ""]
    }

    private static func hex(_ color: CGColor?) -> String {
        guard let color else { return "#a7b4ff" }
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0
        UIColor(cgColor: color).getRed(&r, green: &g, blue: &b, alpha: nil)
        let n = [r, g, b].map { Int((min(max($0, 0), 1) * 255).rounded()) }
        return String(format: "#%02x%02x%02x", n[0], n[1], n[2])
    }

    /// Same shape as api/_calendar-core.js, plus what's needed to open or recognize one.
    private static func events(from: Date, to: Date, in ids: [String]) -> [[String: Any]] {
        let calendars = store.calendars(for: .event).filter { ids.contains($0.calendarIdentifier) }
        guard !calendars.isEmpty else { return [] } // an empty list would mean every calendar
        let blocks = Dictionary(sent.map { ($1.event, $0) }, uniquingKeysWith: { a, _ in a })
        let instant = ISO8601DateFormatter()
        let day = DateFormatter()
        day.calendar = Calendar(identifier: .gregorian)
        day.locale = Locale(identifier: "en_US_POSIX")
        day.dateFormat = "yyyy-MM-dd"
        let cal = Calendar.current
        return store.events(matching: store.predicateForEvents(withStart: from, end: to, calendars: calendars)).compactMap { e in
            guard let start = e.startDate, let end = e.endDate, e.status != .canceled else { return nil }
            if e.attendees?.first(where: { $0.isCurrentUser })?.participantStatus == .declined { return nil }
            let id = e.eventIdentifier ?? e.calendarItemIdentifier
            var out: [String: Any] = [
                "id": "\(id)|\(Int(ms(start)))", "event": id, "at": ms(start), "calendar": e.calendar.calendarIdentifier,
                "title": (e.title ?? "").isEmpty ? "Busy" : e.title!, "allDay": e.isAllDay, "canEdit": e.calendar.allowsContentModifications,
            ]
            if e.isAllDay {
                // Ends are given as the day after the last one, like calendar files do.
                let last = cal.startOfDay(for: max(start, end.addingTimeInterval(-1)))
                out["start"] = day.string(from: start)
                out["end"] = day.string(from: cal.date(byAdding: .day, value: 1, to: last)!)
            } else {
                out["start"] = instant.string(from: start)
                out["end"] = instant.string(from: end)
            }
            if let mine = blocks[id] ?? block(of: e) { out["block"] = mine }
            return out
        }
    }

    // MARK: Apple's event editor

    /// Opens an event (`event` and `at`), or a new one (`start`, `end`, `title`). Answers what happened: saved, deleted or canceled.
    @MainActor private static func edit(_ args: [String: Any]) async throws -> String {
        guard let host = Web.shared.controller, host.presentedViewController == nil else { return "canceled" }
        let event: EKEvent
        if let id = args["event"] as? String {
            let at = try date(args["at"])
            // The one you tapped, not the first of a repeating event.
            let near = store.predicateForEvents(withStart: at.addingTimeInterval(-60), end: at.addingTimeInterval(86400), calendars: nil)
            let same = store.events(matching: near).first { $0.eventIdentifier == id && abs($0.startDate.timeIntervalSince(at)) < 1 }
            guard let found = same ?? store.event(withIdentifier: id) else { throw BridgeError("That event isn’t in your calendar any more.") }
            event = found
        } else {
            event = EKEvent(eventStore: store)
            event.title = args["title"] as? String ?? ""
            event.startDate = try date(args["start"])
            event.endDate = try date(args["end"])
            event.calendar = store.defaultCalendarForNewEvents
        }
        let editor = EKEventEditViewController()
        editor.eventStore = store
        editor.event = event
        editor.editViewDelegate = editing
        editor.isModalInPresentation = true // Cancel and Done close it, so there's always an answer
        return await withCheckedContinuation { done in
            editing.done = done
            host.present(editor, animated: true)
        }
    }

    private final class Editing: NSObject, EKEventEditViewDelegate {
        var done: CheckedContinuation<String, Never>?
        func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
            controller.dismiss(animated: true)
            done?.resume(returning: action == .saved ? "saved" : action == .deleted ? "deleted" : "canceled")
            done = nil
        }
    }

    // MARK: Time blocks

    /// What a block looked like when it was last written, so an edit made in the Calendar app can be told from one made here.
    private struct Sent: Codable, Equatable {
        var event = "", title: String, start: Double, end: Double, calendar: String
        func looksLike(_ o: Sent) -> Bool { title == o.title && start == o.start && end == o.end && calendar == o.calendar }
    }
    private static var sent: [String: Sent] {
        get { UserDefaults.standard.data(forKey: sentKey).flatMap { try? JSONDecoder().decode([String: Sent].self, from: $0) } ?? [:] }
        set { UserDefaults.standard.set(try? JSONEncoder().encode(newValue), forKey: sentKey) }
    }

    private static func link(_ block: String) -> URL? {
        var c = URLComponents(url: AppConfig.url, resolvingAgainstBaseURL: false)
        c?.queryItems = [URLQueryItem(name: "block", value: block)]
        return c?.url
    }
    private static func block(of e: EKEvent) -> String? {
        guard let url = e.url, url.host == AppConfig.url.host else { return nil }
        return URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "block" }?.value
    }

    /// `set`: blocks that belong in a calendar. `drop`: blocks deleted or taken out of it. Answers with
    /// `gone` (deleted in the Calendar app), `changed` (moved or renamed there) and `failed`.
    private static func sync(_ set: [[String: Any]], drop: [String]) -> [String: Any] {
        var known = sent
        defer { sent = known }
        var gone: [String] = [], changed: [[String: Any]] = [], failed: [[String: Any]] = []
        lazy var marked: [String: EKEvent] = {
            let now = Date()
            let all = store.predicateForEvents(withStart: now.addingTimeInterval(-30 * 86400), end: now.addingTimeInterval(400 * 86400), calendars: nil)
            var out: [String: EKEvent] = [:]
            for e in store.events(matching: all) { if let b = block(of: e), out[b] == nil { out[b] = e } }
            return out
        }()
        func find(_ id: String) -> EKEvent? {
            guard let k = known[id] else { return marked[id] }
            if let e = store.event(withIdentifier: k.event) ?? marked[id] { return e }
            // Some accounts give an event a new identifier and drop its link once it reaches their server.
            let from = Date(timeIntervalSince1970: k.start / 1000)
            let near = store.predicateForEvents(withStart: from, end: Date(timeIntervalSince1970: k.end / 1000), calendars: nil)
            return store.events(matching: near).first { $0.title == k.title && ms($0.startDate) == k.start && ms($0.endDate) == k.end && $0.calendar.calendarIdentifier == k.calendar }
        }

        for id in drop {
            if let e = find(id) {
                do { try store.remove(e, span: .futureEvents, commit: true) } catch {
                    failed.append(["id": id, "why": error.localizedDescription])
                    continue
                }
            }
            known[id] = nil
        }

        for item in set {
            guard let id = item["id"] as? String, let title = item["title"] as? String, let calendar = item["calendar"] as? String,
                  let start = item["start"] as? Double, let end = item["end"] as? Double, end > start else { continue }
            var want = Sent(title: title, start: start, end: end, calendar: calendar)
            let found = find(id)
            if let k = known[id] {
                guard let e = found else {
                    gone.append(id)
                    known[id] = nil
                    continue
                }
                if k.looksLike(want) {
                    // Nothing new here. If it was changed in the Calendar app, the block follows.
                    known[id]?.event = e.eventIdentifier ?? k.event
                    let there = Sent(title: e.title ?? "", start: ms(e.startDate), end: ms(e.endDate), calendar: e.calendar.calendarIdentifier)
                    let oneDay = Calendar.current.isDate(e.startDate, inSameDayAs: e.endDate.addingTimeInterval(-1)) // a block can't run past midnight
                    if !e.isAllDay, oneDay, !there.looksLike(want) {
                        changed.append(["id": id, "title": there.title, "start": there.start, "end": there.end, "calendar": there.calendar])
                        known[id] = Sent(event: e.eventIdentifier ?? k.event, title: there.title, start: there.start, end: there.end, calendar: there.calendar)
                    }
                    continue
                }
            }
            guard let target = store.calendar(withIdentifier: calendar), target.allowsContentModifications else {
                failed.append(["id": id, "why": "That calendar isn’t on this phone any more. Pick another one."])
                continue
            }
            let e = found ?? EKEvent(eventStore: store)
            e.title = title
            e.isAllDay = false
            e.startDate = Date(timeIntervalSince1970: start / 1000)
            e.endDate = Date(timeIntervalSince1970: end / 1000)
            e.calendar = target
            e.url = link(id)
            do {
                try store.save(e, span: .thisEvent, commit: true)
                want.event = e.eventIdentifier ?? ""
                known[id] = want
            } catch {
                store.reset()
                failed.append(["id": id, "why": error.localizedDescription])
            }
        }
        return ["gone": gone, "changed": changed, "failed": failed]
    }

    #if DEBUG
    /// Runs the block steps against a simulator's real calendar, for the cloud build (PLUS_CALENDAR).
    @MainActor static func selfTest() async -> String {
        var log: [String] = []
        func expect(_ what: String, _ ok: Bool) { log.append("\(ok ? "ok" : "FAIL") \(what)") }
        _ = try? await store.requestFullAccessToEvents()
        expect("access", allowed)
        guard allowed else { return log.joined(separator: "; ") }
        store.reset()
        if store.defaultCalendarForNewEvents == nil, let source = store.sources.first(where: { $0.sourceType == .local }) ?? store.sources.first {
            let c = EKCalendar(for: .event, eventStore: store)
            c.title = "Test"
            c.source = source
            try? store.saveCalendar(c, commit: true)
        }
        guard let cal = (store.defaultCalendarForNewEvents ?? store.calendars(for: .event).first { $0.allowsContentModifications })?.calendarIdentifier else { return "FAIL no calendar" }
        let id = "test-\(UUID().uuidString)"
        let start = (Date().timeIntervalSince1970 / 3600).rounded(.up) * 3_600_000
        func item(_ title: String, _ hours: Double) -> [String: Any] { ["id": id, "title": title, "start": start, "end": start + hours * 3_600_000, "calendar": cal] }
        func mine() -> [[String: Any]] {
            events(from: Date().addingTimeInterval(-86400), to: Date().addingTimeInterval(86400 * 2), in: [cal]).filter { $0["block"] as? String == id }
        }
        func count(_ r: [String: Any], _ key: String) -> Int { (r[key] as? [Any])?.count ?? -1 }

        var r = sync([item("One", 1)], drop: [])
        expect("add", mine().count == 1 && count(r, "failed") == 0)
        r = sync([item("One", 1)], drop: [])
        expect("same again adds nothing", mine().count == 1 && count(r, "changed") == 0 && count(r, "gone") == 0)
        r = sync([item("Two", 2)], drop: [])
        expect("edit", mine().count == 1 && mine().first?["title"] as? String == "Two")
        sent = [:]
        r = sync([item("Two", 2)], drop: [])
        expect("found again after a reinstall", mine().count == 1)
        if let e = store.event(withIdentifier: sent[id]?.event ?? "") {
            e.startDate = e.startDate.addingTimeInterval(1800)
            try? store.save(e, span: .thisEvent, commit: true)
        }
        r = sync([item("Two", 2)], drop: [])
        expect("moved in Calendar", ((r["changed"] as? [[String: Any]])?.first?["start"] as? Double) == start + 1_800_000)
        if let e = store.event(withIdentifier: sent[id]?.event ?? "") { try? store.remove(e, span: .thisEvent, commit: true) }
        r = sync([item("Two", 2)], drop: [])
        expect("deleted in Calendar", (r["gone"] as? [String]) == [id] && mine().isEmpty)
        r = sync([item("Three", 1)], drop: [])
        expect("add again", mine().count == 1)
        r = sync([], drop: [id])
        expect("drop", mine().isEmpty && sent[id] == nil)
        return log.joined(separator: "; ")
    }
    #endif
}
