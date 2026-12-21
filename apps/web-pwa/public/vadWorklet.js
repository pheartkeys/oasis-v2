/**
 * Oasis v2 Lane 3 AudioWorklet VAD Processor (loaded via relative URL `./vadWorklet.js`).
 */
class OasisVadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._threshold = 0.025;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel && channel.length > 0) {
      let sum = 0;
      for (let i = 0; i < channel.length; i++) {
        sum += channel[i] * channel[i];
      }
      const rms = Math.sqrt(sum / channel.length);
      if (rms > this._threshold) {
        this.port.postMessage({ type: 'speech_detected', rms, timestamp: currentTime });
      }
    }
    return true;
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('oasis-vad-processor', OasisVadProcessor);
}
