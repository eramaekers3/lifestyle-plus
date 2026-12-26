import Security
import SwiftUI
#if os(iOS)
import ActivityKit
import WidgetKit
#endif

/// The look you picked in the app (Customize), as the page describes it (src/lib/theme.js).
/// Widgets, Lock Screen cards and the watch are all drawn from this. The same file is in every app.
struct Theme: Codable, Hashable {
    /// mist, glow or classic
    var look = "mist"
    /// light, dark or auto (whatever the iPhone is set to)
    var mode = "auto"
    var accent = Bundle.main.bundleIdentifier?.contains("mapsplus") == true ? "#3d8bff" : "#ff8f7a"
    /// The heading font's id.
    var font = "geist"
    /// round, soft or tight
    var corners = "round"
    /// off, soft or strong: the color behind the page.
    var backdrop = "soft"
    /// Colors only some apps have, like maps+'s Home and Work.
    var more: [String: String]?

    private static let query: [CFString: Any] = {
        var q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "plus-theme", kSecAttrAccount: "theme"]
        // Without a signature (a simulator) there's no shared space.
        if let group = Bundle.main.object(forInfoDictionaryKey: "KeychainGroup") as? String, !group.hasPrefix(".") { q[kSecAttrAccessGroup] = group }
        return q
    }()
    /// The last one the page sent, where the widgets can read it too.
    static var saved: Theme {
        var q = query
        q[kSecReturnData] = true
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return Theme() }
        return Theme(data) ?? Theme()
    }
    func save() {
        guard let data else { return }
        if SecItemUpdate(Self.query as CFDictionary, [kSecValueData: data] as CFDictionary) == errSecItemNotFound {
            var q = Self.query
            q[kSecValueData] = data
            q[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(q as CFDictionary, nil)
        }
    }

    var data: Data? { try? JSONEncoder().encode(self) }
    init() {}
    init?(_ data: Data) {
        guard let t = try? JSONDecoder().decode(Theme.self, from: data) else { return nil }
        self = t
    }
}

/// A color you can do math on.
struct RGB: Hashable {
    var r: Double, g: Double, b: Double
    init(_ r: Double, _ g: Double, _ b: Double) { self.r = r; self.g = g; self.b = b }
    init(_ hex: Int) { self.init(Double(hex >> 16 & 255) / 255, Double(hex >> 8 & 255) / 255, Double(hex & 255) / 255) }
    /// "#7fdca0"
    init?(_ hex: String?) {
        guard let hex, hex.count == 7, let n = Int(hex.dropFirst(), radix: 16) else { return nil }
        self.init(n)
    }
    var color: Color { Color(red: r, green: g, blue: b) }
    func times(_ k: Double) -> RGB { RGB(r * k, g * k, b * k) }
    /// This much of this color, the rest of the other.
    func mix(_ part: Double, _ other: RGB) -> RGB { RGB(r * part + other.r * (1 - part), g * part + other.g * (1 - part), b * part + other.b * (1 - part)) }
    var luminance: Double {
        func line(_ v: Double) -> Double { v <= 0.03928 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        return 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b)
    }
    /// The same hue, darkened until it's easy to read on a light page.
    var readable: RGB {
        var c = self
        for _ in 0..<30 where 1.05 / (c.luminance + 0.05) < 5.6 { c = c.times(0.93) }
        return c
    }
    /// Text on top of it.
    var inkOn: RGB { luminance > 0.4 ? times(0.17) : RGB(0xffffff) }
}

/// A theme worked out for light or dark: the numbers in src/looks.css (and styles.css for Classic).
struct Paint {
    let theme: Theme
    let dark: Bool
    let accent: RGB
    let bg: RGB, surface: RGB, raised: RGB, ink: RGB, muted: RGB, h1: RGB, h2: RGB
    /// How strongly the color behind the page shows.
    let haze: Double
    private let cardFill: (RGB, Double), edgeFill: (RGB, Double)

    private static let pup = Bundle.main.bundleIdentifier?.contains("pupplus") == true
    private static let paper = ["pupplus", "mapsplus"].contains { Bundle.main.bundleIdentifier?.contains($0) == true }

    /// `deep` is lifestyle+'s deep work mode, which has its own colors in every look.
    init(_ t: Theme, dark: Bool, deep: Bool = false) {
        theme = t
        self.dark = dark || deep
        let white = RGB(0xffffff), a = RGB(t.accent) ?? RGB(0xff8f7a)
        if deep {
            accent = RGB(0x9aa6ff); bg = RGB(0x121318); surface = RGB(0x1a1b23); raised = RGB(0x242632); ink = RGB(0xf2f1ed); muted = RGB(0x9b9fb4)
            h1 = RGB(0x7884ff); h2 = RGB(0x121318); haze = 0.3
            cardFill = (RGB(0x1a1b23), 1); edgeFill = (RGB(0x313446), 1)
            return
        }
        accent = a
        haze = t.look == "classic" || t.backdrop == "off" ? 0 : t.backdrop == "strong" ? 1 : Self.pup ? 0.8 : 0.6
        switch (t.look, dark) {
        case ("glow", true):
            bg = RGB(Self.pup ? 0x120f0d : 0x171513); surface = RGB(0x27231f); raised = RGB(0x3a3531); ink = RGB(0xf3f3f0); muted = RGB(0xb3b6b9)
            h1 = a.mix(Self.pup ? 0.62 : 0.46, bg); h2 = RGB(Self.pup ? 0x23486a : 0x22384a)
            cardFill = (RGB(0x2c2825), 0.82); edgeFill = (white, Self.pup ? 0.06 : 0.08)
        case ("glow", false):
            bg = RGB(0xf7f7f5); surface = RGB(0xfffefc); raised = RGB(0xf1f0ec); ink = RGB(0x15181c); muted = RGB(0x565b61)
            h1 = a.mix(0.62, white); h2 = RGB(0xcfe6f5)
            cardFill = (white, 0.86); edgeFill = (white, 1)
        case ("classic", true):
            bg = RGB(Self.paper ? 0x1f1f1d : 0x262624); surface = RGB(Self.paper ? 0x2b2b29 : 0x30302e); raised = RGB(Self.paper ? 0x383835 : 0x3c3c39); ink = RGB(0xf2f1ed); muted = RGB(0xb6b4ad)
            h1 = bg; h2 = bg
            cardFill = (surface, 1); edgeFill = (RGB(0x4b4b47), 1)
        case ("classic", false):
            bg = RGB(0xf6f1ea); surface = RGB(0xfffdf9); raised = RGB(0xefe8de); ink = RGB(0x2a2622); muted = RGB(0x6f675e)
            h1 = bg; h2 = bg
            cardFill = (surface, 1); edgeFill = (RGB(0xe0d6c8), 1)
        case (_, true):
            bg = RGB(Self.pup ? 0x171c1c : 0x1b1f20); surface = RGB(0x262b2c); raised = RGB(0x353b3c); ink = RGB(0xf3f3f0); muted = RGB(0xb3b6b9)
            h1 = RGB(Self.pup ? 0x2c7350 : 0x2d5a41); h2 = RGB(Self.pup ? 0x7a4a2c : 0x5a4030)
            cardFill = (white, 0.065); edgeFill = (white, Self.pup ? 0.07 : 0.12)
        default:
            bg = RGB(0xe6e8e7); surface = RGB(0xf4f5f4); raised = white; ink = RGB(0x15181c); muted = RGB(0x565b61)
            h1 = RGB(0xb5dfba); h2 = RGB(0xf3d3b8)
            cardFill = (white, 0.54); edgeFill = (white, 0.9)
        }
    }

    var card: Color { cardFill.0.color.opacity(cardFill.1) }
    var edge: Color { edgeFill.0.color.opacity(edgeFill.1) }
    /// Buttons: a step up from a card.
    var button: Color { theme.look == "mist" && dark ? .white.opacity(0.13) : raised.color }
    /// The empty part of a bar.
    var track: Color { dark ? .white.opacity(0.13) : RGB(0x14181e).color.opacity(0.1) }
    /// A color as words or a thin icon on the page.
    func word(_ c: RGB) -> Color { (dark ? c : c.readable).color }
    var tint: Color { accent.color }
    var tintWord: Color { word(accent) }
    var onTint: Color { accent.inkOn.color }
    func extra(_ name: String, _ other: RGB) -> RGB { RGB(theme.more?[name]) ?? other }

    /// Corners, from how round they are in "Round".
    func corner(_ round: CGFloat) -> CGFloat { theme.corners == "tight" ? round * 0.42 : theme.corners == "soft" ? round * 0.7 : round }
    /// Buttons are pills in "Round".
    var pill: AnyShape { theme.corners == "round" ? AnyShape(Capsule()) : AnyShape(RoundedRectangle(cornerRadius: theme.corners == "tight" ? 8 : 14, style: .continuous)) }

    /// Your heading font, for titles and big numbers.
    func title(_ size: CGFloat) -> Font {
        let f = Self.face(theme.font)
        return .custom(f.name, fixedSize: size * f.scale)
    }
    /// The same with every digit as wide as the next, for timers.
    func clock(_ size: CGFloat) -> Font {
        let f = Self.face(theme.font)
        return f.own ? .custom(f.name + "T", fixedSize: size * f.scale) : title(size).monospacedDigit()
    }
    /// Everything else. `strong` is semibold.
    func body(_ size: CGFloat, strong: Bool = false) -> Font { .custom((theme.look == "classic" ? "PlusFigtree" : "PlusGeist") + (strong ? "600" : "500"), fixedSize: size) }

    private static func face(_ id: String) -> (name: String, scale: CGFloat, own: Bool) {
        switch id {
        case "bricolage": ("PlusBricolageGrotesque800", 1, false)
        case "fraunces": ("PlusFraunces700", 1, true)
        case "syne": ("PlusSyne800", 0.86, false)
        case "unbounded": ("PlusUnbounded700", 0.78, false)
        case "instrument": ("PlusInstrumentSerif400", 1.18, true)
        case "outfit": ("PlusOutfit800", 1, false)
        default: ("PlusGeist500", 1, false)
        }
    }
}

private struct PaintKey: EnvironmentKey { static let defaultValue = Paint(Theme(), dark: true) }
extension EnvironmentValues {
    var paint: Paint {
        get { self[PaintKey.self] }
        set { self[PaintKey.self] = newValue }
    }
}

/// Which surface it's for: the Dynamic Island and the watch are always dark.
enum Place { case page, dark, deep }

private struct Themed: ViewModifier {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.isLuminanceReduced) private var dimmed
    let theme: Theme
    let place: Place
    func body(content: Content) -> some View {
        let p = resolve(theme, place, scheme, dimmed)
        content
            .foregroundStyle(p.ink.color)
            .environment(\.paint, p)
            .environment(\.colorScheme, p.dark ? .dark : .light)
    }
}

/// A light card turns dark while the screen is dimmed (Always On).
private func resolve(_ t: Theme, _ place: Place, _ scheme: ColorScheme, _ dimmed: Bool) -> Paint {
    Paint(t, dark: place != .page || dimmed || t.mode == "dark" || (t.mode != "light" && scheme == .dark), deep: place == .deep)
}

extension View {
    /// Everything inside is drawn in this look.
    func themed(_ theme: Theme, _ place: Place = .page) -> some View { modifier(Themed(theme: theme, place: place)) }
}

/// The page itself: its ground, with the look's soft colors coming in from the sides.
struct Backdrop: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.isLuminanceReduced) private var dimmed
    let theme: Theme
    var place = Place.page

    var body: some View {
        let p = resolve(theme, place, scheme, dimmed)
        GeometryReader { box in
            let w = box.size.width, h = box.size.height, far = max(w, h)
            ZStack {
                p.bg.color
                if p.haze > 0 {
                    Group {
                        if place == .deep || theme.look == "glow" {
                            glow(p.h1, UnitPoint(x: 0.5, y: place == .deep ? -0.1 : 0.3), far * 0.8)
                            glow(p.h2, UnitPoint(x: 1.1, y: 0.05), far * 0.75)
                        } else {
                            glow(p.h1, UnitPoint(x: -0.06, y: 0.12), far * 0.95)
                            glow(p.h2, UnitPoint(x: 1.08, y: 0.8), far * 0.95)
                        }
                    }
                    .opacity(p.haze)
                }
            }
        }
    }
    private func glow(_ c: RGB, _ at: UnitPoint, _ size: CGFloat) -> some View {
        // The same soft fall-off as the page's.
        let steps: [(Double, Double)] = [(0.82, 0), (0.672, 0.16), (0.508, 0.31), (0.353, 0.45), (0.221, 0.58), (0.115, 0.71), (0.049, 0.83), (0.012, 0.93), (0, 1)]
        return RadialGradient(stops: steps.map { .init(color: c.color.opacity($0.0), location: $0.1) }, center: at, startRadius: 0, endRadius: size)
    }
}

/// A card on the page.
private struct CardBack: ViewModifier {
    @Environment(\.paint) private var paint
    let corner: CGFloat
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: paint.corner(corner), style: .continuous)
        content.background(paint.card, in: shape).overlay(shape.strokeBorder(paint.edge, lineWidth: 1))
    }
}
extension View {
    func carded(_ corner: CGFloat = 18) -> some View { modifier(CardBack(corner: corner)) }
}

/// A button on a card: a pill, filled with your color when it's the main one.
struct PillButton: ButtonStyle {
    var main = false
    /// Instead of your color.
    var fill: RGB?
    var height: CGFloat = 44
    var size: CGFloat = 16
    func makeBody(configuration: Configuration) -> some View { PillFace(style: self, configuration: configuration) }
}
private struct PillFace: View {
    @Environment(\.paint) private var paint
    let style: PillButton
    let configuration: ButtonStyleConfiguration
    var body: some View {
        let on = style.fill ?? (style.main ? paint.accent : nil)
        configuration.label
            .font(paint.body(style.size, strong: true))
            .lineLimit(1)
            .minimumScaleFactor(0.75)
            .frame(maxWidth: .infinity, minHeight: style.height)
            .foregroundStyle(on?.inkOn.color ?? paint.ink.color)
            .background(on?.color ?? paint.button, in: paint.pill)
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

#if os(iOS)
/// Behind a Lock Screen card.
private struct LiveBackground: ViewModifier {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.isLuminanceReduced) private var dimmed
    let theme: Theme
    let place: Place
    func body(content: Content) -> some View {
        let p = resolve(theme, place, scheme, dimmed)
        content
            .background { Backdrop(theme: theme, place: place) }
            .activityBackgroundTint(p.bg.color)
            .activitySystemActionForegroundColor(p.ink.color)
    }
}
extension View {
    func liveBackground(_ theme: Theme, _ place: Place = .page) -> some View { modifier(LiveBackground(theme: theme, place: place)) }
}
#endif
