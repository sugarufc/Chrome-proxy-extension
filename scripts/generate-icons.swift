import AppKit
import Foundation

func loadImage(from path: String) -> NSImage? {
  NSImage(contentsOfFile: path)
}

func makeBitmap(size: Int) throws -> NSBitmapImageRep {
  guard
    let rep = NSBitmapImageRep(
      bitmapDataPlanes: nil,
      pixelsWide: size,
      pixelsHigh: size,
      bitsPerSample: 8,
      samplesPerPixel: 4,
      hasAlpha: true,
      isPlanar: false,
      colorSpaceName: .deviceRGB,
      bytesPerRow: 0,
      bitsPerPixel: 0
    )
  else {
    throw NSError(domain: "generate-icons", code: 1, userInfo: [NSLocalizedDescriptionKey: "Failed to create bitmap"])
  }
  rep.size = NSSize(width: size, height: size)
  return rep
}

func renderBase(_ image: NSImage, size: Int) throws -> NSBitmapImageRep {
  let rep = try makeBitmap(size: size)
  let dimension = CGFloat(size)
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  NSGraphicsContext.current?.imageInterpolation = .high
  image.draw(
    in: NSRect(x: 0, y: 0, width: dimension, height: dimension),
    from: NSRect(origin: .zero, size: image.size),
    operation: .copy,
    fraction: 1.0
  )
  NSGraphicsContext.restoreGraphicsState()
  return rep
}

func makeOffVariant(from base: NSBitmapImageRep) throws -> NSBitmapImageRep {
  let width = base.pixelsWide
  let height = base.pixelsHigh
  let off = try makeBitmap(size: width)
  guard let srcData = base.bitmapData, let dstData = off.bitmapData else {
    throw NSError(domain: "generate-icons", code: 2, userInfo: [NSLocalizedDescriptionKey: "Missing bitmap data"])
  }

  let srcBpr = base.bytesPerRow
  let dstBpr = off.bytesPerRow
  for y in 0..<height {
    for x in 0..<width {
      let s = y * srcBpr + x * 4
      let d = y * dstBpr + x * 4
      let a = Double(srcData[s + 3])
      if a == 0 {
        dstData[d] = 0
        dstData[d + 1] = 0
        dstData[d + 2] = 0
        dstData[d + 3] = 0
        continue
      }

      // Bitmap data in deviceRGB NSBitmapImageRep is premultiplied; unpremultiply before desaturating.
      let r = Double(srcData[s]) / a
      let g = Double(srcData[s + 1]) / a
      let b = Double(srcData[s + 2]) / a
      let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
      let grayR = min(1.0, (0.12 * r + 0.88 * lum) * 0.94 + 0.04)
      let grayG = min(1.0, (0.12 * g + 0.88 * lum) * 0.95 + 0.04)
      let grayB = min(1.0, (0.12 * b + 0.88 * lum) * 0.98 + 0.05)

      let outA = a * 0.82
      dstData[d] = UInt8(max(0, min(255, round(grayR * outA))))
      dstData[d + 1] = UInt8(max(0, min(255, round(grayG * outA))))
      dstData[d + 2] = UInt8(max(0, min(255, round(grayB * outA))))
      dstData[d + 3] = UInt8(max(0, min(255, round(outA))))
    }
  }
  return off
}

func makeOnVariant(from base: NSBitmapImageRep, size: Int) throws -> NSBitmapImageRep {
  let rep = try makeBitmap(size: size)
  let dimension = CGFloat(size)
  let badgeSize = size <= 32 ? max(5.0, round(dimension * 0.31)) : round(dimension * 0.25)
  let margin = max(1.0, round(dimension * 0.04))

  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  NSGraphicsContext.current?.imageInterpolation = .high
  base.draw(in: NSRect(x: 0, y: 0, width: dimension, height: dimension))

  let rect = NSRect(
    x: dimension - badgeSize - margin,
    y: margin,
    width: badgeSize,
    height: badgeSize
  )
  // Crisp white halo then vibrant emerald-green dot (#22c55e) for clear readability at 16px and 32px.
  let strokeWidth = max(1.0, round(dimension * 0.06))
  NSColor.white.setFill()
  NSBezierPath(ovalIn: rect.insetBy(dx: -strokeWidth * 0.65, dy: -strokeWidth * 0.65)).fill()

  NSColor(calibratedRed: 0.133, green: 0.773, blue: 0.369, alpha: 1.0).setFill()
  NSBezierPath(ovalIn: rect).fill()

  NSGraphicsContext.restoreGraphicsState()
  return rep
}

func savePNG(_ rep: NSBitmapImageRep, to path: String) throws {
  guard let data = rep.representation(using: .png, properties: [:]) else {
    throw NSError(domain: "generate-icons", code: 3, userInfo: [NSLocalizedDescriptionKey: "Failed to encode PNG"])
  }
  try data.write(to: URL(fileURLWithPath: path))
}

let args = CommandLine.arguments
guard args.count >= 3, let sourceImage = loadImage(from: args[1]) else {
  fputs("Usage: generate-icons.swift <source-image> <output-dir>\n", stderr)
  exit(1)
}

let outputDir = args[2]
for size in [16, 32, 48, 128] {
  do {
    let base = try renderBase(sourceImage, size: size)
    let off = try makeOffVariant(from: base)
    let on = try makeOnVariant(from: base, size: size)
    try savePNG(base, to: "\(outputDir)/icon\(size).png")
    try savePNG(off, to: "\(outputDir)/icon\(size)-off.png")
    try savePNG(on, to: "\(outputDir)/icon\(size)-on.png")
  } catch {
    fputs("Error writing icon\(size): \(error)\n", stderr)
    exit(1)
  }
}

print("Generated icons in \(outputDir)")
