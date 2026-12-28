import AVFoundation
import CoreLocation
import CoreMotion
import Foundation
import HealthKit
import WatchKit

// Record on the Apple Watch (1.4.1; Steve, Dec 2026: "can my workouts
// initiated from Hound, show up on my watch?"). A walk, run, hike or ride
// started on the wrist is a real workout session: the watch's own heart
// rate, distance and GPS, saved to Health with its route when it finishes.
// The phone reads it from Health like any watch workout (iosProvider labels
// it "Hound on Apple Watch" by its bundle) and the server counts it then,
// so nothing here talks to Hound's server.
//
// Auto-pause follows the phone's rules (src/record/autoPause.ts: STOP_MS,
// MOVE_SPEED): about 8 s under the activity's moving speed pauses the
// session, the first moving fix resumes it. Change them together.
// The step counter decides too, as on the phone (src/record/stepMotion.ts:
// STEP_WINDOW_MS, STEP_MIN): 8 steps in the last 10 s is moving whatever the
// GPS says, so a walk indoors, under trees or between tall buildings isn't
// paused while you walk (Steve, Dec 2026, a Watch walk in his house). Not for
// rides (pedalling isn't steps).

enum RecordKind: String, CaseIterable, Identifiable {
  case walk, run, hike, ride
  var id: String { rawValue }

  var label: String {
    switch self {
    case .walk: return "Walk"
    case .run: return "Run"
    case .hike: return "Hike"
    case .ride: return "Ride"
    }
  }

  var icon: String {
    switch self {
    case .walk: return "figure.walk"
    case .run: return "figure.run"
    case .hike: return "figure.hiking"
    case .ride: return "figure.outdoor.cycle"
    }
  }

  var activity: HKWorkoutActivityType {
    switch self {
    case .walk: return .walking
    case .run: return .running
    case .hike: return .hiking
    case .ride: return .cycling
    }
  }

  /// Under this (m/s) is stopped. The phone's MOVE_SPEED.
  var moveSpeed: Double {
    switch self {
    case .walk: return 0.6
    case .run: return 0.8
    case .hike: return 0.6
    case .ride: return 0.9
    }
  }

  /// The phone's defaults: runs, walks and rides on, hikes off.
  var autoDefault: Bool { self != .hike }

  var distanceType: HKQuantityType? {
    HKQuantityType.quantityType(forIdentifier: self == .ride ? .distanceCycling : .distanceWalkingRunning)
  }
}

enum RecordState: Equatable {
  case idle, starting, recording, paused, saving, done
}

struct RecordSummary {
  var kind: RecordKind
  var movingSec: Double
  var elapsedSec: Double
  var meters: Double
  var autoCount: Int
  var autoSec: Double
  var saved: Bool
  var problem: String?
}

final class WorkoutRecorder: NSObject, ObservableObject {
  static let stopSec: Double = 8
  /// The phone's STEP_WINDOW_MS and STEP_MIN.
  static let stepWindowSec: Double = 10
  static let stepMin: Int = 8

  @Published var state: RecordState = .idle
  @Published var kind: RecordKind = .run
  @Published var meters: Double = 0
  @Published var heartRate: Double?
  @Published var autoOn = true
  @Published var autoPaused = false
  @Published var autoCount = 0
  @Published var lastSplit: String?
  @Published var summary: RecordSummary?
  @Published var problem: String?
  @Published var sounds: Bool = UserDefaults.standard.object(forKey: "hound.record.pings") as? Bool ?? true

  private let store = HealthReader.shared.store
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  private var routeBuilder: HKWorkoutRouteBuilder?
  private let location = CLLocationManager()
  private var startDate: Date?
  private var lastFix: CLLocation?
  private var lastMoveAt: Date?
  private var moved = false
  private var autoPausedAt: Date?
  private var autoSec: Double = 0
  private var splitsDone = 0
  private var lastSplitMoving: Double = 0
  private var timer: Timer?
  private let speech = AVSpeechSynthesizer()
  private let pedometer = CMPedometer()
  private var stepLog: [(at: Date, total: Int)] = []

  override init() {
    super.init()
    location.delegate = self
    location.desiredAccuracy = kCLLocationAccuracyBest
    location.activityType = .fitness
    location.distanceFilter = kCLDistanceFilterNone
  }

  // MARK: Units

  /// Miles where the phone's default is miles (src/units/distance.ts's
  /// MILE_REGIONS), else kilometres.
  static var usesMiles: Bool {
    let miles: Set<String> = ["US", "GB", "LR", "MM", "PR", "GU", "VI", "AS", "MP"]
    guard let r = Locale.current.region?.identifier else { return true }
    return miles.contains(r)
  }

  static var unitMeters: Double { usesMiles ? 1609.344 : 1000 }
  static var unitWord: String { usesMiles ? "mi" : "km" }

  // MARK: Prefs

  func autoPref(_ k: RecordKind) -> Bool {
    UserDefaults.standard.object(forKey: "hound.record.autoPause.\(k.rawValue)") as? Bool ?? k.autoDefault
  }

  func setAutoPref(_ k: RecordKind, _ on: Bool) {
    UserDefaults.standard.set(on, forKey: "hound.record.autoPause.\(k.rawValue)")
    objectWillChange.send()
  }

  func setSounds(_ on: Bool) {
    sounds = on
    UserDefaults.standard.set(on, forKey: "hound.record.pings")
  }

  // MARK: Time

  /// The clock: time recording, less pauses (the session's own pause and
  /// resume events), less a stop that's going on now.
  func movingSec(at date: Date = Date()) -> Double {
    guard let b = builder else { return 0 }
    return max(0, b.elapsedTime(at: date))
  }

  func elapsedSec(at date: Date = Date()) -> Double {
    guard let s = startDate else { return 0 }
    return max(0, date.timeIntervalSince(s))
  }

  // MARK: Start

  func start(_ k: RecordKind) {
    guard state == .idle || state == .done else { return }
    guard HKHealthStore.isHealthDataAvailable() else {
      problem = "Health isn't available on this watch."
      return
    }
    kind = k
    autoOn = autoPref(k)
    problem = nil
    summary = nil
    state = .starting
    Task { await self.begin() }
  }

  private func authTypes() -> (share: Set<HKSampleType>, read: Set<HKObjectType>) {
    var share = Set<HKSampleType>([HKObjectType.workoutType(), HKSeriesType.workoutRoute()])
    var read = Set<HKObjectType>([HKObjectType.workoutType(), HKSeriesType.workoutRoute()])
    let ids: [HKQuantityTypeIdentifier] = [.activeEnergyBurned, .basalEnergyBurned, .distanceWalkingRunning, .distanceCycling, .heartRate]
    for id in ids {
      if let t = HKQuantityType.quantityType(forIdentifier: id) {
        share.insert(t)
        read.insert(t)
      }
    }
    return (share, read)
  }

  private func begin() async {
    let types = authTypes()
    do {
      try await store.requestAuthorization(toShare: types.share, read: types.read)
    } catch {
      await MainActor.run {
        self.problem = "Hound needs Health to record."
        self.state = .idle
      }
      return
    }
    await MainActor.run { self.startSession() }
  }

  private func startSession() {
    let config = HKWorkoutConfiguration()
    config.activityType = kind.activity
    config.locationType = .outdoor
    do {
      let s = try HKWorkoutSession(healthStore: store, configuration: config)
      let b = s.associatedWorkoutBuilder()
      b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
      s.delegate = self
      b.delegate = self
      session = s
      builder = b
      routeBuilder = HKWorkoutRouteBuilder(healthStore: store, device: nil)
      let now = Date()
      startDate = now
      meters = 0
      heartRate = nil
      lastFix = nil
      lastMoveAt = nil
      moved = false
      autoPaused = false
      autoPausedAt = nil
      autoCount = 0
      autoSec = 0
      splitsDone = 0
      lastSplitMoving = 0
      lastSplit = nil
      s.startActivity(with: now)
      b.beginCollection(withStart: now) { _, _ in }
      if location.authorizationStatus == .notDetermined {
        location.requestWhenInUseAuthorization()
      }
      location.startUpdatingLocation()
      startSteps(from: now)
      timer?.invalidate()
      timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
      state = .recording
      WKInterfaceDevice.current().play(.start)
    } catch {
      problem = "Couldn't start the workout."
      state = .idle
    }
  }

  // MARK: Pause and resume

  func pause() {
    guard state == .recording else { return }
    if autoPaused {
      // Already stopped at a light: it becomes a pause by hand.
      endStop(at: Date())
    }
    session?.pause()
    state = .paused
    WKInterfaceDevice.current().play(.stop)
    say("\(kind.label) paused.")
  }

  func resume() {
    guard state == .paused else { return }
    session?.resume()
    lastMoveAt = Date()
    state = .recording
    WKInterfaceDevice.current().play(.start)
    say("\(kind.label) resumed.")
  }

  func setAuto(_ on: Bool) {
    autoOn = on
    if !on, autoPaused {
      endStop(at: Date())
      session?.resume()
    }
  }

  private func startStop(at date: Date) {
    autoPaused = true
    autoPausedAt = date
    autoCount += 1
    session?.pause()
    if sounds { WKInterfaceDevice.current().play(.stop) }
    say("\(kind.label) paused.")
  }

  private func endStop(at date: Date) {
    if let at = autoPausedAt { autoSec += max(0, date.timeIntervalSince(at)) }
    autoPaused = false
    autoPausedAt = nil
  }

  private func tick() {
    guard state == .recording, autoOn, moved, !autoPaused, let last = lastMoveAt else { return }
    if Date().timeIntervalSince(last) >= Self.stopSec {
      startStop(at: Date())
    }
  }

  // MARK: Finish

  func finish() {
    guard state == .recording || state == .paused else { return }
    let end = Date()
    if autoPaused { endStop(at: end) }
    timer?.invalidate()
    timer = nil
    location.stopUpdatingLocation()
    stopSteps()
    state = .saving
    let moving = movingSec(at: end)
    let elapsed = elapsedSec(at: end)
    let k = kind
    let m = meters
    let stops = autoCount
    let stopped = autoSec
    guard let b = builder, let s = session else {
      state = .idle
      return
    }
    s.end()
    b.addMetadata([
      HKMetadataKeyIndoorWorkout: false,
      "HoundRecordedOn": "watch",
      "HoundAutoPause": autoOn ? 1 : 0,
      "HoundAutoPauses": stops,
      "HoundAutoPausedSeconds": Int(stopped.rounded()),
    ]) { _, _ in }
    b.endCollection(withEnd: end) { [weak self] _, _ in
      b.finishWorkout { workout, error in
        let done: (Bool, String?) -> Void = { saved, why in
          DispatchQueue.main.async {
            self?.summary = RecordSummary(kind: k, movingSec: moving, elapsedSec: elapsed, meters: m,
                                          autoCount: stops, autoSec: stopped, saved: saved, problem: why)
            self?.state = .done
            self?.session = nil
            self?.builder = nil
            self?.routeBuilder = nil
            WKInterfaceDevice.current().play(.success)
          }
        }
        guard let workout = workout else {
          done(false, error == nil ? "Health didn't save it." : "Health didn't save it: \(error!.localizedDescription)")
          return
        }
        if let rb = self?.routeBuilder {
          rb.finishRoute(with: workout, metadata: nil) { _, _ in done(true, nil) }
        } else {
          done(true, nil)
        }
      }
    }
  }

  /// Throw it away: nothing goes to Health.
  func discard() {
    stopSteps()
    timer?.invalidate()
    timer = nil
    location.stopUpdatingLocation()
    session?.end()
    builder?.discardWorkout()
    routeBuilder?.discard()
    session = nil
    builder = nil
    routeBuilder = nil
    state = .idle
  }

  func reset() {
    summary = nil
    state = .idle
  }

  // MARK: Splits

  private func checkSplit() {
    let unit = Self.unitMeters
    let n = Int(meters / unit)
    guard n > splitsDone else { return }
    splitsDone = n
    let moving = movingSec()
    let last = moving - lastSplitMoving
    lastSplitMoving = moving
    let avg = moving / Double(n)
    let word = Self.usesMiles ? "Mile" : "Kilometre"
    lastSplit = "\(word) \(n) · \(Self.clock(last)) · avg \(Self.clock(avg))"
    if sounds {
      WKInterfaceDevice.current().play(.notification)
    }
    say("\(word) \(n). Last \(word.lowercased()), \(Self.spoken(last)). Average, \(Self.spoken(avg)).")
  }

  // MARK: Speech

  private func say(_ line: String) {
    guard sounds else { return }
    // The synthesizer runs its own audio session (it ducks what's playing),
    // so the watch needs no session of its own for a short line.
    speech.usesApplicationAudioSession = false
    if speech.isSpeaking { speech.stopSpeaking(at: .word) }
    speech.speak(AVSpeechUtterance(string: line))
  }

  // MARK: Formatting

  static func clock(_ sec: Double) -> String {
    let s = Int(max(0, sec).rounded())
    let h = s / 3600
    let m = (s % 3600) / 60
    let r = s % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, r) : String(format: "%d:%02d", m, r)
  }

  /// "9 42" for 9:42, as the phone's spoken splits say it.
  static func spoken(_ sec: Double) -> String {
    let s = Int(max(0, sec).rounded())
    let m = s / 60
    let r = s % 60
    return r == 0 ? "\(m) minutes" : String(format: "%d %02d", m, r)
  }

  /// Pace a mile or kilometre over the moving time, "9:42".
  static func pace(movingSec: Double, meters: Double) -> String {
    guard meters > 30, movingSec > 0 else { return "–" }
    return clock(movingSec / (meters / unitMeters))
  }

  static func distance(_ meters: Double) -> String {
    String(format: "%.2f", meters / unitMeters)
  }
}

// MARK: - Health session

extension WorkoutRecorder: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
                      from fromState: HKWorkoutSessionState, date: Date) {}

  func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    DispatchQueue.main.async { self.problem = "The workout stopped: \(error.localizedDescription)" }
  }

  func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}

  func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
    var hr: Double?
    var dist: Double?
    for type in collectedTypes {
      guard let q = type as? HKQuantityType, let stats = workoutBuilder.statistics(for: q) else { continue }
      if q == HKQuantityType.quantityType(forIdentifier: .heartRate) {
        hr = stats.mostRecentQuantity()?.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
      } else if q == kind.distanceType {
        dist = stats.sumQuantity()?.doubleValue(for: .meter())
      }
    }
    DispatchQueue.main.async {
      if let hr = hr { self.heartRate = hr }
      if let d = dist, d >= self.meters {
        self.meters = d
        self.checkSplit()
      }
    }
  }
}

// MARK: - Steps

extension WorkoutRecorder {
  fileprivate func startSteps(from start: Date) {
    stepLog = []
    guard kind != .ride, CMPedometer.isStepCountingAvailable() else { return }
    pedometer.startUpdates(from: start) { [weak self] data, _ in
      guard let data = data else { return }
      let at = data.endDate
      let total = data.numberOfSteps.intValue
      DispatchQueue.main.async { self?.takeSteps(at: at, total: total) }
    }
  }

  fileprivate func stopSteps() {
    pedometer.stopUpdates()
    stepLog = []
  }

  private func takeSteps(at: Date, total: Int) {
    guard state == .recording else { return }
    stepLog.append((at, total))
    // A minute is plenty to look back 10 s.
    while stepLog.count > 1, at.timeIntervalSince(stepLog[0].at) > 60 { stepLog.removeFirst() }
    // Steps since the last reading at least 10 s before this one (or the
    // oldest kept), scaled to 10 s when the readings are further apart.
    guard let base = stepLog.last(where: { at.timeIntervalSince($0.at) >= Self.stepWindowSec }) ?? stepLog.first,
          at.timeIntervalSince(base.at) > 0 else { return }
    let span = at.timeIntervalSince(base.at)
    let steps = Double(total - base.total) * min(1, Self.stepWindowSec / span)
    guard steps >= Double(Self.stepMin) else { return }
    moved = true
    lastMoveAt = at
    if autoPaused {
      endStop(at: at)
      session?.resume()
      if sounds { WKInterfaceDevice.current().play(.start) }
      say("\(kind.label) resumed.")
    }
  }
}

// MARK: - GPS

extension WorkoutRecorder: CLLocationManagerDelegate {
  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    let good = locations.filter { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy <= 35 }
    guard !good.isEmpty else { return }
    DispatchQueue.main.async { self.take(good) }
  }

  private func take(_ fixes: [CLLocation]) {
    guard state == .recording else { return }
    if !autoPaused {
      routeBuilder?.insertRouteData(fixes) { _, _ in }
    }
    for fix in fixes {
      let speed: Double
      if fix.speed >= 0 {
        speed = fix.speed
      } else if let prev = lastFix, fix.timestamp > prev.timestamp {
        speed = fix.distance(from: prev) / fix.timestamp.timeIntervalSince(prev.timestamp)
      } else {
        speed = 0
      }
      lastFix = fix
      if speed >= kind.moveSpeed {
        // A wait before the first step isn't a stop.
        moved = true
        lastMoveAt = fix.timestamp
        if autoPaused {
          endStop(at: fix.timestamp)
          session?.resume()
          if sounds { WKInterfaceDevice.current().play(.start) }
          say("\(kind.label) resumed.")
        }
      }
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
