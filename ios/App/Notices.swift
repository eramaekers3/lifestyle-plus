import UIKit
import UserNotifications

/// Notifications: ones the phone sets for itself (timers, turns) and permission for ones the server sends.
@MainActor
enum Notices {
    private static var tokenWaiters: [CheckedContinuation<String, Error>] = []

    static func install(on web: Web) {
        let center = UNUserNotificationCenter.current()

        web.on("push.state") { _ in
            let status = await center.notificationSettings().authorizationStatus
            switch status {
            case .denied: return "denied"
            case .notDetermined: return "default"
            default: return "granted"
            }
        }
        web.on("push.ask") { _ in
            try await center.requestAuthorization(options: [.alert, .sound, .badge]) ? "granted" : "denied"
        }
        // This phone's address for notifications from the server.
        web.on("push.token") { _ in
            let token: String = try await withCheckedThrowingContinuation { waiter in
                tokenWaiters.append(waiter)
                UIApplication.shared.registerForRemoteNotifications()
            }
            return ["token": token, "bundle": Bundle.main.bundleIdentifier ?? ""]
        }
        // One the phone shows itself, now or at a set time. The same id replaces the last one.
        web.on("notify.set") { args in
            guard let id = args["id"] as? String, let title = args["title"] as? String else { return nil }
            var wait: Double?
            if let at = args["at"] as? Double {
                wait = at / 1000 - Date().timeIntervalSince1970
                if wait! < 0.5 { return nil }
            }
            try await show(id: id, title: title, body: args["body"] as? String ?? "", url: args["url"] as? String, sound: args["sound"] as? Bool ?? true, after: wait)
            return nil
        }
        web.on("notify.cancel") { args in
            var ids = args["ids"] as? [String] ?? []
            if let prefix = args["prefix"] as? String {
                ids += await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(prefix) }
            }
            center.removePendingNotificationRequests(withIdentifiers: ids)
            center.removeDeliveredNotifications(withIdentifiers: ids)
            return nil
        }
    }

    static func show(id: String, title: String, body: String, url: String? = nil, sound: Bool = true, after: Double? = nil) async throws {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = sound ? .default : nil
        content.userInfo = ["url": url ?? "", "quiet": !sound, "timer": after != nil]
        let trigger = after.map { UNTimeIntervalNotificationTrigger(timeInterval: max(0.5, $0), repeats: false) }
        try await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }

    static func gotToken(_ token: String) {
        tokenWaiters.forEach { $0.resume(returning: token) }
        tokenWaiters = []
    }
    static func tokenFailed(_ error: Error) {
        tokenWaiters.forEach { $0.resume(throwing: error) }
        tokenWaiters = []
    }
}
