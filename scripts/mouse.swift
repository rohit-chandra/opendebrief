// The same as mouse.ps1, on a Mac: real mouse clicks over a window of another app (this one), and how many of them it got
// from each step, as JSON. The program that runs it needs the Accessibility permission.
//   mouse -Steps 'tap:10,20 rest:10,20 drag:10,20,30,40' [-Shot picture.png]
import AppKit

func arg(_ name: String) -> String? {
  guard let i = CommandLine.arguments.firstIndex(of: name), i + 1 < CommandLine.arguments.count else { return nil }
  return CommandLine.arguments[i + 1]
}
var clicks = 0
final class Page: NSView {
  override func mouseDown(with event: NSEvent) { clicks += 1 }
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}
func pump(_ ms: Double) {
  let end = Date(timeIntervalSinceNow: ms / 1000)
  while Date() < end {
    if let e = NSApp.nextEvent(matching: .any, until: Date(timeIntervalSinceNow: 0.005), inMode: .default, dequeue: true) { NSApp.sendEvent(e) }
  }
}
// a busy Mac can take far longer than usual to hand over a click, which would then count for the next step
func pumpUntilClicked(atMost ms: Double) {
  let end = Date(timeIntervalSinceNow: ms / 1000)
  while clicks == 0 && Date() < end { pump(20) }
}
func post(_ type: CGEventType, _ x: Double, _ y: Double) {
  CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)?.post(tap: .cghidEventTap)
}

NSApplication.shared.setActivationPolicy(.regular)
NSApp.finishLaunching()
let window = NSWindow(contentRect: NSScreen.main!.visibleFrame, styleMask: .borderless, backing: .buffered, defer: false)
window.title = "Another app"
window.backgroundColor = .lightGray
window.contentView = Page()
window.makeKeyAndOrderFront(nil)
NSApp.activate(ignoringOtherApps: true)
post(.mouseMoved, 200, 200)
pump(900)
var got: [Int] = []
for step in (arg("-Steps") ?? "").split(separator: " ") {
  clicks = 0
  let part = step.split(separator: ":"), n = part[1].split(separator: ",").compactMap { Double($0) }
  post(.mouseMoved, n[0], n[1])
  switch part[0] {
  case "tap":
    post(.leftMouseDown, n[0], n[1]); post(.leftMouseUp, n[0], n[1])
    // away at once: on a slow machine the pointer would stay on the dots long enough to open them
    pump(20); post(.mouseMoved, 200, 200); pump(180); pumpUntilClicked(atMost: 3000)
  case "drag":
    pump(900); post(.leftMouseDown, n[0], n[1]); pump(150)
    for i in 1...10 { post(.leftMouseDragged, n[0] + (n[2] - n[0]) * Double(i) / 10, n[1] + (n[3] - n[1]) * Double(i) / 10); pump(30) }
    pump(100); post(.leftMouseUp, n[2], n[3]); pump(300)
  default: pump(900)
  }
  got.append(clicks)
  if part[0] == "rest", let shot = arg("-Shot") {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    p.arguments = ["-x", shot]
    try? p.run()
    p.waitUntilExit()
  }
}
pump(300)
print("[" + got.map(String.init).joined(separator: ",") + "]")
