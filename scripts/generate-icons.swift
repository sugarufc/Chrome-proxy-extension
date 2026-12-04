import AppKit
import CoreGraphics
import Foundation

func makeContext(size: Int) throws -> CGContext {
  guard
    let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
    let ctx = CGContext(
      data: nil,
      width: size,
      height: size,
      bitsPerComponent: 8,
      bytesPerRow: 0,
      space: colorSpace,
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )
  else {
    throw NSError(domain: "generate-icons", code: 1, userInfo: [NSLocalizedDescriptionKey: "Failed to create CGContext"])
  }
  ctx.clear(CGRect(x: 0, y: 0, width: size, height: size))
  ctx.setAllowsAntialiasing(true)
  ctx.setShouldAntialias(true)
  ctx.interpolationQuality = .high
  // Flip to top-left origin to match SVG coordinates cleanly.
  ctx.translateBy(x: 0, y: CGFloat(size))
  ctx.scaleBy(x: 1, y: -1)
  return ctx
}

func color(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1.0) -> CGColor {
  CGColor(srgbRed: r, green: g, blue: b, alpha: a)
}

func savePNG(_ ctx: CGContext, to path: String) throws {
  guard let cgImage = ctx.makeImage() else {
    throw NSError(domain: "generate-icons", code: 2, userInfo: [NSLocalizedDescriptionKey: "Failed to make CGImage"])
  }
  let rep = NSBitmapImageRep(cgImage: cgImage)
  guard let data = rep.representation(using: .png, properties: [:]) else {
    throw NSError(domain: "generate-icons", code: 3, userInfo: [NSLocalizedDescriptionKey: "Failed to encode PNG"])
  }
  try data.write(to: URL(fileURLWithPath: path))
}

func renderBrandIcon(size: Int) throws -> CGContext {
  let ctx = try makeContext(size: size)
  let scale = CGFloat(size) / 128.0
  ctx.scaleBy(x: scale, y: scale)

  // Background squircle (#3B82F6 -> #1D4ED8).
  let squircleRect = CGRect(x: 4, y: 4, width: 120, height: 120)
  let squirclePath = CGPath(roundedRect: squircleRect, cornerWidth: 30, cornerHeight: 30, transform: nil)

  ctx.saveGState()
  ctx.addPath(squirclePath)
  ctx.clip()

  if let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
     let gradient = CGGradient(
       colorsSpace: colorSpace,
       colors: [
         color(0.231, 0.510, 0.965), // #3B82F6
         color(0.114, 0.306, 0.847), // #1D4ED8
       ] as CFArray,
       locations: [0.0, 1.0]
     ) {
    ctx.drawLinearGradient(
      gradient,
      start: CGPoint(x: 4, y: 4),
      end: CGPoint(x: 124, y: 124),
      options: []
    )
  }
  ctx.restoreGState()

  // Active green switch track (#22C55E).
  let trackPath = CGPath(
    roundedRect: CGRect(x: 14, y: 36, width: 100, height: 56),
    cornerWidth: 28,
    cornerHeight: 28,
    transform: nil
  )
  ctx.addPath(trackPath)
  ctx.setFillColor(color(0.133, 0.773, 0.369))
  ctx.fillPath()

  // White knob on the right ("on") with blue globe inside (#1D4ED8).
  let center = CGPoint(x: 86, y: 64)
  let knobRadius: CGFloat = 22
  ctx.setFillColor(color(1, 1, 1))
  ctx.fillEllipse(
    in: CGRect(x: center.x - knobRadius, y: center.y - knobRadius, width: knobRadius * 2, height: knobRadius * 2)
  )

  if size > 16 {
    let globeRadius: CGFloat = 14
    ctx.setStrokeColor(color(0.114, 0.306, 0.847))
    ctx.setLineWidth(size <= 32 ? 4.4 : 3.6)
    ctx.strokeEllipse(
      in: CGRect(x: center.x - globeRadius, y: center.y - globeRadius, width: globeRadius * 2, height: globeRadius * 2)
    )
    ctx.strokeEllipse(
      in: CGRect(
        x: center.x - globeRadius * 0.45,
        y: center.y - globeRadius,
        width: globeRadius * 0.9,
        height: globeRadius * 2
      )
    )
    ctx.move(to: CGPoint(x: center.x - globeRadius, y: center.y))
    ctx.addLine(to: CGPoint(x: center.x + globeRadius, y: center.y))
    ctx.strokePath()
  }

  return ctx
}

func renderOffIcon(size: Int) throws -> CGContext {
  let ctx = try makeContext(size: size)
  let scale = CGFloat(size) / 32.0
  ctx.scaleBy(x: scale, y: scale)

  let slate = color(0.471, 0.490, 0.525) // #787D86
  let pillRect = size == 16 ? CGRect(x: 2.0, y: 8.0, width: 28.0, height: 16.0) : CGRect(x: 2.5, y: 7.5, width: 27.0, height: 17.0)
  let corner: CGFloat = size == 16 ? 8.0 : 8.5
  let pillPath = CGPath(roundedRect: pillRect, cornerWidth: corner, cornerHeight: corner, transform: nil)

  ctx.addPath(pillPath)
  ctx.setStrokeColor(slate)
  ctx.setLineWidth(size == 16 ? 2.8 : 2.6)
  ctx.strokePath()

  let r: CGFloat = size == 16 ? 4.4 : 5.0
  ctx.setFillColor(slate)
  ctx.fillEllipse(in: CGRect(x: 11.0 - r, y: 16.0 - r, width: r * 2, height: r * 2))

  return ctx
}

func renderOnIcon(size: Int) throws -> CGContext {
  let ctx = try makeContext(size: size)
  let scale = CGFloat(size) / 32.0
  ctx.scaleBy(x: scale, y: scale)

  let pillPath = CGPath(
    roundedRect: CGRect(x: 2.0, y: 7.0, width: 28.0, height: 18.0),
    cornerWidth: 9.0,
    cornerHeight: 9.0,
    transform: nil
  )
  ctx.addPath(pillPath)
  ctx.setFillColor(color(0.133, 0.773, 0.369)) // #22C55E
  ctx.fillPath()

  ctx.setFillColor(color(1, 1, 1))
  ctx.fillEllipse(in: CGRect(x: 15.0, y: 10.0, width: 12.0, height: 12.0))

  return ctx
}

let args = CommandLine.arguments
let outputDir: String
if args.count >= 3 {
  outputDir = args[2]
} else if args.count == 2 {
  outputDir = args[1]
} else {
  outputDir = "icons"
}

for size in [16, 32, 48, 128] {
  do {
    try savePNG(renderBrandIcon(size: size), to: "\(outputDir)/icon\(size).png")
    try savePNG(renderOffIcon(size: size), to: "\(outputDir)/icon\(size)-off.png")
    try savePNG(renderOnIcon(size: size), to: "\(outputDir)/icon\(size)-on.png")
  } catch {
    fputs("Error writing icon\(size): \(error)\n", stderr)
    exit(1)
  }
}

print("Generated vector icons in \(outputDir)")
