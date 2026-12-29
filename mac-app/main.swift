import AppKit
import ApplicationServices
import Carbon
import ScreenCaptureKit
import Vision

// The eyes and hands of MyJarvis. A small app of its own, so the two macOS
// permissions belong to it alone. It decides nothing and keeps nothing: MyJarvis
// starts it, sends one step at a time over a socket in a private folder, and it
// quits after two idle minutes or when MyJarvis closes the socket.

struct Fail: Error { let code: String; init(_ code: String) { self.code = code } }
typealias Fields = [String: Any]

// Second lock, also when the request comes from somewhere else: apps that hold
// secrets, approve things or run commands never get input from here.
let closed: Set<String> = [
  "com.apple.Terminal", "com.googlecode.iterm2", "dev.warp.Warp-Stable", "com.mitchellh.ghostty", "net.kovidgoyal.kitty",
  "org.alacritty", "com.github.wez.wezterm", "co.zeit.hyper", "com.apple.systempreferences", "com.apple.Passwords",
  "com.apple.keychainaccess", "com.apple.SecurityAgent", "com.apple.ScriptEditor2", "com.apple.Automator", "com.apple.shortcuts",
  "com.apple.DiskUtility", "com.apple.MigrateAssistant", "com.apple.ScreenSharing", "com.apple.ScreenContinuity",
  "com.anthropic.claudefordesktop", "com.openai.chat", "com.openai.codex", "com.todesktop.230313mzl4w4u92",
  "com.1password.1password", "com.agilebits.onepassword7", "com.bitwarden.desktop", "com.lastpass.LastPass", "com.dashlane.dashlanephonefinal",
]
func allowed(_ pid: pid_t) throws {
  guard AXIsProcessTrusted() else { throw Fail("access") }
  guard let id = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier, !closed.contains(id) else { throw Fail("closed") }
}

// MARK: Reading controls

func value(_ el: AXUIElement, _ name: String) -> CFTypeRef? {
  var out: CFTypeRef?
  return AXUIElementCopyAttributeValue(el, name as CFString, &out) == .success ? out : nil
}
func element(_ ref: CFTypeRef?) -> AXUIElement? {
  guard let ref, CFGetTypeID(ref) == AXUIElementGetTypeID() else { return nil }
  return (ref as! AXUIElement)
}
func elements(_ ref: CFTypeRef?) -> [AXUIElement] { (ref as? [AnyObject])?.compactMap { element($0) } ?? [] }
func rect(_ position: CFTypeRef?, _ size: CFTypeRef?) -> CGRect? {
  guard let position, let size, CFGetTypeID(position) == AXValueGetTypeID(), CFGetTypeID(size) == AXValueGetTypeID() else { return nil }
  var p = CGPoint.zero, s = CGSize.zero
  guard AXValueGetValue(position as! AXValue, .cgPoint, &p), AXValueGetValue(size as! AXValue, .cgSize, &s), s.width > 0, s.height > 0 else { return nil }
  return CGRect(origin: p, size: s)
}
func frame(_ el: AXUIElement) -> CGRect? { rect(value(el, "AXPosition"), value(el, "AXSize")) }
func several(_ el: AXUIElement, _ names: [String]) -> [CFTypeRef?] {
  var out: CFArray?
  guard AXUIElementCopyMultipleAttributeValues(el, names as CFArray, AXCopyMultipleAttributeOptions(), &out) == .success,
    let list = out as? [AnyObject], list.count == names.count else { return names.map { _ in nil } }
  return list.map { ref in
    if CFGetTypeID(ref) == AXValueGetTypeID(), AXValueGetType(ref as! AXValue) == .axError { return nil }
    return ref as CFTypeRef
  }
}
func clean(_ ref: CFTypeRef?) -> String {
  guard let text = ref as? String else { return "" }
  let one = text.split(whereSeparator: { $0.isWhitespace || $0.isNewline }).joined(separator: " ")
  return one.count <= 96 ? one : ""
}
// The words inside a link or button that has no name of its own.
func inner(_ el: AXUIElement, _ depth: Int = 0) -> String {
  if depth > 4 { return "" }
  var parts: [String] = []
  for child in elements(value(el, "AXChildren")).prefix(12) {
    let v = several(child, ["AXRole", "AXValue", "AXDescription", "AXTitle"])
    let own = v[0] as? String == "AXStaticText" ? clean(v[1]) : [clean(v[3]), clean(v[2])].first { !$0.isEmpty } ?? ""
    parts.append(own.isEmpty ? inner(child, depth + 1) : own)
  }
  let text = parts.filter { !$0.isEmpty }.joined(separator: " ")
  return text.count <= 96 ? text : ""
}
let roles = ["AXButton": "button", "AXPopUpButton": "button", "AXMenuButton": "button", "AXLink": "link", "AXCheckBox": "checkbox", "AXSwitch": "switch",
  "AXRadioButton": "radio", "AXTab": "tab", "AXTabButton": "tab", "AXMenuItem": "menuitem"]
struct Seen { let el: AXUIElement; let role: String; let name: String; let frame: CGRect; let pid: pid_t; let window: String }
let wanted = ["AXRole", "AXSubrole", "AXTitle", "AXDescription", "AXPosition", "AXSize", "AXEnabled", "AXChildren"]
func describe(_ el: AXUIElement) -> (role: String, name: String, frame: CGRect, on: Bool)? {
  let v = several(el, wanted)
  guard let role = v[0] as? String, let kind = roles[role], let area = rect(v[4], v[5]) else { return nil }
  let sub = v[1] as? String ?? ""
  var name = [clean(v[2]), clean(v[3])].first { !$0.isEmpty } ?? ""
  if name.isEmpty { name = inner(el) }
  if name.isEmpty, let title = element(value(el, "AXTitleUIElement")) { name = clean(value(title, "AXValue")) }
  return (sub == "AXTabButton" ? "tab" : sub == "AXSwitch" ? "switch" : kind, name, area, (v[6] as? Bool) ?? true)
}

final class Memory {
  // Identities last only while this process lives.
  private var known: [(el: AXUIElement, id: String)] = []
  func id(_ el: AXUIElement) -> String {
    if let i = known.firstIndex(where: { CFEqual($0.el, el) }) {
      let hit = known.remove(at: i)
      known.insert(hit, at: 0)
      return hit.id
    }
    known.insert((el, UUID().uuidString), at: 0)
    if known.count > 12 { known.removeLast() }
    return known[0].id
  }
}
let windows = Memory(), fields = Memory()
var seen: [String: Seen] = [:]
var pictures: [String: (image: CGImage, frame: CGRect, pid: pid_t)] = [:]

func window(_ pid: pid_t) -> AXUIElement? {
  let app = AXUIElementCreateApplication(pid)
  // Apps made with Electron only describe their window when asked to.
  AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
  return element(value(app, "AXFocusedWindow")) ?? element(value(app, "AXMainWindow")) ?? elements(value(app, "AXWindows")).first
}
func box(_ r: CGRect) -> Fields { ["x": r.minX, "y": r.minY, "width": r.width, "height": r.height] }

func focus(_ pid: pid_t) throws -> Any {
  guard AXIsProcessTrusted() else { throw Fail("access") }
  guard let win = window(pid), let area = frame(win) else { return NSNull() }
  var out: Fields = ["window": windows.id(win), "frame": box(area)]
  if let el = element(value(AXUIElementCreateApplication(pid), "AXFocusedUIElement")) {
    let role = value(el, "AXRole") as? String ?? ""
    if value(el, "AXSubrole") as? String == "AXSecureTextField" { throw Fail("secret") }
    if ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"].contains(role) { out["field"] = ["id": fields.id(el)] }
  }
  return out
}

func snapshot(_ pid: pid_t) throws -> Any {
  guard AXIsProcessTrusted() else { throw Fail("access") }
  guard let top = window(pid), let area = frame(top) else { return NSNull() }
  let id = windows.id(top)
  // An open sheet blocks the window behind it.
  let root = elements(value(top, "AXChildren")).first { value($0, "AXRole") as? String == "AXSheet" } ?? top
  let deadline = Date().addingTimeInterval(3)
  var queue = [root], next = 0, list: [Fields] = [], partial = false
  seen = [:]
  while next < queue.count {
    if next > 6000 || Date() > deadline { partial = true; break }
    let el = queue[next]
    next += 1
    let v = several(el, wanted)
    guard let role = v[0] as? String else { continue }
    let spot = rect(v[4], v[5])
    // Parts of a page scrolled out of sight are not read.
    if let spot, !spot.intersects(area) { continue }
    if roles[role] != nil, let spot, let d = describe(el) {
      if d.on, !d.name.isEmpty, area.contains(CGPoint(x: spot.midX, y: spot.midY)) {
        let key = UUID().uuidString
        seen[key] = Seen(el: el, role: d.role, name: d.name, frame: spot, pid: pid, window: id)
        var row = box(spot)
        row["id"] = key; row["role"] = d.role; row["name"] = d.name
        list.append(row)
      }
      continue
    }
    queue.append(contentsOf: elements(v[7]))
  }
  return ["window": id, "controls": list, "partial": partial] as Fields
}

// The same control, with the same name, in the same place and window.
func matches(_ id: String) -> Seen? {
  guard let old = seen[id], let win = window(old.pid), windows.id(win) == old.window, let now = describe(old.el), now.on else { return nil }
  let near = abs(now.frame.midX - old.frame.midX) < 2 && abs(now.frame.midY - old.frame.midY) < 2
  return near && now.name == old.name && now.role == old.role ? old : nil
}
func press(_ id: String) throws -> Any {
  guard let hit = matches(id) else { return false }
  try allowed(hit.pid)
  switch AXUIElementPerformAction(hit.el, "AXPress" as CFString) {
  case .success: return true
  case .cannotComplete: return "sent"
  default: return false
  }
}

// MARK: Pointer and keys

// Who would really receive a click there. Another window may be on top.
func owner(_ point: CGPoint) -> pid_t? {
  var hit: AXUIElement?
  guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(point.x), Float(point.y), &hit) == .success, var el = hit else { return nil }
  for _ in 0..<80 {
    if value(el, "AXRole") as? String == "AXApplication" { break }
    guard let up = element(value(el, "AXParent")) else { break }
    el = up
  }
  var pid: pid_t = 0
  return AXUIElementGetPid(el, &pid) == .success ? pid : nil
}
func pointer() -> CGPoint { CGEvent(source: nil)?.location ?? .zero }
func held(_ point: CGPoint) throws {
  let now = pointer()
  if abs(now.x - point.x) > 3 || abs(now.y - point.y) > 3 { throw Fail("control") }
}
func front(_ pid: pid_t) throws {
  guard value(AXUIElementCreateApplication(pid), "AXFrontmost") as? Bool == true else { throw Fail("changed") }
}
func mouse(_ type: CGEventType, _ point: CGPoint) {
  CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
}
func move(_ pid: pid_t, _ point: CGPoint) throws {
  try front(pid)
  guard owner(point) == pid else { throw Fail("changed") }
  mouse(.mouseMoved, point)
  usleep(80000)
  try held(point)
}
func click(_ pid: pid_t, _ point: CGPoint) throws -> Any {
  try allowed(pid)
  try move(pid, point)
  try front(pid)
  mouse(.leftMouseDown, point)
  usleep(40000)
  mouse(.leftMouseUp, point)
  return true
}
func scroll(_ pid: pid_t, _ point: CGPoint, _ dy: Double) throws -> Any {
  guard AXIsProcessTrusted() else { throw Fail("access") }
  try move(pid, point)
  for _ in 0..<6 {
    try held(point)
    try front(pid)
    CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: Int32(-dy / 6), wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap)
    usleep(16000)
  }
  return true
}
func type(_ pid: pid_t, _ text: String) throws -> Any {
  try allowed(pid)
  guard !text.isEmpty, text.count <= 500, text.rangeOfCharacter(from: .controlCharacters.union(.newlines)) == nil else { throw Fail("text") }
  for char in text {
    if IsSecureEventInputEnabled() { throw Fail("secret") }
    try front(pid)
    let units = Array(String(char).utf16)
    for down in [true, false] {
      let key = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down)
      key?.flags = []
      key?.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
      // Straight to the app, so a sudden change of window cannot take the text.
      key?.postToPid(pid)
    }
    usleep(6000)
  }
  return true
}
// The only shortcut there is: Command T, a new tab.
func tab(_ pid: pid_t) throws -> Any {
  try allowed(pid)
  try front(pid)
  for down in [true, false] {
    let key = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(kVK_ANSI_T), keyDown: down)
    key?.flags = .maskCommand
    key?.post(tap: .cghidEventTap)
  }
  return true
}

// MARK: Pictures, only of the window asked about

func shot(_ pid: pid_t) async throws -> (CGImage, CGRect) {
  guard CGPreflightScreenCaptureAccess() else { throw Fail("screen") }
  guard let id = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier, !closed.contains(id) else { throw Fail("closed") }
  guard let win = window(pid), let area = frame(win) else { throw Fail("window") }
  let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
  func gap(_ w: SCWindow) -> CGFloat { abs(w.frame.minX - area.minX) + abs(w.frame.minY - area.minY) + abs(w.frame.width - area.width) + abs(w.frame.height - area.height) }
  guard let match = content.windows.filter({ $0.owningApplication?.processID == pid && gap($0) < 12 }).min(by: { gap($0) < gap($1) }) else { throw Fail("window") }
  let filter = SCContentFilter(desktopIndependentWindow: match), setup = SCStreamConfiguration()
  setup.width = Int(match.frame.width * CGFloat(filter.pointPixelScale))
  setup.height = Int(match.frame.height * CGFloat(filter.pointPixelScale))
  setup.showsCursor = false
  setup.ignoreShadowsSingleWindow = true
  return (try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: setup), match.frame)
}
func capture(_ pid: pid_t) async throws -> Any {
  let (image, area) = try await shot(pid), id = UUID().uuidString
  pictures = [id: (image, area, pid)]
  return ["capture": id, "frame": box(area)] as Fields
}
func canvas(_ width: Int, _ height: Int) throws -> CGContext {
  guard let c = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { throw Fail("failed") }
  c.interpolationQuality = .high
  return c
}
func encode(_ image: CGImage) throws -> String {
  guard let data = NSBitmapImageRep(cgImage: image).representation(using: .jpeg, properties: [.compressionFactor: 0.8]) else { throw Fail("failed") }
  return "data:image/jpeg;base64," + data.base64EncodedString()
}
func picture(_ id: String) throws -> Any {
  guard let p = pictures[id] else { throw Fail("changed") }
  let scale = min(1, 1440 / Double(max(p.image.width, p.image.height)))
  let c = try canvas(Int(Double(p.image.width) * scale), Int(Double(p.image.height) * scale))
  c.draw(p.image, in: CGRect(x: 0, y: 0, width: c.width, height: c.height))
  return try encode(c.makeImage()!)
}
func around(_ image: CGImage, _ x: Double, _ y: Double, _ width: Double, _ height: Double) -> CGImage? {
  let cx = x / 1000 * Double(image.width), cy = y / 1000 * Double(image.height)
  let area = CGRect(x: cx - width / 2, y: cy - height / 2, width: width, height: height)
    .intersection(CGRect(x: 0, y: 0, width: image.width, height: image.height)).integral
  return area.isEmpty ? nil : image.cropping(to: area)
}
// What Edson sees before he says yes: the spot, with a ring around it.
func patch(_ id: String, _ x: Double, _ y: Double) throws -> Any {
  guard let p = pictures[id] else { throw Fail("changed") }
  let unit = Double(p.image.width) / p.frame.width
  let c = try canvas(p.image.width, p.image.height)
  c.draw(p.image, in: CGRect(x: 0, y: 0, width: c.width, height: c.height))
  let r = 22 * unit
  c.setStrokeColor(CGColor(red: 1, green: 0.2, blue: 0.2, alpha: 1))
  c.setLineWidth(3 * unit)
  c.strokeEllipse(in: CGRect(x: x / 1000 * Double(c.width) - r, y: Double(c.height) - y / 1000 * Double(c.height) - r, width: 2 * r, height: 2 * r))
  guard let full = c.makeImage(), let part = around(full, x, y, 420 * unit, 220 * unit) else { throw Fail("failed") }
  return try encode(part)
}
func tones(_ image: CGImage) throws -> [UInt8] {
  let side = 32
  var out = [UInt8](repeating: 0, count: side * side)
  guard let c = CGContext(data: &out, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0) else { throw Fail("failed") }
  c.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
  return out
}
// Right before the click: is the spot he approved still the same?
func still(_ id: String, _ x: Double, _ y: Double) async throws -> Any {
  guard let p = pictures[id] else { return false }
  let (image, area) = try await shot(p.pid)
  guard area == p.frame, image.width == p.image.width, image.height == p.image.height else { return false }
  let unit = Double(image.width) / area.width
  guard let a = around(p.image, x, y, 90 * unit, 40 * unit), let b = around(image, x, y, 90 * unit, 40 * unit) else { return false }
  let one = try tones(a), two = try tones(b)
  return zip(one, two).reduce(0) { $0 + abs(Int($1.0) - Int($1.1)) } / one.count < 14
}
// Reads the window's text on this Mac and returns where the wanted words are.
func words(_ id: String, _ name: String) throws -> Any {
  guard let p = pictures[id] else { throw Fail("changed") }
  let ask = VNRecognizeTextRequest()
  ask.recognitionLevel = .accurate
  ask.recognitionLanguages = ["pt-BR", "en-US"]
  ask.usesLanguageCorrection = false
  try VNImageRequestHandler(cgImage: p.image).perform([ask])
  var out: [Fields] = []
  for line in ask.results ?? [] {
    guard let text = line.topCandidates(1).first,
      let range = text.string.range(of: name, options: [.caseInsensitive, .diacriticInsensitive]),
      let area = try? text.boundingBox(for: range)?.boundingBox else { continue }
    out.append(["name": text.string, "x": area.midX * 1000, "y": (1 - area.midY) * 1000])
  }
  return out
}

// MARK: Requests

func run(_ data: Fields) async throws -> Any {
  let pid = pid_t((data["pid"] as? NSNumber)?.int32Value ?? 0)
  func number(_ key: String) throws -> Double {
    guard let n = (data[key] as? NSNumber)?.doubleValue, n.isFinite else { throw Fail("op") }
    return n
  }
  func string(_ key: String) throws -> String {
    guard let s = data[key] as? String else { throw Fail("op") }
    return s
  }
  func point() throws -> CGPoint { CGPoint(x: try number("x"), y: try number("y")) }
  switch data["op"] as? String {
  case "state": return ["access": AXIsProcessTrusted(), "screen": CGPreflightScreenCaptureAccess(), "secure": IsSecureEventInputEnabled()] as Fields
  case "ask": permissions(); return true
  case "focus": return try focus(pid)
  case "snapshot": return try snapshot(pid)
  case "matches": return matches(try string("control")) != nil
  case "press": return try press(try string("control"))
  case "display":
    var id: CGDirectDisplayID = 0, count: UInt32 = 0
    guard CGGetDisplaysWithPoint(try point(), 1, &id, &count) == .success, count > 0 else { throw Fail("display") }
    return box(CGDisplayBounds(id))
  case "click": return try click(pid, try point())
  case "scroll": return try scroll(pid, try point(), try number("dy"))
  case "type": return try type(pid, try string("text"))
  case "tab": return try tab(pid)
  case "capture": return try await capture(pid)
  case "picture": return try picture(try string("capture"))
  case "patch": return try patch(try string("capture"), try number("x"), try number("y"))
  case "still": return try await still(try string("capture"), try number("x"), try number("y"))
  case "words": return try words(try string("capture"), try string("name"))
  default: throw Fail("op")
  }
}
// Puts this app in the two lists in System Settings. Edson turns them on.
func permissions() {
  if !AXIsProcessTrusted() { _ = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary) }
  if !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess() }
}

final class Link {
  let fd: Int32
  init?(_ path: String) {
    fd = socket(AF_UNIX, SOCK_STREAM, 0)
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    let bytes = Array(path.utf8)
    guard fd >= 0, bytes.count < MemoryLayout.size(ofValue: address.sun_path) else { return nil }
    withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }
    let size = socklen_t(MemoryLayout<sockaddr_un>.size)
    guard withUnsafePointer(to: &address, { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(fd, $0, size) } }) == 0 else { return nil }
    var limit = timeval(tv_sec: 120, tv_usec: 0)
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &limit, socklen_t(MemoryLayout<timeval>.size))
    signal(SIGPIPE, SIG_IGN)
  }
  func serve() async {
    var rest = Data(), chunk = [UInt8](repeating: 0, count: 65536)
    while true {
      let n = read(fd, &chunk, chunk.count)
      if n <= 0 { return } // Closed, or two minutes without a request.
      rest.append(contentsOf: chunk[0..<n])
      if rest.count > 1_000_000 { return }
      while let end = rest.firstIndex(of: 10) {
        let line = rest[rest.startIndex..<end]
        rest = Data(rest[(end + 1)...])
        guard let data = (try? JSONSerialization.jsonObject(with: line)) as? Fields, let id = data["id"] else { return }
        var reply: Fields = ["id": id]
        do { reply["value"] = try await run(data) } catch { reply["error"] = (error as? Fail)?.code ?? "failed" }
        guard var out = try? JSONSerialization.data(withJSONObject: reply) else { return }
        out.append(10)
        let sent = out.withUnsafeBytes { raw -> Bool in
          var at = 0
          while at < raw.count {
            let n = write(fd, raw.baseAddress! + at, raw.count - at)
            if n <= 0 { return false }
            at += n
          }
          return true
        }
        if !sent { return }
      }
    }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 1)
if CommandLine.arguments.count > 1 {
  let folder = CommandLine.arguments[1]
  Task.detached {
    if let link = Link(folder + "/s") { await link.serve() }
    exit(0)
  }
} else {
  // Opened by hand: only asks for the permissions.
  permissions()
  DispatchQueue.main.asyncAfter(deadline: .now() + 20) { exit(0) }
}
app.run()
