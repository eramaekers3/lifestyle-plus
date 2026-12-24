import CoreLocation
import UIKit

/// The phone's location, handed to the page through the usual `navigator.geolocation`, so the
/// site needs no changes and iOS only asks once.
final class Location: NSObject, CLLocationManagerDelegate {
    static let shared = Location()
    let manager = CLLocationManager()
    /// Called with every fix.
    var onFix: ((CLLocation) -> Void)?
    /// Stay on when the app is in the background (a drive).
    var background = false { didSet { apply() } }
    private var watching = false

    func install(on web: Web) {
        manager.delegate = self
        web.inject(Self.script)
        web.on("geo.watch") { _ in
            self.watching = true
            self.apply()
            if let last = self.manager.location, -last.timestamp.timeIntervalSinceNow < 10 { self.send(last) }
            return nil
        }
        web.on("geo.stop") { _ in
            self.watching = false
            self.apply()
            return nil
        }
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in self.apply(inBackground: true) }
        NotificationCenter.default.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { _ in self.apply(inBackground: false) }
    }

    private func apply(inBackground: Bool = UIApplication.shared.applicationState == .background) {
        if watching || background, manager.authorizationStatus == .notDetermined { return manager.requestWhenInUseAuthorization() }
        if Self.canRunInBackground {
            manager.allowsBackgroundLocationUpdates = background
            manager.pausesLocationUpdatesAutomatically = false
            manager.showsBackgroundLocationIndicator = background
        }
        manager.activityType = background ? .automotiveNavigation : .other
        manager.desiredAccuracy = background ? kCLLocationAccuracyBestForNavigation : kCLLocationAccuracyBest
        if background || (watching && !inBackground) {
            manager.startUpdatingLocation()
        } else {
            manager.stopUpdatingLocation()
        }
    }

    private static let canRunInBackground = (Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []).contains("location")

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .denied, .restricted: MainActor.assumeIsolated { Web.shared.run("window.__plusGeo && window.__plusGeo(null)") }
        case .notDetermined: break
        default: apply()
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let fix = locations.last, fix.horizontalAccuracy >= 0 else { return }
        onFix?(fix)
        if watching, UIApplication.shared.applicationState != .background { send(fix) }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}

    private func send(_ fix: CLLocation) {
        var p: [String: Any] = [
            "latitude": fix.coordinate.latitude, "longitude": fix.coordinate.longitude, "accuracy": fix.horizontalAccuracy,
            "altitude": fix.altitude, "t": fix.timestamp.timeIntervalSince1970 * 1000,
        ]
        if fix.speed >= 0 { p["speed"] = fix.speed }
        if fix.course >= 0 { p["heading"] = fix.course }
        MainActor.assumeIsolated { Web.shared.run("window.__plusGeo && window.__plusGeo(\(Web.json(p)))") }
    }

    private static let script = """
    (() => {
      const watchers = new Map();
      let next = 1, last = null;
      const post = (name) => window.webkit.messageHandlers.plus.postMessage({ name, args: {} }).catch(() => {});
      const stopIfDone = () => { if (!watchers.size) post('geo.stop'); };
      const add = (ok, err, once, wait) => {
        const id = next++;
        const w = { ok, err, once };
        if (wait > 0 && wait !== Infinity && once) w.timer = setTimeout(() => {
          watchers.delete(id); stopIfDone();
          err && err({ code: 3, message: 'Timed out', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
        }, wait);
        watchers.set(id, w);
        post('geo.watch');
        return id;
      };
      window.__plusGeo = (p) => {
        const list = [...watchers];
        if (!p) {
          list.forEach(([id, w]) => { clearTimeout(w.timer); if (w.once) watchers.delete(id); w.err && w.err({ code: 1, message: 'Location is off for this app', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }); });
          return;
        }
        last = { timestamp: p.t, coords: { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy, altitude: p.altitude ?? null, altitudeAccuracy: null, speed: p.speed ?? null, heading: p.heading ?? null } };
        list.forEach(([id, w]) => { if (w.once) { clearTimeout(w.timer); watchers.delete(id); } w.ok(last); });
        stopIfDone();
      };
      const geo = {
        getCurrentPosition: (ok, err, o = {}) => {
          if (last && Date.now() - last.timestamp <= (o.maximumAge || 0)) return setTimeout(() => ok(last));
          add(ok, err, true, o.timeout);
        },
        watchPosition: (ok, err, o = {}) => add(ok, err, false, o.timeout),
        clearWatch: (id) => { if (watchers.delete(id)) stopIfDone(); },
      };
      Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
    })();
    """
}
