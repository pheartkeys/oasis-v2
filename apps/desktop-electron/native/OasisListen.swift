// Hears one phrase for the Mac app and prints it as JSON, one object per line.
// Usage: oasis-listen [--locale en-US] [--file sound.aiff]
// What people say goes to stdout only; nothing is logged or stored.
import AVFoundation
import Speech

func emit(_ message: [String: Any]) {
    let data = try! JSONSerialization.data(withJSONObject: message)
    FileHandle.standardOutput.write(data + Data([10]))
}

func finish(_ message: [String: Any]) -> Never {
    emit(message)
    exit(0)
}

func fail(_ code: String) -> Never {
    finish(["type": "error", "code": code])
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
var task: SFSpeechRecognitionTask?
let engine = AVAudioEngine()

func done() -> Never {
    if heard.isEmpty { fail("no-speech") }
    finish(["type": "final", "text": heard])
}

func wait(_ seconds: Double) {
    silence?.cancel()
    let item = DispatchWorkItem { done() }
    silence = item
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: item)
}

func listen() {
    guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: locale)), recognizer.isAvailable else {
        fail("unavailable")
    }
    let request: SFSpeechRecognitionRequest
    let live = SFSpeechAudioBufferRecognitionRequest()
    if let file {
        guard FileManager.default.isReadableFile(atPath: file) else { fail("audio-capture") }
        request = SFSpeechURLRecognitionRequest(url: URL(fileURLWithPath: file))
    } else {
        request = live
    }
    request.shouldReportPartialResults = true
    request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition

    task = recognizer.recognitionTask(with: request) { result, error in
        DispatchQueue.main.async {
            if let result {
                let text = result.bestTranscription.formattedString
                if !text.isEmpty && text != heard {
                    heard = text
                    emit(["type": "partial", "text": text])
                    if file == nil { wait(1.2) }
                }
                if result.isFinal { done() }
            } else if let error {
                // 1110 is the recognizer's "No speech detected".
                if !heard.isEmpty || (error as NSError).code == 1110 { done() }
                fail("unavailable")
            }
        }
    }

    if file == nil {
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { fail("audio-capture") }
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in live.append(buffer) }
        engine.prepare()
        do { try engine.start() } catch { fail("audio-capture") }
    }
    emit(["type": "ready", "onDevice": recognizer.supportsOnDeviceRecognition])
    wait(8)
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { done() }
}

// The app closes stdin to stop us, and so does the app dying. Tests with --file have no one holding it.
if file == nil {
    DispatchQueue.global().async {
        while !FileHandle.standardInput.availableData.isEmpty {}
        exit(0)
    }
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
