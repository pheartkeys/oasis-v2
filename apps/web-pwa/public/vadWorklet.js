/**
 * Oasis v2 Layer 5 AudioWorklet Short-Time RMS Energy VAD Processor.
 * Loaded via relative URL (`new URL('./vadWorklet.js', window.location.href).href`)
 * strictly behind browser capability + non-file:// protocol guards.
 */
class OasisVadProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this._threshold = typeof opts.threshold === 'number' ? opts.threshold : 0.022;
    this._onsetQuanta = typeof opts.onsetQuanta === 'number' ? opts.onsetQuanta : 2;
    this._hangoverQuanta = typeof opts.hangoverQuanta === 'number' ? opts.hangoverQuanta : 85;
    this._speaking = false;
    this._onsetStreak = 0;
    this._hangoverRemaining = 0;

    this.port.onmessage = (ev) => {
      if (ev && ev.data && typeof ev.data.threshold === 'number') {
        this._threshold = ev.data.threshold;
      }
    };
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || channel.length === 0) return true;

    let sumSq = 0;
    for (let i = 0; i < channel.length; i++) {
      const sample = channel[i];
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / channel.length);
    const ts = typeof currentTime === 'number' ? currentTime : Date.now() / 1000;

    if (rms >= this._threshold) {
      if (!this._speaking) {
        this._onsetStreak += 1;
        // 2 x 128-frame quanta @ 48kHz = ~5.3ms (< 50ms speculative barge-in SLA)
        if (this._onsetStreak >= this._onsetQuanta) {
          this._speaking = true;
          this._hangoverRemaining = this._hangoverQuanta;
          this.port.postMessage({ type: 'vad_barge_in', rms, timestamp: ts });
        }
      } else {
        this._hangoverRemaining = this._hangoverQuanta;
      }
    } else if (this._speaking) {
      this._hangoverRemaining -= 1;
      if (this._hangoverRemaining <= 0) {
        this._speaking = false;
        this._onsetStreak = 0;
        this.port.postMessage({ type: 'vad_speech_end', timestamp: ts });
      }
    } else {
      this._onsetStreak = 0;
    }

    return true;
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('oasis-vad-processor', OasisVadProcessor);
}
