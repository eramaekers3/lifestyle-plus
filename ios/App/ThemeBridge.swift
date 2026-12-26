import Foundation
import WidgetKit

/// Takes the look you picked in the app, and redraws everything outside it to match.
@MainActor
enum ThemeBridge {
    static private(set) var now = Theme.saved

    static func install(on web: Web, changed: @escaping @MainActor (Theme) async -> Void) {
        web.on("theme.set") { args in
            guard let raw = args["theme"], JSONSerialization.isValidJSONObject(raw), let data = try? JSONSerialization.data(withJSONObject: raw),
                  let theme = Theme(data), theme != now else { return nil }
            now = theme
            theme.save()
            WidgetCenter.shared.reloadAllTimelines()
            await changed(theme)
            return nil
        }
    }
}
