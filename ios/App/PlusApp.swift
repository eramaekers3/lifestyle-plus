import SwiftUI
import UIKit
import UserNotifications

@main
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        Notices.install(on: Web.shared)
        Features.install(on: Web.shared)
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: nil, sessionRole: session.role)
        config.delegateClass = SceneDelegate.self
        return config
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        Notices.gotToken(token.map { String(format: "%02x", $0) }.joined())
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Notices.tokenFailed(error)
    }

    // Show banners while the app is open too, like the web app does.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        // A timer that ran out while you're looking at it: the page already chimes and says so.
        if notification.request.content.userInfo["timer"] as? Bool == true { return [] }
        let quiet = notification.request.content.userInfo["quiet"] as? Bool ?? false
        return quiet ? [.banner] : [.banner, .sound]
    }

    // Tapping one opens the page it's about ("/#train").
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        if let url = response.notification.request.content.userInfo["url"] as? String {
            await MainActor.run { Web.shared.open(path: url) }
        }
    }
}

final class SceneDelegate: NSObject, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.backgroundColor = AppConfig.background
        window.rootViewController = WebController()
        #if DEBUG
        // For a picture of the Lock Screen cards in a build's log.
        if ProcessInfo.processInfo.environment["PLUS_CARD"] != nil { window.rootViewController = UIHostingController(rootView: CardPreview()) }
        // Tries the calendar steps for real, and leaves the answer where the build can read it.
        if ProcessInfo.processInfo.environment["PLUS_CALENDAR"] != nil {
            window.rootViewController = UIViewController()
            Task { @MainActor in
                let result = await Calendars.selfTest()
                let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("calendar.txt")
                try? result.write(to: file, atomically: true, encoding: .utf8)
            }
        }
        #endif
        window.makeKeyAndVisible()
        self.window = window
        WidgetBridge.open(options.urlContexts.first?.url)
    }

    // A tapped widget.
    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) { WidgetBridge.open(contexts.first?.url) }

    func sceneDidBecomeActive(_ scene: UIScene) { Features.becameActive() }
}
