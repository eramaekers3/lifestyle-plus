import Foundation
import Security

/// This phone's lifestyle+ key, in the Keychain group the widgets share. Lets Siri, Apple Health and
/// the widgets save things while the app is closed.
enum PhoneKey {
    private static let query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "lifestyle-plus", kSecAttrAccount: "phone-key"]

    static var value: String? {
        get {
            var q = query
            q[kSecReturnData] = true
            var out: CFTypeRef?
            guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
            return String(data: data, encoding: .utf8)
        }
        set {
            SecItemDelete(query as CFDictionary)
            guard let newValue else { return }
            var q = query
            q[kSecValueData] = Data(newValue.utf8)
            q[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            if let group = Snap.group {
                q[kSecAttrAccessGroup] = group
                if SecItemAdd(q as CFDictionary, nil) == errSecSuccess { return }
                q[kSecAttrAccessGroup] = nil
            }
            SecItemAdd(q as CFDictionary, nil)
        }
    }

    /// Moves a key saved before the widgets needed it to where they can read it. Once per phone.
    static func share() {
        guard let group = Snap.group else { return }
        var q = query
        q[kSecAttrAccessGroup] = group
        if SecItemCopyMatching(q as CFDictionary, nil) == errSecItemNotFound, let old = value { value = old }
    }

    /// Sends JSON to one of lifestyle+'s own server routes.
    static func post(_ path: String, _ body: [String: Any], timeout: TimeInterval = 25) async throws -> String {
        guard let key = value else { throw BridgeError("Open lifestyle+ and sign in first.") }
        var request = URLRequest(url: AppConfig.url.appending(path: path), timeoutInterval: timeout)
        request.httpMethod = "POST"
        request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let text = String(data: data, encoding: .utf8) ?? ""
        if status == 401 {
            value = nil // replaced or removed in Settings; the page makes a new one next time it opens
            throw BridgeError("Open lifestyle+ once to reconnect this phone.")
        }
        guard status == 200 else { throw BridgeError("lifestyle+ couldn’t save that. Try again.") }
        return text
    }
}
