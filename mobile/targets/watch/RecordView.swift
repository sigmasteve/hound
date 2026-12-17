import SwiftUI

// Record on the watch (1.4.1): pick a walk, run, hike or ride, then the live
// workout (WorkoutRecorder.swift), then what it saved. While one is going
// ContentView shows only this, so a swipe can't lose it.
struct RecordView: View {
  @EnvironmentObject var rec: WorkoutRecorder

  var body: some View {
    switch rec.state {
    case .idle:
      RecordPickView()
    case .starting:
      VStack(spacing: 6) {
        ProgressView()
        Text("Starting \(rec.kind.label.lowercased())…").font(.footnote)
      }
    case .recording, .paused:
      RecordLiveView()
    case .saving:
      VStack(spacing: 6) {
        ProgressView()
        Text("Saving to Health…").font(.footnote)
      }
    case .done:
      RecordDoneView()
    }
  }
}

struct RecordPickView: View {
  @EnvironmentObject var rec: WorkoutRecorder
  @State private var picked: RecordKind = .run

  var body: some View {
    ScrollView {
      VStack(spacing: 6) {
        Label("Record", systemImage: "record.circle").font(.footnote.bold()).foregroundStyle(houndPurple)
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 6) {
          ForEach(RecordKind.allCases) { k in
            Button {
              picked = k
            } label: {
              VStack(spacing: 2) {
                Image(systemName: k.icon).font(.title3)
                Text(k.label).font(.caption2.bold())
              }
              .frame(maxWidth: .infinity, minHeight: 44)
            }
            .tint(picked == k ? houndPurple : .gray)
          }
        }
        Toggle(isOn: Binding(get: { rec.autoPref(picked) }, set: { rec.setAutoPref(picked, $0) })) {
          Text("Auto-pause").font(.footnote)
        }
        Toggle(isOn: Binding(get: { rec.sounds }, set: { rec.setSounds($0) })) {
          Text("Talk & buzz").font(.footnote)
        }
        Button {
          rec.start(picked)
        } label: {
          Text("Start \(picked.label.lowercased())").bold()
        }
        .tint(houndPurple)
        if let problem = rec.problem {
          Text(problem).font(.caption2).foregroundStyle(.orange).multilineTextAlignment(.center)
        }
        Text("Saved to Health. Hound counts it when your iPhone syncs.")
          .font(.caption2)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
      }
    }
  }
}

struct RecordLiveView: View {
  @EnvironmentObject var rec: WorkoutRecorder
  @State private var confirmEnd = false

  private var stopped: Bool { rec.state == .paused || rec.autoPaused }

  var body: some View {
    TimelineView(.periodic(from: .now, by: 1)) { ctx in
      let moving = rec.movingSec(at: ctx.date)
      VStack(spacing: 3) {
        HStack(spacing: 4) {
          Circle().fill(stopped ? fastAmber : Color.red).frame(width: 7, height: 7)
          Text(statusWord).font(.caption2.bold()).foregroundStyle(stopped ? fastAmber : .secondary)
          Spacer()
          if let hr = rec.heartRate {
            Image(systemName: "heart.fill").font(.caption2).foregroundStyle(.red)
            Text("\(Int(hr.rounded()))").font(.caption2.monospacedDigit())
          }
        }
        Text(WorkoutRecorder.clock(moving))
          .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
          .foregroundStyle(stopped ? fastAmber : .primary)
        HStack {
          stat(WorkoutRecorder.distance(rec.meters), WorkoutRecorder.unitWord)
          Spacer()
          stat(WorkoutRecorder.pace(movingSec: moving, meters: rec.meters), "/\(WorkoutRecorder.unitWord)")
        }
        if rec.autoPaused {
          Text("Starts again when you move").font(.caption2).foregroundStyle(fastAmber)
        } else if let split = rec.lastSplit {
          Text(split).font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
        }
        HStack(spacing: 6) {
          Button {
            if rec.state == .paused {
              rec.resume()
            } else {
              rec.pause()
            }
          } label: {
            Image(systemName: rec.state == .paused ? "play.fill" : "pause.fill")
          }
          .tint(fastAmber)
          Button {
            confirmEnd = true
          } label: {
            Image(systemName: "stop.fill")
          }
          .tint(.red)
        }
        Button {
          rec.setAuto(!rec.autoOn)
        } label: {
          Text(rec.autoOn ? "Auto-pause on" : "Auto-pause off").font(.caption2)
        }
        .buttonStyle(.plain)
        .foregroundStyle(.secondary)
      }
    }
    .confirmationDialog("Finish your \(rec.kind.label.lowercased())?", isPresented: $confirmEnd) {
      Button("Finish & save") { rec.finish() }
      Button("Discard", role: .destructive) { rec.discard() }
      Button("Keep going", role: .cancel) {}
    }
  }

  private var statusWord: String {
    if rec.state == .paused { return "Paused" }
    if rec.autoPaused { return "Auto-paused" }
    switch rec.kind {
    case .walk: return "Walking"
    case .run: return "Running"
    case .hike: return "Hiking"
    case .ride: return "Riding"
    }
  }

  private func stat(_ value: String, _ unit: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 2) {
      Text(value).font(.headline.monospacedDigit())
      Text(unit).font(.caption2).foregroundStyle(.secondary)
    }
  }
}

struct RecordDoneView: View {
  @EnvironmentObject var rec: WorkoutRecorder

  var body: some View {
    ScrollView {
      VStack(spacing: 6) {
        if let s = rec.summary {
          Image(systemName: s.saved ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
            .font(.title2)
            .foregroundStyle(s.saved ? doneGreen : .orange)
          Text("\(s.kind.label) done").font(.headline)
          HStack {
            VStack {
              Text(WorkoutRecorder.distance(s.meters)).font(.title3.bold().monospacedDigit())
              Text(WorkoutRecorder.unitWord).font(.caption2).foregroundStyle(.secondary)
            }
            Spacer()
            VStack {
              Text(WorkoutRecorder.clock(s.movingSec)).font(.title3.bold().monospacedDigit())
              Text("moving").font(.caption2).foregroundStyle(.secondary)
            }
          }
          Text("Pace \(WorkoutRecorder.pace(movingSec: s.movingSec, meters: s.meters))/\(WorkoutRecorder.unitWord)")
            .font(.footnote)
          if s.autoCount > 0 {
            Text("Auto-paused \(s.autoCount) \(s.autoCount == 1 ? "time" : "times") · \(WorkoutRecorder.clock(s.autoSec))")
              .font(.caption2)
              .foregroundStyle(fastAmber)
          }
          Text("\(WorkoutRecorder.clock(s.elapsedSec)) in all").font(.caption2).foregroundStyle(.secondary)
          Text(s.saved ? "Saved to Health with its route. Hound counts it when your iPhone syncs." : (s.problem ?? "Health didn't save it."))
            .font(.caption2)
            .foregroundStyle(s.saved ? Color.secondary : Color.orange)
            .multilineTextAlignment(.center)
        }
        Button("Done") { rec.reset() }.tint(houndPurple)
      }
    }
  }
}
