import UIKit

enum AppConfig {
    static let id = "lifestyle"
    static let name = "lifestyle+"
    static let url = URL(string: "https://lifestyle-plus.vercel.app/")!
    static let background = UIColor(red: 0.149, green: 0.149, blue: 0.141, alpha: 1)
}

enum Features {
    @MainActor static func install(on web: Web) {
        Location.shared.install(on: web) // for the weather
        Health.install(on: web)
        DeepActivity.install(on: web)
        WidgetBridge.install(on: web)
        ThemeBridge.install(on: web) { await DeepActivity.restyle($0) }
        // The page makes this phone its own key once you're signed in (src/lib/native.js).
        web.on("key.has") { _ in PhoneKey.value != nil }
        web.on("key.set") { args in
            guard let key = args["key"] as? String, key.hasPrefix("lph_") else { throw BridgeError("That isn’t a lifestyle+ key.") }
            PhoneKey.value = key
            return nil
        }
        web.on("key.clear") { _ in PhoneKey.value = nil; return nil }
    }
    @MainActor static func becameActive() { Task { await Health.syncIfDue() } }
}
