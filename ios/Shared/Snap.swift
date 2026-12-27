import SwiftUI
import Security

/// What the page last told the widgets (src/lib/widget.js), kept in a Keychain group they share with the app.
enum Snap {
    /// Without a signature (a simulator) there's no shared space.
    static let group: String? = (Bundle.main.object(forInfoDictionaryKey: "KeychainGroup") as? String).flatMap { $0.hasPrefix(".") ? nil : $0 }

    static var data: Data? {
        get { load("snap") }
        set { save("snap", newValue) }
    }

    private static func query(_ name: String) -> [CFString: Any] {
        var q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "plus-widget", kSecAttrAccount: name]
        if let group { q[kSecAttrAccessGroup] = group }
        return q
    }
    static func load(_ name: String) -> Data? {
        #if targetEnvironment(simulator)
        return UserDefaults.standard.data(forKey: "snap-\(name)") // an unsigned build has no Keychain
        #else
        var q = query(name)
        q[kSecReturnData] = true
        var out: CFTypeRef?
        return SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
        #endif
    }
    static func save(_ name: String, _ data: Data?) {
        #if targetEnvironment(simulator)
        UserDefaults.standard.set(data, forKey: "snap-\(name)")
        #else
        guard let data else { SecItemDelete(query(name) as CFDictionary); return }
        if SecItemUpdate(query(name) as CFDictionary, [kSecValueData: data] as CFDictionary) == errSecItemNotFound {
            var q = query(name)
            q[kSecValueData] = data
            q[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(q as CFDictionary, nil)
        }
        #endif
    }
    static func read<T: Decodable>(_ type: T.Type) -> T? { data.flatMap { try? JSONDecoder().decode(type, from: $0) } }

    /// "2026-12-26", as the page writes days.
    static func day(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
    static func date(_ day: String, minute: Int = 0) -> Date? {
        let p = day.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return Calendar.current.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: minute / 60, minute: minute % 60))
    }
    /// "9:30", "2pm"
    static func clock(_ m: Int, short: Bool = false) -> String {
        let h = m / 60 % 24, mm = m % 60
        let time = mm == 0 ? "\((h + 11) % 12 + 1)" : String(format: "%d:%02d", (h + 11) % 12 + 1, mm)
        return short ? time : time + (h >= 12 ? "pm" : "am")
    }
}

extension Color {
    /// "#7fdca0"
    init(hex: String?, or other: Color) {
        guard let hex, hex.count == 7, let n = Int(hex.dropFirst(), radix: 16) else { self = other; return }
        self.init(red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255, blue: Double(n & 255) / 255)
    }
}
