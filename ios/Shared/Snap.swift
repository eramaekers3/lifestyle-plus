import SwiftUI
import Security

/// What the page last told the widgets (src/lib/widget.js), kept in a Keychain group they share with the app.
enum Snap {
    private static let query: [CFString: Any] = {
        var q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "plus-widget", kSecAttrAccount: "snap"]
        // Without a signature (a simulator) there's no shared space.
        if let group = Bundle.main.object(forInfoDictionaryKey: "KeychainGroup") as? String, !group.hasPrefix(".") { q[kSecAttrAccessGroup] = group }
        return q
    }()
    static var data: Data? {
        get {
            var q = query
            q[kSecReturnData] = true
            var out: CFTypeRef?
            return SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
        }
        set {
            guard let newValue else { SecItemDelete(query as CFDictionary); return }
            let status = SecItemUpdate(query as CFDictionary, [kSecValueData: newValue] as CFDictionary)
            if status == errSecItemNotFound {
                var q = query
                q[kSecValueData] = newValue
                q[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
                SecItemAdd(q as CFDictionary, nil)
            }
        }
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
