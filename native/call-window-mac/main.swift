// OpenDebrief's call window reader on a Mac: which call app is on the microphone, and who its window shows in the call and
// talking. The same commands and JSON as native/call-window (Windows, Linux). Adapted from Yogurt's yogurt-mac (MIT, see
// THIRD_PARTY_NOTICES.md); everything it has for calendars, the clipboard, keys and other apps is left out.
//   opendebrief-callwindow mic-apps             [{"bundleId","name","pid"}] for each app recording from a microphone now
//   opendebrief-callwindow mic-watch MS         the same list, looked at every MS: one line at the start and one each time it
//                                               changes, until stdin closes
//   opendebrief-callwindow call-watch MS ID...  one JSON line every MS with the call app's windows, until stdin closes:
//                                               {"t","app","windows":[{"title","id","tree"}]} or {"t","error"}
// IDs are bundle IDs: "us.zoom.xos". Reading windows needs the Accessibility permission, which the app asks for.
import AppKit
import CoreAudio
import Foundation

func out(_ v: Any) { FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: v, options: [.sortedKeys]) + Data([10])) }
func fail(_ msg: String) -> Never { FileHandle.standardError.write((msg + "\n").data(using: .utf8)!); exit(1) }

// MARK: who is on the microphone

func address(_ sel: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
}
func audioProcesses() -> [AudioObjectID] {
  var a = address(kAudioHardwarePropertyProcessObjectList)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size) == noErr, size > 0 else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &ids) == noErr else { return [] }
  return ids
}
func uint(_ obj: AudioObjectID, _ sel: AudioObjectPropertySelector) -> UInt32 {
  var a = address(sel), v: UInt32 = 0, size = UInt32(MemoryLayout<UInt32>.size)
  _ = AudioObjectGetPropertyData(obj, &a, 0, nil, &size, &v)
  return v
}
func bundleId(_ obj: AudioObjectID) -> String {
  var a = address(kAudioProcessPropertyBundleID), size = UInt32(MemoryLayout<CFString?>.size)
  var s: Unmanaged<CFString>?
  guard AudioObjectGetPropertyData(obj, &a, 0, nil, &size, &s) == noErr, let v = s else { return "" }
  return v.takeRetainedValue() as String
}
/// The bundle ID of the outermost app a process sits inside: Dia's mic helper lives in Dia.app/Contents/Frameworks/…
/// under an ID Arc ships too (#131)
func enclosingAppId(_ pid: pid_t) -> String? {
  var buf = [CChar](repeating: 0, count: 4096)
  guard proc_pidpath(pid, &buf, UInt32(buf.count)) > 0 else { return nil }
  let path = String(cString: buf)
  guard let r = path.range(of: ".app/") else { return nil }
  return Bundle(path: String(path[..<r.lowerBound]) + ".app")?.bundleIdentifier
}
/// Services that record for an app from outside its bundle, and the app they work for
let helpers = ["us.zoom.CptHost": "us.zoom.xos", "org.mozilla.plugincontainer": "org.mozilla.firefox",
               "com.apple.WebKit.WebContent": "com.apple.Safari", "com.apple.WebKit.GPU": "com.apple.Safari"]
/// The app a recording process belongs to: Chrome, not "Google Chrome Helper"
func appId(_ id: String, _ pid: pid_t) -> String {
  if let h = helpers.first(where: { id == $0.key || id.hasPrefix($0.key + ".") }) { return h.value }
  return enclosingAppId(pid) ?? id
}
func micApps() -> [[String: Any]] {
  audioProcesses().compactMap { obj in
    guard uint(obj, kAudioProcessPropertyIsRunningInput) != 0 else { return nil }
    let pid = Int32(bitPattern: uint(obj, kAudioProcessPropertyPID)), id = appId(bundleId(obj), pid)
    if id.isEmpty { return nil }
    return ["bundleId": id, "name": NSRunningApplication(processIdentifier: pid)?.localizedName ?? id, "pid": Int(pid)]
  }
}

/// Who is on the microphone, each time that changes. One program that looks, instead of one started every second all day.
func watchMic(every: Int) -> Never {
  // the app closes stdin to stop the watch (and a crash closes it too)
  DispatchQueue.global().async { _ = FileHandle.standardInput.readDataToEndOfFile(); exit(0) }
  var last: NSArray?
  while true {
    autoreleasepool {
      let now = micApps() as NSArray
      if last != now { out(now); last = now }
    }
    // the sound system tells of changes on the run loop, which ends at once when nothing is attached to it
    let next = Date(timeIntervalSinceNow: Double(every) / 1000)
    RunLoop.current.run(until: next)
    Thread.sleep(until: next)
  }
}

// MARK: names from calls (Accessibility)

/**
 * Who is in a call and who is talking, as the call app shows it: its meeting windows copied out of the accessibility
 * tree, read-only (nothing is clicked or changed in the app). Only the call app it was told about, the frontmost
 * one first. src/names/parse.ts reads the tree. Chromium and Electron build a page's tree only when
 * an assistive app asks, so they are asked the way screen readers do (AXManualAccessibility): see askTree.
 */
let axKeys = [kAXRoleAttribute, kAXSubroleAttribute, kAXDescriptionAttribute, kAXTitleAttribute, kAXValueAttribute, kAXIdentifierAttribute, "AXDOMClassList", kAXChildrenAttribute, kAXSizeAttribute, "AXDOMIdentifier"] as [String]
let chromium: Set<String> = ["com.google.Chrome", "company.thebrowser.Browser", "com.ardia.browser", "company.thebrowser.dia", "com.brave.Browser", "com.microsoft.edgemac", "com.microsoft.teams", "com.microsoft.teams2"]
var askedTree = Set<pid_t>()

/// Asks a Chromium or Electron app to build its page's accessibility tree, once per process. A browser is asked only
/// once a window is a Meet call or a Teams page. Teams is asked before looking: a Teams window counts as a call only by its Leave or
/// Mute button, and Teams shows those only once asked, so asking afterwards never finds a call (#111).
func askTree(_ app: AXUIElement, _ r: NSRunningApplication, force: Bool = false) {
  guard let id = r.bundleIdentifier, chromium.contains(id), !askedTree.contains(r.processIdentifier) else { return }
  guard force || id.hasPrefix("com.microsoft.teams") else { return }
  let manual = AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
  // AXManualAccessibility is Electron's. Chrome, and the new Teams (Chromium in a web view, not Electron), can ignore it
  // and show only their own frame, never the page: a Meet call read 0 names that way, and a Teams call never had a Leave
  // button (#138). Screen readers ask with AXEnhancedUserInterface, which Chromium honours. It can slow window
  // animations in that app, so it is turned back off when the watch ends (resetTrees).
  let asked = AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
  if asked == .success { enhanced.append(r.processIdentifier) }
  // A busy app (Teams joining a call) can time out: it is asked again on the next reading until it answers. The new Teams
  // answers neither ask (not implemented) and builds its page anyway, so that answer is final and not worth a log (#138).
  if manual == .cannotComplete && asked == .cannotComplete { lastControlLook = "asking for the tree timed out" }
  else { askedTree.insert(r.processIdentifier) }
}

/// the browsers asked with AXEnhancedUserInterface, to turn it back off when the watch ends
var enhanced: [pid_t] = []
func resetTrees() {
  for pid in enhanced { AXUIElementSetAttributeValue(AXUIElementCreateApplication(pid), "AXEnhancedUserInterface" as CFString, kCFBooleanFalse) }
  enhanced = []
}

/// An app was asked something in this reading and didn't answer in time: what is missing then may still be there
var unanswered = false
/// How long an app may take to answer one question. Chrome on a busy Mac needs more than the 0.3 s this was: its window
/// list came back empty, which read as a call that was gone.
let answerSeconds: Float = 1

/// Seconds of this reading in which the app kept a question waiting: it was busy with something else, not with us
var stalled = 0.0
/// one question to an app, and how long it took to answer
func ask(_ question: () -> AXError) -> AXError {
  let from = DispatchTime.now().uptimeNanoseconds
  let err = question()
  let took = Double(DispatchTime.now().uptimeNanoseconds - from) / 1e9
  // a long answer can also be work: Chromium's search of a big page takes a while
  if took > 0.3 { stalled += took }
  if err == .cannotComplete { unanswered = true }
  return err
}

func axAttr(_ e: AXUIElement, _ name: String) -> AnyObject? {
  var v: AnyObject?
  let err = ask { AXUIElementCopyAttributeValue(e, name as CFString, &v) }
  return err == .success ? v : nil
}
func axText(_ v: AnyObject?) -> String? {
  guard let s = v as? String, !s.isEmpty else { return nil }
  return s.count > 300 ? String(s.prefix(300)) : s
}

/** one element and what is under it, depth and element count bounded (Zoom's toolbar lists itself as its own child) */
/// When the reading under way stops walking the tree. Each question to an app can take its messaging timeout, and a
/// slow Zoom made a reading of 1,500 elements take minutes, so the reader went quiet for 18 minutes of a call (12-03).
/// Past it, what was read so far goes out: a partial reading beats none.
var readDeadline = Date.distantFuture

func axCopy(_ e: AXUIElement, depth: Int, maxDepth: Int, budget: inout Int, zoom: Bool) -> [String: Any] {
  budget -= 1
  if Date() > readDeadline { budget = 0 }
  var raw: CFArray?
  _ = ask { AXUIElementCopyMultipleAttributeValues(e, axKeys as CFArray, AXCopyMultipleAttributeOptions(rawValue: 0), &raw) }
  let vals = (raw as? [AnyObject]) ?? []
  // a missing attribute comes back as an AXValue error: only real values count
  func at(_ i: Int) -> AnyObject? {
    guard i < vals.count else { return nil }
    let v = vals[i]
    if CFGetTypeID(v) == AXValueGetTypeID() && AXValueGetType(v as! AXValue) == .axError { return nil }
    return v
  }
  var n: [String: Any] = [:]
  let role = axText(at(0)) ?? ""
  n["r"] = role
  if let x = axText(at(1)) { n["s"] = x }
  if let x = axText(at(2)) { n["d"] = x }
  if let x = axText(at(3)) { n["t"] = x }
  // what someone types is never copied
  if role != "AXTextField" && role != "AXTextArea", let x = axText(at(4)) { n["v"] = x }
  // a page element's id ("hangup-button") is its DOM id; Chromium may not give it as AXIdentifier (#138)
  if let x = axText(at(5)) ?? axText(at(9)) { n["i"] = x }
  if let c = at(6) as? [String], !c.isEmpty { n["c"] = Array(c.prefix(20)) }
  if role == "AXTabGroup", let size = at(8), CFGetTypeID(size) == AXValueGetTypeID() {
    var sz = CGSize.zero
    if AXValueGetValue(size as! AXValue, .cgSize, &sz) { n["w"] = Int(sz.width); n["h"] = Int(sz.height) }
  }
  // a Zoom tile's description ("Name, Computer audio muted, …") says it all; its children are buttons.
  // The gallery around the tiles is also a tab group ("Gallery view"), so only a described list stops the walk.
  if zoom && role == "AXTabGroup", let d = n["d"] as? String, d.contains(",") { return n }
  guard depth < maxDepth, let kids = at(7) as? [AXUIElement], !kids.isEmpty else { return n }
  var out: [[String: Any]] = []
  for k in kids {
    if budget <= 0 { break }
    out.append(axCopy(k, depth: depth + 1, maxDepth: maxDepth, budget: &budget, zoom: zoom))
  }
  n["k"] = out
  return n
}

/** the windows of a call app that hold the call */
let callControls: Set<String> = ["leave", "leave call", "hang up", "end call", "mute mic", "unmute mic", "close participants pane"]

/// Whether one element is a control only a call has: by its label ("Leave", "Leave (⌘⇧H)") or, in Teams, its page id
func isCallControl(_ e: AXUIElement) -> Bool {
  if axText(axAttr(e, "AXDOMIdentifier")) == "hangup-button" { return true }
  for key in [kAXDescriptionAttribute, kAXTitleAttribute] as [String] {
    // a label can carry its shortcut: "Leave (⌘⇧H)"
    if let s = axText(axAttr(e, key)) {
      let plain = s.replacingOccurrences(of: #"\s*\([^)]*\)\s*$"#, with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces).lowercased()
      if callControls.contains(plain) { return true }
    }
  }
  return false
}

/// What the last look for call controls found, for the log when no window is a call (#111)
var lastControlLook = ""

/// Chromium's own search of a page for its buttons, in one call
func searchButtons(_ e: AXUIElement) -> (AXError, [AXUIElement]) {
  let predicate: [String: Any] = ["AXSearchKey": "AXButtonSearchKey", "AXResultsLimit": 500, "AXDirection": "AXDirectionNext", "AXImmediateDescendantsOnly": false, "AXVisibleOnly": false]
  var found: AnyObject?
  let err = ask { AXUIElementCopyParameterizedAttributeValue(e, "AXUIElementsForSearchPredicate" as CFString, predicate as CFTypeRef, &found) }
  return (err, (found as? [AXUIElement]) ?? [])
}

/// Whether a window has a button that only a call has. A Teams meeting window is a whole web page: its Leave button sits
/// thousands of elements in, past any walk that stays cheap (#111). Chromium can search its own page for buttons in one
/// call, so that comes first; a walk of at most `budget` elements is the fallback. The window itself can refuse the
/// search while the page in it (its AXWebArea) answers, so the walk searches the first pages it meets (#138).
func hasCallControl(_ w: AXUIElement, budget: Int = 1500) -> Bool {
  var note: String
  let (err, buttons) = searchButtons(w)
  if err == .success {
    if buttons.contains(where: isCallControl) { return true }
    note = "search saw buttons, none a call control"
  } else {
    note = "search unavailable (\(err.rawValue))"
  }
  var left = budget, queue = [w], pages = 0
  while !queue.isEmpty && left > 0 && Date() < readDeadline {
    let e = queue.removeFirst(); left -= 1
    let role = axText(axAttr(e, kAXRoleAttribute)) ?? ""
    if (role == "AXButton" || role == "AXMenuItem" || role == "AXCheckBox") && isCallControl(e) { return true }
    // Chromium hides the rest of a page from accessibility while a modal popup is open in it (aria-modal): a Teams call
    // with a popup open shows only the popup, never its Leave button (#138)
    if role == "AXWebArea", let kids = axAttr(e, kAXChildrenAttribute) as? [AXUIElement], kids.count == 1 {
      let classes = (axAttr(kids[0], "AXDOMClassList") as? [String]) ?? []
      let sub = axText(axAttr(kids[0], kAXSubroleAttribute)) ?? ""
      if sub == "AXApplicationDialog" || sub == "AXDialog" || classes.contains(where: { $0.contains("Popover") || $0.contains("Dialog") }) {
        if !note.contains("page shows only a popup") { note += "; page shows only a popup" }
      }
    }
    if role == "AXWebArea" && err != .success && pages < 2 {
      pages += 1
      let (pageErr, pageButtons) = searchButtons(e)
      if pageButtons.contains(where: isCallControl) { return true }
      note += pageErr == .success ? "; page search saw buttons, none a call control" : "; page search unavailable (\(pageErr.rawValue))"
    }
    queue.append(contentsOf: (axAttr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [])
  }
  // no page in the window at all means the app never built it: what an unasked Chromium shows (#138)
  note += left <= 0 ? "; walk stopped at \(budget) elements" : pages == 0 ? "; walk saw the whole window, no page in it" : "; walk saw the whole window"
  // every window looked at, each said once, so the log says what each one gave
  if !lastControlLook.contains(note) { lastControlLook += (lastControlLook.isEmpty ? "" : " | ") + note }
  return false
}

func isMeetTitle(_ t: String) -> Bool { t.range(of: #"\bMeet\b"#, options: .regularExpression) != nil }

/// The windows of a call app that hold the call
func callWindows(_ app: AXUIElement, _ r: NSRunningApplication, _ id: String) -> [AXUIElement] {
  let all = (axAttr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
  if id == "us.zoom.xos" {
    // The window list leaves out a window on another desktop or in full screen, but the app's children still have it:
    // a full-screen Zoom 7.2.5 meeting read as out of sight after 13 s and was never read again (#230), while its
    // children showed the meeting window the whole call
    let kids = ((axAttr(app, kAXChildrenAttribute) as? [AXUIElement]) ?? []).filter { k in
      (axText(axAttr(k, kAXRoleAttribute)) ?? "") == "AXWindow" && !all.contains { CFEqual($0, k) }
    }
    return (all + kids).filter { w in
      let ident = axText(axAttr(w, kAXIdentifierAttribute)) ?? "", title = axText(axAttr(w, kAXTitleAttribute)) ?? ""
      // while the person shares their screen Zoom hides the meeting window and shows its floating video window
      // ("zoom floating video window"), which still shows the tiles and who is talking
      return ident.hasPrefix("zm.meeting") || title.hasPrefix("Zoom Meeting") || title.hasPrefix("Zoom Webinar") || title == "zoom floating video window"
    }
  }
  // Teams keeps its chat and calendar in windows shaped like the call's: only a window with a call control (Leave,
  // Mute) is a call, so an open chat can't hide a call in another app (#72). The same controls as Linux (calls.rs).
  // Each window is asked for its page too, one cheap call each: that made Ardia build its page (#123), and the app-wide
  // ask alone left Teams with no Leave button (#138).
  if id.hasPrefix("com.microsoft.teams") {
    for w in all.prefix(8) { AXUIElementSetAttributeValue(w, "AXManualAccessibility" as CFString, kCFBooleanTrue) }
    return all.filter { hasCallControl($0) }
  }
  // a browser: only windows whose front tab is a Meet call, or Teams in a tab. Teams' chat and calendar tabs are titled
  // like its calls, so those need a call control too.
  return all.filter { w in
    let title = axText(axAttr(w, kAXTitleAttribute)) ?? ""
    if isMeetTitle(title) { return true }
    guard title.contains("Microsoft Teams") else { return false }
    // the Leave button is on the page, and Chrome builds the page only once the whole browser is asked
    askTree(app, r, force: true)
    AXUIElementSetAttributeValue(w, "AXManualAccessibility" as CFString, kCFBooleanTrue)
    return hasCallControl(w)
  }
}

/// The window number behind an accessibility window: private, but stable for years and used by window managers. Only
/// windows of the current desktop are listed by accessibility, so this is how a call window on another one is told apart
/// from one that closed.
@_silgen_name("_AXUIElementGetWindow")
func _AXUIElementGetWindow(_ element: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>) -> AXError
func windowNumber(_ w: AXUIElement) -> CGWindowID? {
  var id: CGWindowID = 0
  return _AXUIElementGetWindow(w, &id) == .success && id != 0 ? id : nil
}
/// the window numbers of each app's call windows at its last reading with a call
var callWindowNumbers: [pid_t: Set<CGWindowID>] = [:]
/// Whether a call window read before still exists while accessibility no longer lists it: on another desktop or a full
/// screen Space, not closed. A window that is listed but has lost its call controls (Teams after the call) is gone.
func callWindowOutOfSight(_ app: AXUIElement, _ pid: pid_t) -> Bool {
  guard let known = callWindowNumbers[pid], !known.isEmpty else { return false }
  let listed = Set(((axAttr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []).compactMap(windowNumber))
  let info = (CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]]) ?? []
  let alive = Set(info.compactMap { w -> CGWindowID? in
    guard (w[kCGWindowOwnerPID as String] as? Int) == Int(pid), let n = w[kCGWindowNumber as String] as? Int else { return nil }
    return CGWindowID(n)
  })
  // a closed window is forgotten
  callWindowNumbers[pid] = known.intersection(alive)
  return !known.intersection(alive).subtracting(listed).isEmpty
}

func watchCalls(every: Int, ids: [String]) -> Never {
  // the app closes stdin to stop the watch (and a crash closes it too)
  DispatchQueue.global().async { _ = FileHandle.standardInput.readDataToEndOfFile(); DispatchQueue.main.sync { resetTrees() }; exit(0) }
  // for every element; the limit set on one app counts for that app's own questions only
  AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), answerSeconds)
  var slowSaid = 0
  while true {
    let started = Date()
    readDeadline = started.addingTimeInterval(2)
    unanswered = false
    stalled = 0
    out(reading(ids, at: Int(started.timeIntervalSince1970 * 1000)))
    // a slow app (a big page) is read less often, so the reading never takes much of the Mac. But never less than about
    // every second and a half after a reading: a longer gap can hide a whole turn of someone who speaks. Time it only kept
    // us waiting is no work we gave it, so that is not paused for
    let took = Date().timeIntervalSince(started)
    if took > 1 && slowSaid < 5 {
      slowSaid += 1
      FileHandle.standardError.write(String(format: "a reading took %.1f s, %.1f s of it waiting for the app\n", took, stalled).data(using: .utf8)!)
    }
    // the run loop turns meanwhile, so the frontmost app stays current
    RunLoop.current.run(until: Date(timeIntervalSinceNow: max(Double(every) / 1000, min(1.5, max(0, took - stalled) * 2))))
  }
}

/// the apps asked about, at the last reading
var lastApps: [NSRunningApplication] = []
/// The frontmost of the apps asked about that shows a call, else the first one that does
func reading(_ ids: [String], at t: Int) -> [String: Any] {
  if !AXIsProcessTrusted() { return ["t": t, "error": "not-trusted"] }
  lastControlLook = ""
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  // the system's list of running apps can come back empty for a moment on a busy Mac
  let listed = ids.flatMap { NSRunningApplication.runningApplications(withBundleIdentifier: $0) }
  let apps = listed.isEmpty ? lastApps.filter { !$0.isTerminated } : listed
  lastApps = apps
  let running = apps.filter { $0.processIdentifier == front } + apps.filter { $0.processIdentifier != front }
  for r in running {
    guard let id = r.bundleIdentifier else { continue }
    let app = AXUIElementCreateApplication(r.processIdentifier)
    AXUIElementSetMessagingTimeout(app, answerSeconds)
    askTree(app, r)
    let wins = callWindows(app, r, id)
    if wins.isEmpty { continue }
    askTree(app, r, force: true)
    // Asking the whole browser can still leave only its tabs and sidebar; asking the window itself makes it build
    // the page. It is one cheap call, so every reading asks again.
    if chromium.contains(id) && !id.hasPrefix("com.microsoft.teams") {
      for w in wins.prefix(4) { AXUIElementSetAttributeValue(w, "AXManualAccessibility" as CFString, kCFBooleanTrue) }
    }
    callWindowNumbers[r.processIdentifier] = Set(wins.compactMap(windowNumber))
    let zoom = id == "us.zoom.xos"
    var budget = zoom ? 1500 : 4000
    let copying = Date(), stalledBefore = stalled
    let windows = wins.prefix(4).map { w -> [String: Any] in
      var o: [String: Any] = ["tree": axCopy(w, depth: 0, maxDepth: zoom ? 14 : 40, budget: &budget, zoom: zoom)]
      if let title = axText(axAttr(w, kAXTitleAttribute)) { o["title"] = title }
      if let x = axText(axAttr(w, kAXIdentifierAttribute)) { o["id"] = x }
      return o
    }
    // what was read is from when the app answered, which can be seconds after the reading began
    let read = Date().addingTimeInterval(-max(0, Date().timeIntervalSince(copying) - (stalled - stalledBefore)))
    return ["t": Int(read.timeIntervalSince1970 * 1000), "app": id, "windows": windows]
  }
  // no answer is not the same as no call, and says nothing about where the window is
  if unanswered { return ["t": t, "error": "the call app is too busy to answer"] }
  // how the windows were looked at, so a log can say why a call was missed
  var o: [String: Any] = ["t": t, "error": running.isEmpty ? "not-running" : lastControlLook.isEmpty ? "no-call-window" : "no-call-window (\(lastControlLook))"]
  // the call window is still there, out of accessibility's sight: on another desktop or in full screen
  if running.contains(where: { callWindowOutOfSight(AXUIElementCreateApplication($0.processIdentifier), $0.processIdentifier) }) { o["hidden"] = true }
  return o
}

let args = Array(CommandLine.arguments.dropFirst())
switch args.first {
case "mic-apps": out(micApps())
case "mic-watch" where args.count == 2: watchMic(every: max(200, Int(args[1]) ?? 1000))
case "call-watch" where args.count >= 3: watchCalls(every: max(100, Int(args[1]) ?? 400), ids: Array(args.dropFirst(2)))
default: fail("opendebrief-callwindow mic-apps | mic-watch MS | call-watch MS BUNDLE_ID...")
}
