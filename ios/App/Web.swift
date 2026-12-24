import UIKit
import WebKit

struct BridgeError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

/// The live website, plus a bridge that lets it use the phone.
///
/// The page calls `plusNative.send(name, args)` (see src/lib/native.js) and gets a promise back.
/// The phone sends things the other way with `deliver` (a tapped Siri or Control Center action).
final class Web: NSObject {
    static let shared = Web()
    typealias Handler = @MainActor ([String: Any]) async throws -> Any?

    private var handlers: [String: Handler] = [:]
    private var scripts: [String] = []
    private var waiting: [[String: Any]] = []
    private var loaded = false
    private(set) var failed = false
    weak var controller: WebController?

    /// Adds something the page can ask for.
    func on(_ name: String, _ handler: @escaping Handler) { handlers[name] = handler }
    /// JavaScript to run before the page's own code.
    func inject(_ js: String) { scripts.append(js) }

    lazy var view: WKWebView = {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // Lets the site's service worker run, so the app still opens with no signal.
        config.limitsNavigationsToAppBoundDomains = true
        let content = config.userContentController
        content.addScriptMessageHandler(self, contentWorld: .page, name: "plus")
        for js in [Self.bridge] + scripts {
            content.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = AppConfig.background
        web.scrollView.backgroundColor = AppConfig.background
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        #if DEBUG
        web.isInspectable = true
        #endif
        return web
    }()

    func load() {
        failed = false
        view.load(URLRequest(url: AppConfig.url))
    }

    /// Goes to a page of the app: "/#train".
    @MainActor func open(path: String) {
        guard let hash = path.split(separator: "#", maxSplits: 1).dropFirst().first else { return }
        deliver(["type": "open", "hash": String(hash)])
    }

    /// Hands the page something that happened on the phone. Waits for the page if it's still loading.
    @MainActor func deliver(_ action: [String: Any]) {
        guard loaded else { waiting.append(action); return }
        if action["type"] as? String == "open", let hash = action["hash"] as? String {
            run("location.hash = \(Self.json([hash])).at(0)")
            return
        }
        run("(window.__plusActions = window.__plusActions || []).push(\(Self.json(action))); window.dispatchEvent(new Event('plus:action'))")
    }

    @MainActor func run(_ js: String) { view.evaluateJavaScript(js + "; null") { _, _ in } }

    static func json(_ value: Any) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: value), let s = String(data: data, encoding: .utf8) else { return "null" }
        return s
    }

    private static let bridge = """
    (() => {
      const post = (name, args) => window.webkit.messageHandlers.plus.postMessage({ name, args: args || {} });
      window.plusNative = Object.freeze({ app: '\(AppConfig.id)', version: 1, send: post });
      document.documentElement && document.documentElement.classList.add('plus-app');
      // Keeping the screen on.
      let locks = 0;
      const wakeLock = {
        request: async () => {
          locks++;
          await post('screen.awake', { on: true });
          const lock = new EventTarget();
          lock.type = 'screen';
          lock.released = false;
          lock.release = async () => {
            if (lock.released) return;
            lock.released = true;
            locks--;
            if (!locks) await post('screen.awake', { on: false });
            lock.dispatchEvent(new Event('release'));
          };
          return lock;
        },
      };
      try { Object.defineProperty(navigator, 'wakeLock', { value: wakeLock, configurable: true }); } catch (e) {}
    })();
    """
}

// MARK: - Messages from the page

extension Web: WKScriptMessageHandlerWithReply {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        // Only our own site, in the main page, gets to use the phone.
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == AppConfig.url.host,
              let body = message.body as? [String: Any], let name = body["name"] as? String else {
            replyHandler(nil, "Not allowed")
            return
        }
        let args = body["args"] as? [String: Any] ?? [:]
        Task { @MainActor in
            do {
                switch name {
                case "screen.awake":
                    UIApplication.shared.isIdleTimerDisabled = args["on"] as? Bool ?? false
                    replyHandler(nil, nil)
                case "haptic":
                    Haptics.play(args["kind"] as? String ?? "tick")
                    replyHandler(nil, nil)
                default:
                    guard let handler = self.handlers[name] else { throw BridgeError("This version of the app can’t do that yet.") }
                    replyHandler(try await handler(args), nil)
                }
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }
}

enum Haptics {
    @MainActor static func play(_ kind: String) {
        switch kind {
        case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
        case "big":
            let hit = UIImpactFeedbackGenerator(style: .heavy)
            hit.impactOccurred()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.09) { hit.impactOccurred() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { UINotificationFeedbackGenerator().notificationOccurred(.success) }
        default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }
}

// MARK: - Pages and links

extension Web: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        // Frames inside the page (bank sign-in, maps) are the page's business.
        if let frame = action.targetFrame, !frame.isMainFrame { return decisionHandler(.allow) }
        let ours = url.host == AppConfig.url.host || ["about", "blob", "data"].contains(url.scheme ?? "")
        if ours && action.targetFrame != nil { return decisionHandler(.allow) }
        if ["http", "https", "tel", "mailto", "maps"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { loaded = false }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        failed = false
        controller?.showOffline(false)
        let actions = waiting
        waiting = []
        actions.forEach(deliver)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        if code == NSURLErrorCancelled || code == 102 { return } // replaced by another page, or a link we sent elsewhere
        failed = true
        controller?.showOffline(true)
    }

    // iOS clears a page's memory after long stretches in the background: bring it back.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    func webView(_ webView: WKWebView, createWebViewWith config: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["http", "https"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
        ask(message, cancel: false) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        ask(message, cancel: true, completionHandler)
    }

    @MainActor private func ask(_ message: String, cancel: Bool, _ done: @escaping @MainActor (Bool) -> Void) {
        guard let controller, controller.presentedViewController == nil else { return done(false) }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        if cancel { alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in MainActor.assumeIsolated { done(false) } }) }
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in MainActor.assumeIsolated { done(true) } })
        controller.present(alert, animated: true)
    }
}

final class WebController: UIViewController {
    private let offline = UIStackView()
    private var themeWatch: NSKeyValueObservation?

    // Clock and battery: light over dark pages, dark over light ones.
    override var preferredStatusBarStyle: UIStatusBarStyle {
        var white: CGFloat = 0
        (Web.shared.view.themeColor ?? AppConfig.background).getWhite(&white, alpha: nil)
        return white > 0.6 ? .darkContent : .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = AppConfig.background
        let web = Web.shared
        web.controller = self
        web.view.frame = view.bounds
        web.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(web.view)

        let label = UILabel()
        label.text = "Can’t reach \(AppConfig.name)"
        label.textColor = .white
        label.font = .preferredFont(forTextStyle: .headline)
        var style = UIButton.Configuration.gray()
        style.title = "Try again"
        style.baseForegroundColor = .white
        let button = UIButton(configuration: style, primaryAction: UIAction { _ in
            self.showOffline(false)
            Web.shared.load()
        })
        offline.axis = .vertical
        offline.spacing = 16
        offline.alignment = .center
        offline.isHidden = true
        offline.addArrangedSubview(label)
        offline.addArrangedSubview(button)
        offline.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offline)
        NSLayoutConstraint.activate([
            offline.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            offline.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
        themeWatch = web.view.observe(\.themeColor) { [weak self] _, _ in
            MainActor.assumeIsolated { self?.setNeedsStatusBarAppearanceUpdate() }
        }
        web.load()
    }

    func showOffline(_ on: Bool) { offline.isHidden = !on }
}
