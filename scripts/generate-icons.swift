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

  let squircleRect = CGRect(x: 6, y: 6, width: 116, height: 116)
  let squirclePath = CGPath(roundedRect: squircleRect, cornerWidth: 28, cornerHeight: 28, transform: nil)

  ctx.saveGState()
  ctx.addPath(squirclePath)
  ctx.clip()

  if let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
     let gradient = CGGradient(
       colorsSpace: colorSpace,
       colors: [
         color(0.118, 0.227, 0.541), // #1E3A8A
         color(0.082, 0.369, 0.937), // #155EEF
         color(0.145, 0.388, 0.922), // #2563EB
       ] as CFArray,
       locations: [0.0, 0.5, 1.0]
     ) {
    ctx.drawLinearGradient(
      gradient,
      start: CGPoint(x: 6, y: 6),
      end: CGPoint(x: 122, y: 122),
      options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
    )
  }

  if let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
     let glow = CGGradient(
       colorsSpace: colorSpace,
       colors: [
         color(1, 1, 1, 0.22),
         color(1, 1, 1, 0.0),
       ] as CFArray,
       locations: [0.0, 1.0]
     ) {
    ctx.drawRadialGradient(
      glow,
      startCenter: CGPoint(x: 38, y: 32),
      startRadius: 0,
      endCenter: CGPoint(x: 38, y: 32),
      endRadius: 85,
      options: [.drawsAfterEndLocation]
    )
  }
  ctx.restoreGState()

  // Subtle top-edge inner highlight.
  let highlightRect = CGRect(x: 6.75, y: 6.75, width: 114.5, height: 114.5)
  let highlightPath = CGPath(roundedRect: highlightRect, cornerWidth: 27.25, cornerHeight: 27.25, transform: nil)
  ctx.addPath(highlightPath)
  ctx.setStrokeColor(color(1, 1, 1, 0.24))
  ctx.setLineWidth(1.5)
  ctx.strokePath()

  // Minimalist Globe with pill cutout.
  ctx.saveGState()
  let clipPath = CGMutablePath()
  clipPath.addRect(CGRect(x: 0, y: 0, width: 128, height: 128))
  clipPath.addRoundedRect(in: CGRect(x: 47, y: 61, width: 64, height: 42), cornerWidth: 21, cornerHeight: 21)
  ctx.addPath(clipPath)
  ctx.clip(using: .evenOdd)

  ctx.setStrokeColor(color(1, 1, 1))
  ctx.setLineWidth(size == 16 ? 7.2 : 5.6)
  ctx.strokeEllipse(in: CGRect(x: 24, y: 24, width: 64, height: 64))
  ctx.strokeEllipse(in: CGRect(x: 41, y: 24, width: 30, height: 64))
  ctx.move(to: CGPoint(x: 24, y: 56))
  ctx.addLine(to: CGPoint(x: 88, y: 56))
  ctx.strokePath()
  ctx.restoreGState()

  // Active green toggle pill (#22C55E) + crisp white knob.
  let pillPath = CGPath(
    roundedRect: CGRect(x: 52, y: 66, width: 54, height: 32),
    cornerWidth: 16,
    cornerHeight: 16,
    transform: nil
  )
  ctx.addPath(pillPath)
  ctx.setFillColor(color(0.133, 0.773, 0.369))
  ctx.fillPath()

  ctx.setFillColor(color(1, 1, 1))
  ctx.fillEllipse(in: CGRect(x: 79, y: 71, width: 22, height: 22))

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
