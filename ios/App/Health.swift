import Foundation
import HealthKit
import UIKit

/// Reads steps, weight, sleep and workouts from Apple Health and sends them to lifestyle+ in the
/// same format the iPhone Shortcut uses (api/_health-core.js), so the numbers land in the same place.
enum Health {
    private static let store = HKHealthStore()
    private static let onKey = "health.on", sentKey = "health.sentAt"
    private static let steps = HKQuantityType(.stepCount), weight = HKQuantityType(.bodyMass), sleep = HKCategoryType(.sleepAnalysis)
    private static var types: [HKSampleType] { [steps, weight, sleep, HKObjectType.workoutType()] }
    private static let days = 8
    @MainActor private static var running = false

    private static var on: Bool {
        get { UserDefaults.standard.bool(forKey: onKey) }
        set { UserDefaults.standard.set(newValue, forKey: onKey) }
    }
    private static var sentAt: Date? {
        get { UserDefaults.standard.object(forKey: sentKey) as? Date }
        set { UserDefaults.standard.set(newValue, forKey: sentKey) }
    }

    @MainActor static func install(on web: Web) {
        web.on("health.state") { _ in state() }
        web.on("health.connect") { _ in
            guard HKHealthStore.isHealthDataAvailable() else { throw BridgeError("Apple Health isn’t available here.") }
            try await store.requestAuthorization(toShare: [], read: Set(types))
            on = true
            watch()
            try await send()
            return state()
        }
        web.on("health.sync") { _ in try await send(); return state() }
        web.on("health.off") { _ in
            on = false
            try? await store.disableAllBackgroundDelivery()
            return state()
        }
        if on { watch() }
    }

    private static func state() -> [String: Any] {
        ["on": on, "at": sentAt.map { $0.timeIntervalSince1970 * 1000 } ?? NSNull()]
    }

    /// New sleep, a weigh-in or a workout wakes the app for a moment to send it. iOS decides how soon.
    private static var watching = false
    private static func watch() {
        guard !watching else { return }
        watching = true
        for type in types {
            store.execute(HKObserverQuery(sampleType: type, predicate: nil) { _, done, error in
                guard error == nil else { return done() }
                Task {
                    await syncIfDue()
                    done()
                }
            })
            store.enableBackgroundDelivery(for: type, frequency: type == steps ? .hourly : .immediate) { _, _ in }
        }
    }

    @MainActor static func syncIfDue() async {
        guard on, PhoneKey.value != nil, sentAt.map({ -$0.timeIntervalSinceNow > 300 }) ?? true else { return }
        try? await send()
    }

    @MainActor private static func send() async throws {
        guard !running else { return }
        running = true
        defer { running = false }
        let lines = try await read()
        guard !lines.isEmpty else { return }
        _ = try await PhoneKey.post("api/health", ["lines": lines.joined(separator: "\n")])
        sentAt = Date()
    }

    private static func read() async throws -> [String] {
        let calendar = Calendar.current
        let from = calendar.date(byAdding: .day, value: -days, to: calendar.startOfDay(for: Date()))!
        let recent = HKQuery.predicateForSamples(withStart: from, end: nil)
        var lines: [String] = []

        // Day totals from Health itself, so iPhone and Watch steps aren't counted twice.
        let totals = HKStatisticsCollectionQueryDescriptor(predicate: .quantitySample(type: steps, predicate: recent), options: .cumulativeSum, anchorDate: from, intervalComponents: DateComponents(day: 1))
        try await totals.result(for: store).enumerateStatistics(from: from, to: Date()) { day, _ in
            if let n = day.sumQuantity()?.doubleValue(for: .count()), n > 0 { lines.append("steps|\(iso(day.startDate))|\(iso(day.endDate))|\(Int(n.rounded()))|count") }
        }
        let weights = HKSampleQueryDescriptor(predicates: [.quantitySample(type: weight, predicate: recent)], sortDescriptors: [SortDescriptor(\.startDate)])
        for w in try await weights.result(for: store) {
            lines.append("weight|\(iso(w.startDate))|\(iso(w.endDate))|\(String(format: "%.1f", w.quantity.doubleValue(for: .pound())))|lb")
        }
        let nights = HKSampleQueryDescriptor(predicates: [.categorySample(type: sleep, predicate: recent)], sortDescriptors: [SortDescriptor(\.startDate)])
        for s in try await nights.result(for: store) {
            guard let stage = stage(s.value) else { continue }
            lines.append("sleep|\(iso(s.startDate))|\(iso(s.endDate))|\(stage)|")
        }
        let workouts = HKSampleQueryDescriptor(predicates: [.workout(recent)], sortDescriptors: [SortDescriptor(\.startDate)])
        for w in try await workouts.result(for: store) {
            // fit+ workouts already reach lifestyle+ on their own.
            if w.sourceRevision.source.bundleIdentifier.hasPrefix("com.eramaekers.fitplus") { continue } // from the phone or the watch
            lines.append("workout|\(iso(w.startDate))|\(iso(w.endDate))|\(name(w.workoutActivityType))|")
        }
        return lines
    }

    private static let format: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        f.timeZone = .autoupdatingCurrent
        return f
    }()
    private static func iso(_ d: Date) -> String { format.string(from: d) }

    private static func stage(_ value: Int) -> String? {
        switch HKCategoryValueSleepAnalysis(rawValue: value) {
        case .inBed: "In Bed"
        case .awake: "Awake"
        case .asleepCore: "Core"
        case .asleepDeep: "Deep"
        case .asleepREM: "REM"
        case .asleepUnspecified: "Asleep"
        default: nil
        }
    }

    private static func name(_ t: HKWorkoutActivityType) -> String {
        switch t {
        case .traditionalStrengthTraining: "Traditional Strength Training"
        case .functionalStrengthTraining: "Functional Strength Training"
        case .coreTraining: "Core Training"
        case .highIntensityIntervalTraining: "High Intensity Interval Training"
        case .basketball: "Basketball"
        case .running: "Running"
        case .walking: "Walking"
        case .hiking: "Hiking"
        case .cycling: "Cycling"
        case .swimming: "Swimming"
        case .rowing: "Rowing"
        case .elliptical: "Elliptical"
        case .stairClimbing, .stairs: "Stair Climbing"
        case .yoga: "Yoga"
        case .pilates: "Pilates"
        case .flexibility: "Flexibility"
        case .cooldown: "Cooldown"
        case .jumpRope: "Jump Rope"
        case .soccer: "Soccer"
        case .tennis: "Tennis"
        case .pickleball: "Pickleball"
        case .volleyball: "Volleyball"
        case .golf: "Golf"
        case .mixedCardio: "Mixed Cardio"
        default: "Workout"
        }
    }
}
