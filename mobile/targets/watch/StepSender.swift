import Foundation

// The watch sends the steps it reads to Hound (1.4.1, 0478's watch_steps).
// A watch on the wrist can read Health while the iPhone is locked, which
// the phone can't, so Apple Watch wearers' steps reach the boards between
// unlocks. The server only ever raises a day, never lowers it.
//
// Sent from the watch app's refresh and from the complications' timeline
// (about every 15 minutes while Hound is on the watch face). A copy of this
// file is in targets/watch-widget (each target only builds its own
// folder); keep the two the same.
enum StepSender {
  // The watch's id and secret, in the App Group so the complications can
  // send too (the watch app moves them there from its own defaults).
  static let deviceKey = "houndWatchDevice"
  static let secretKey = "houndWatchSecret"
  private static let lastKey = "houndWatchStepsSent"

  static var group: UserDefaults? { UserDefaults(suiteName: HoundSnapshot.groupId) }

  // Not more than every 10 minutes, and only when the count went up.
  static func send(steps: Double) async {
    guard steps >= 1,
          let defaults = group,
          let device = defaults.string(forKey: deviceKey),
          let secret = defaults.string(forKey: secretKey),
          let url = URL(string: "\(HoundConfig.apiURL)/rest/v1/rpc/watch_steps") else { return }
    let day = stepDayKey()
    let count = Int(steps)
    if let last = defaults.dictionary(forKey: lastKey),
       last["day"] as? String == day,
       let sent = last["steps"] as? Int,
       let at = last["at"] as? Double {
      if count <= sent { return }
      if Date().timeIntervalSince1970 - at < 600 { return }
    }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue(HoundConfig.apiKey, forHTTPHeaderField: "apikey")
    request.timeoutInterval = 10
    request.httpBody = try? JSONSerialization.data(withJSONObject: [
      "p_device": device, "p_secret": secret, "p_day": day, "p_steps": count,
    ] as [String: Any])
    guard let (_, response) = try? await URLSession.shared.data(for: request),
          let status = (response as? HTTPURLResponse)?.statusCode, status < 300 else { return }
    let stamp: [String: Any] = ["day": day, "steps": count, "at": Date().timeIntervalSince1970]
    defaults.set(stamp, forKey: lastKey)
  }

  private static func stepDayKey() -> String {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = TimeZone.current
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: Date())
  }
}
