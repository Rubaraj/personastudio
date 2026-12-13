// Runs in the browser's audio thread during a voice call. Turns the microphone (usually
// 48 kHz) into 16 kHz 16-bit mono PCM in 100 ms chunks, the format Nova Sonic listens to.
// Each chunk comes with its loudest level (0 to 1), for the on-screen microphone meter.
class MicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0; // fractional read position into the incoming audio
    this.chunk = new Int16Array(1600);
    this.filled = 0;
    this.peak = 0;
  }

  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    // Average the samples that fall into each 16 kHz slot (a simple low-pass and downsample).
    while (this.pos < input.length) {
      const start = Math.floor(this.pos);
      const end = Math.min(input.length, Math.floor(this.pos + this.ratio));
      let sum = 0;
      for (let i = start; i < Math.max(end, start + 1); i++) sum += input[i];
      const s = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
      this.chunk[this.filled++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (Math.abs(s) > this.peak) this.peak = Math.abs(s);
      if (this.filled === this.chunk.length) {
        this.port.postMessage({ pcm: this.chunk.buffer, level: this.peak }, [this.chunk.buffer]);
        this.chunk = new Int16Array(1600);
        this.filled = 0;
        this.peak = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= input.length;
    return true;
  }
}

registerProcessor("mic-processor", MicProcessor);
