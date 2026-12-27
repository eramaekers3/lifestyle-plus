import Foundation
import WidgetKit

/// Takes the page's snapshot for the widgets, and opens the page a tapped widget is about.
enum WidgetBridge {
    @MainActor static func install(on web: Web) {
        web.on("widget.set") { args in
            guard let snap = args["snap"], JSONSerialization.isValidJSONObject(snap), let data = try? JSONSerialization.data(withJSONObject: snap, options: .sortedKeys) else { return nil }
            // Checked off on a widget, and now in the page too.
            let seen = Set(args["seen"] as? [String] ?? []), before = Checks.all
            Checks.change { $0.removeAll { seen.contains($0.key) } }
            guard data != Snap.data || Checks.all != before else { return nil }
            Snap.data = data
            WidgetCenter.shared.reloadAllTimelines()
            return nil
        }
        web.on("widget.checks") { _ in
            Checks.all.map { c -> [String: Any] in
                var o: [String: Any] = ["key": c.key, "id": c.id, "at": c.at]
                if let step = c.step { o["step"] = step }
                return o
            }
        }
        web.on("widget.clear") { _ in
            Snap.data = nil
            Checks.change { $0 = [] }
            WidgetCenter.shared.reloadAllTimelines()
            return nil
        }
    }
    @MainActor static func open(_ url: URL?) {
        guard let url, url.scheme == "plus", let hash = url.fragment else { return }
        Web.shared.open(path: "/#\(hash)")
    }
}
