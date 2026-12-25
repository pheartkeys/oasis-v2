// Hears what people say, phrase after phrase, for the Mac app and prints it as JSON, one object per line.
// Usage: oasis-listen [--locale en-US] [--file sound.aiff]    until stdin closes; tests play a file as the microphone
// On stdin, "pause" ignores the room and "next" drops the phrase being heard and starts on a new one. The
// microphone stays open meanwhile, so no words are lost and a Bluetooth headset doesn't keep switching.
// What people say goes to stdout only; nothing is logged or stored.
import AVFoundation
import Speech

func emit(_ message: [String: Any]) {
    let data = try! JSONSerialization.data(withJSONObject: message)
    FileHandle.standardOutput.write(data + Data([10]))
}

func fail(_ code: String) -> Never {
    emit(["type": "error", "code": code])
    exit(0)
}

func option(_ name: String) -> String? {
    let args = CommandLine.arguments
    guard let i = args.firstIndex(of: name), i + 1 < args.count else { return nil }
    return args[i + 1]
}

let locale = option("--locale") ?? "en-US"
let file = option("--file")

var heard = ""
var silence: DispatchWorkItem?
var recognizer: SFSpeechRecognizer?
var task: SFSpeechRecognitionTask?
var paused = false
/// Goes up with every phrase, so words that come late for an earlier one are dropped.
var phrase = 0
let engine = AVAudioEngine()

/// The request the microphone feeds. Sound arrives on a thread of its own, hence the lock.
var live: SFSpeechAudioBufferRecognitionRequest?
let lock = NSLock()

func feed(_ request: SFSpeechAudioBufferRecognitionRequest?) {
    lock.lock()
    live = request
    lock.unlock()
}

func hear(_ sound: AVAudioPCMBuffer) {
    lock.lock()
    live?.append(sound)
    lock.unlock()
}

/// The phrase is over.
func done() {
    if !heard.isEmpty { emit(["type": "final", "text": heard]) }
    nextPhrase()
}

func after(_ seconds: Double, _ run: @escaping () -> Void) {
    let mine = phrase
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { if mine == phrase { run() } }
}

/// Drops what was being heard and starts on a new phrase, unless paused.
func nextPhrase() {
    phrase += 1
    silence?.cancel()
    task?.cancel()
    task = nil
    heard = ""
    feed(nil)
    guard recognizer != nil, !paused else { return }
    let request = SFSpeechAudioBufferRecognitionRequest()
    recognize(request)
    feed(request)
    // Recognition can end after about a minute. Start afresh while it's quiet, or cut a very long phrase in two.
    after(40) { if heard.isEmpty { nextPhrase() } else { after(15) { done() } } }
}

func wait(_ seconds: Double) {
    silence?.cancel()
    let item = DispatchWorkItem { done() }
    silence = item
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: item)
}

func recognize(_ request: SFSpeechAudioBufferRecognitionRequest) {
    guard let recognizer else { return }
    let mine = phrase
    request.shouldReportPartialResults = true
    request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
    task = recognizer.recognitionTask(with: request) { result, error in
        DispatchQueue.main.async {
            guard mine == phrase else { return }
            if let result {
                let text = result.bestTranscription.formattedString
                if !text.isEmpty && text != heard {
                    heard = text
                    emit(["type": "partial", "text": text])
                    wait(1.2)
                }
                if result.isFinal { done() }
            } else if let error {
                // 1110 is the recognizer's "No speech detected".
                if !heard.isEmpty || (error as NSError).code == 1110 { return done() }
                fail("unavailable")
            }
        }
    }
}

func openMicrophone() {
    let input = engine.inputNode
    input.removeTap(onBus: 0)
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { fail("audio-capture") }
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { sound, _ in hear(sound) }
    engine.prepare()
    do { try engine.start() } catch { fail("audio-capture") }
}

/// Plays a sound file at its real speed, as if it came from the microphone.
func play(_ path: String) {
    guard let sound = try? AVAudioFile(forReading: URL(fileURLWithPath: path)) else { fail("audio-capture") }
    let format = sound.processingFormat
    Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { timer in
        guard let part = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(format.sampleRate / 10)),
              (try? sound.read(into: part)) != nil, part.frameLength > 0 else { return timer.invalidate() }
        hear(part)
    }
}

func ready() {
    guard let recognizer, !paused else { return }
    emit(["type": "ready", "onDevice": recognizer.supportsOnDeviceRecognition])
}

func listen() {
    guard let found = SFSpeechRecognizer(locale: Locale(identifier: locale)), found.isAvailable else {
        fail("unavailable")
    }
    recognizer = found
    if let file {
        play(file)
    } else {
        openMicrophone()
        // The engine stops when the microphone changes, such as when a headset connects.
        NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { _ in
            openMicrophone()
            nextPhrase()
        }
    }
    nextPhrase()
    ready()
}

// The app closes stdin to stop us, and so does the app dying.
DispatchQueue.global().async {
    while let line = readLine() {
        DispatchQueue.main.async {
            paused = line == "pause"
            nextPhrase()
            ready()
        }
    }
    exit(0)
}

SFSpeechRecognizer.requestAuthorization { status in
    DispatchQueue.main.async {
        guard status == .authorized else { fail("not-allowed") }
        if file != nil { return listen() }
        AVCaptureDevice.requestAccess(for: .audio) { allowed in
            DispatchQueue.main.async {
                guard allowed else { fail("not-allowed") }
                listen()
            }
        }
    }
}

RunLoop.main.run()
