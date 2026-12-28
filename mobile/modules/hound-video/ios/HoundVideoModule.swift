import AVFoundation
import ExpoModulesCore
import UIKit

// The workout share video (Steve, Dec 2026: "a video which shows the Hound
// running around the track and the distance increasing. No more than 15-20
// seconds"). The app draws each frame with three.js and saves it as a JPEG;
// this puts the frames together into an H.264 MP4, drawing on each one the
// picture layers (PNG, see-through) and the counting numbers it's handed.
//
//   start(path, width, height, fps)
//   addFrame(frameUri, json)   json: {"layers":[{"uri","alpha"}],
//                              "texts":[{"text","x","y","size","color","alpha","bold","align"}]}
//                              x, y in video pixels, y the text's baseline
//   finish() -> path
//   cancel()
//
// The frame file is deleted once it's read.

public final class HoundVideoModule: Module {
  private var writer: AVAssetWriter?
  private var input: AVAssetWriterInput?
  private var adaptor: AVAssetWriterInputPixelBufferAdaptor?
  private var width = 0
  private var height = 0
  private var fps: Int32 = 30
  private var frameIndex: Int64 = 0
  private var outPath = ""
  private var images: [String: UIImage] = [:]

  public func definition() -> ModuleDefinition {
    Name("HoundVideo")

    AsyncFunction("start") { (path: String, width: Int, height: Int, fps: Int) in
      self.reset()
      let url = HoundVideoModule.fileURL(path)
      try? FileManager.default.removeItem(at: url)
      let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
      let settings: [String: Any] = [
        AVVideoCodecKey: AVVideoCodecType.h264,
        AVVideoWidthKey: width,
        AVVideoHeightKey: height,
        AVVideoCompressionPropertiesKey: [
          AVVideoAverageBitRateKey: 6_000_000,
          AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
          AVVideoMaxKeyFrameIntervalKey: fps,
        ],
      ]
      let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
      input.expectsMediaDataInRealTime = false
      let attrs: [String: Any] = [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: width,
        kCVPixelBufferHeightKey as String: height,
        kCVPixelBufferCGImageCompatibilityKey as String: true,
        kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
      ]
      let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: attrs)
      guard writer.canAdd(input) else {
        throw HoundVideoError("This phone can't make that video.")
      }
      writer.add(input)
      guard writer.startWriting() else {
        throw HoundVideoError(writer.error?.localizedDescription ?? "Couldn't start the video.")
      }
      writer.startSession(atSourceTime: .zero)
      self.writer = writer
      self.input = input
      self.adaptor = adaptor
      self.width = width
      self.height = height
      self.fps = Int32(max(1, fps))
      self.frameIndex = 0
      self.outPath = url.path
    }

    AsyncFunction("addFrame") { (frameUri: String, json: String) in
      guard let writer = self.writer, let input = self.input, let adaptor = self.adaptor else {
        throw HoundVideoError("The video wasn't started.")
      }
      if writer.status != .writing {
        throw HoundVideoError(writer.error?.localizedDescription ?? "The video stopped.")
      }
      // Wait (at most 3 s) for the encoder to take more.
      var waited = 0
      while !input.isReadyForMoreMediaData && waited < 300 {
        Thread.sleep(forTimeInterval: 0.01)
        waited += 1
      }
      guard input.isReadyForMoreMediaData else {
        throw HoundVideoError("The video encoder is busy.")
      }
      guard let pool = adaptor.pixelBufferPool else {
        throw HoundVideoError("No frames to draw on.")
      }
      var pb: CVPixelBuffer?
      CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb)
      guard let buffer = pb else {
        throw HoundVideoError("No frame to draw on.")
      }
      let framePath = HoundVideoModule.fileURL(frameUri).path
      let frame = UIImage(contentsOfFile: framePath)
      try? FileManager.default.removeItem(atPath: framePath)
      let spec = HoundVideoModule.parse(json)

      CVPixelBufferLockBaseAddress(buffer, [])
      defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
      guard let ctx = CGContext(
        data: CVPixelBufferGetBaseAddress(buffer),
        width: self.width,
        height: self.height,
        bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
      ) else {
        throw HoundVideoError("Couldn't draw the frame.")
      }
      let full = CGRect(x: 0, y: 0, width: self.width, height: self.height)
      ctx.setFillColor(UIColor.black.cgColor)
      ctx.fill(full)
      // UIKit's way up: y down from the top.
      ctx.translateBy(x: 0, y: CGFloat(self.height))
      ctx.scaleBy(x: 1, y: -1)
      UIGraphicsPushContext(ctx)
      frame?.draw(in: full)
      for layer in spec.layers {
        if let img = self.image(layer.uri) {
          img.draw(in: full, blendMode: .normal, alpha: CGFloat(layer.alpha))
        }
      }
      for t in spec.texts {
        HoundVideoModule.draw(t)
      }
      UIGraphicsPopContext()

      let time = CMTime(value: self.frameIndex, timescale: self.fps)
      if !adaptor.append(buffer, withPresentationTime: time) {
        throw HoundVideoError(writer.error?.localizedDescription ?? "Couldn't add the frame.")
      }
      self.frameIndex += 1
    }

    AsyncFunction("finish") { (promise: Promise) in
      guard let writer = self.writer, let input = self.input else {
        promise.reject(HoundVideoError("The video wasn't started."))
        return
      }
      input.markAsFinished()
      let path = self.outPath
      writer.finishWriting {
        let ok = writer.status == .completed
        let message = writer.error?.localizedDescription ?? "Couldn't finish the video."
        self.reset()
        if ok {
          promise.resolve("file://" + path)
        } else {
          promise.reject(HoundVideoError(message))
        }
      }
    }

    Function("cancel") {
      self.writer?.cancelWriting()
      if !self.outPath.isEmpty {
        try? FileManager.default.removeItem(atPath: self.outPath)
      }
      self.reset()
    }
  }

  private func reset() {
    writer = nil
    input = nil
    adaptor = nil
    images = [:]
    frameIndex = 0
  }

  private func image(_ uri: String) -> UIImage? {
    if let img = images[uri] { return img }
    guard let img = UIImage(contentsOfFile: HoundVideoModule.fileURL(uri).path) else { return nil }
    images[uri] = img
    return img
  }

  static func fileURL(_ s: String) -> URL {
    if s.hasPrefix("file://"), let u = URL(string: s) { return u }
    return URL(fileURLWithPath: s)
  }

  struct Layer {
    var uri: String
    var alpha: Double
  }

  struct TextItem {
    var text: String
    var x: Double
    var y: Double
    var size: Double
    var color: String
    var alpha: Double
    var bold: Bool
    var align: String
  }

  static func parse(_ json: String) -> (layers: [Layer], texts: [TextItem]) {
    guard let data = json.data(using: .utf8),
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      return ([], [])
    }
    let num = { (v: Any?, d: Double) -> Double in (v as? NSNumber)?.doubleValue ?? d }
    let layers = (obj["layers"] as? [[String: Any]] ?? []).compactMap { l -> Layer? in
      guard let uri = l["uri"] as? String else { return nil }
      return Layer(uri: uri, alpha: num(l["alpha"], 1))
    }
    let texts = (obj["texts"] as? [[String: Any]] ?? []).compactMap { t -> TextItem? in
      guard let text = t["text"] as? String else { return nil }
      return TextItem(
        text: text,
        x: num(t["x"], 0),
        y: num(t["y"], 0),
        size: num(t["size"], 32),
        color: t["color"] as? String ?? "#ffffff",
        alpha: num(t["alpha"], 1),
        bold: (t["bold"] as? Bool) ?? false,
        align: t["align"] as? String ?? "left"
      )
    }
    return (layers, texts)
  }

  static func color(_ hex: String, _ alpha: Double) -> UIColor {
    var s = hex.trimmingCharacters(in: .whitespaces)
    if s.hasPrefix("#") { s.removeFirst() }
    var v: UInt64 = 0xffffff
    Scanner(string: s).scanHexInt64(&v)
    return UIColor(
      red: CGFloat((v >> 16) & 0xff) / 255,
      green: CGFloat((v >> 8) & 0xff) / 255,
      blue: CGFloat(v & 0xff) / 255,
      alpha: CGFloat(max(0, min(1, alpha)))
    )
  }

  static func draw(_ t: TextItem) {
    if t.alpha <= 0 || t.text.isEmpty { return }
    // Even-width digits, so a counting number doesn't jiggle.
    let font = UIFont.monospacedDigitSystemFont(ofSize: CGFloat(t.size), weight: t.bold ? .heavy : .semibold)
    let shadow = NSShadow()
    shadow.shadowColor = UIColor(white: 0, alpha: 0.55 * t.alpha)
    shadow.shadowOffset = CGSize(width: 0, height: t.size * 0.04)
    shadow.shadowBlurRadius = CGFloat(t.size * 0.18)
    let attrs: [NSAttributedString.Key: Any] = [
      .font: font,
      .foregroundColor: color(t.color, t.alpha),
      .shadow: shadow,
    ]
    let s = NSAttributedString(string: t.text, attributes: attrs)
    let w = s.size().width
    var x = CGFloat(t.x)
    if t.align == "center" { x -= w / 2 } else if t.align == "right" { x -= w }
    s.draw(at: CGPoint(x: x, y: CGFloat(t.y) - font.ascender))
  }
}

struct HoundVideoError: Error, CustomStringConvertible, LocalizedError {
  let description: String
  init(_ d: String) { description = d }
  var errorDescription: String? { description }
}
