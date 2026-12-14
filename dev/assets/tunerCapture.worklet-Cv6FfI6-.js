// Accumulates microphone samples into 4410-sample frames for the autocorrelation detector.
// The processor returns silence. Its output is connected only so the audio graph keeps running.

const frameSize = 4410;

class TunerMicrophoneCapture extends AudioWorkletProcessor {
  frame = new Float32Array(frameSize);
  used = 0;

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) {
      this.used = 0;
      return true;
    }

    let offset = 0;
    while (offset < samples.length) {
      const frame = this.frame;
      const count = Math.min(samples.length - offset, frame.length - this.used);
      frame.set(count === samples.length ? samples : samples.subarray(offset, offset + count), this.used);
      this.used += count;
      offset += count;

      if (this.used === frame.length) {
        this.frame = new Float32Array(frameSize);
        this.used = 0;
        this.port.postMessage(frame, [frame.buffer]);
      }
    }

    return true;
  }
}

registerProcessor('chords-tuner-capture', TunerMicrophoneCapture);
