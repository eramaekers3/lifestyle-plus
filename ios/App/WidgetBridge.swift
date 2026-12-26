import Foundation
import WidgetKit

/// Takes the page's snapshot for the widgets, and opens the page a tapped widget is about.
enum WidgetBridge {
    @MainActor static func install(on web: Web) {
        web.on("widget.set") { args in
            guard let snap = args["snap"], JSONSerialization.isValidJSONObject(snap), let data = try? JSONSerialization.data(withJSONObject: snap, options: .sortedKeys) else { return nil }
            guard data != Snap.data else { return nil }
            Snap.data = data
            WidgetCenter.shared.reloadAllTimelines()
            return nil
        }
        web.on("widget.clear") { _ in
            Snap.data = nil
            WidgetCenter.shared.reloadAllTimelines()
            return nil
        }
    }
    @MainActor static func open(_ url: URL?) {
        guard let url, url.scheme == "plus", let hash = url.fragment else { return }
        Web.shared.open(path: "/#\(hash)")
    }
}
