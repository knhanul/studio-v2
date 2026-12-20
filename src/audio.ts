import { lines } from "./model.ts";
/**
 * Smoothly attenuates brief keyboard click transients around recorded Spacebar
 * tap timestamps (pre-keydown mechanical thump + post-keydown release clack)
 * using cosine ramps so no harsh digital click or dead-silence gap is introduced.
 */
export function suppressClicks(
  parts: Float32Array[],
  rate: number,
  times: number[],
) {
  const valid = times.filter((t) => Number.isFinite(t) && t > 0.05);
  if (!valid.length || !parts.length) return parts;
  const pre = Math.round(rate * 0.045);
  const post = Math.round(rate * 0.125);
  const ramp = Math.max(1, Math.round(rate * 0.025));
  const floor = 0.02; // -34 dB: removes key click while keeping faint natural room tone
  const windows = valid.map((t) => {
    const center = Math.round(t * rate);
    return {
      a: Math.max(0, center - pre),
      b: center + post,
      fadeOutEnd: Math.max(0, center - pre) + ramp,
      fadeInStart: Math.max(0, center + post - ramp),
    };
  });
  let offset = 0;
  return parts.map((part) => {
    const out = new Float32Array(part);
    const end = offset + out.length;
    for (const w of windows) {
      if (w.b <= offset || w.a >= end) continue;
      const from = Math.max(offset, w.a);
      const to = Math.min(end, w.b);
      for (let g = from; g < to; g++) {
        let gain = floor;
        if (g < w.fadeOutEnd) {
          const p = (g - w.a) / ramp;
          gain = floor + (1 - floor) * 0.5 * (1 + Math.cos(Math.PI * p));
        } else if (g > w.fadeInStart) {
          const p = (w.b - g) / ramp;
          gain = floor + (1 - floor) * 0.5 * (1 + Math.cos(Math.PI * p));
        }
        out[g - offset] *= gain;
      }
    }
    offset = end;
    return out;
  });
}
export function wav(parts: Float32Array[], rate: number) {
  const size = parts.reduce((n, p) => n + p.length * 2, 0);
  const v = new DataView(new ArrayBuffer(size + 44));
  const label = (i: number, s: string) =>
    [...s].forEach((x, j) => v.setUint8(i + j, x.charCodeAt(0)));
  const u = (i: number, n: number) => v.setUint32(i, n, true);
  label(0, "RIFF");
  u(4, size + 36);
  label(8, "WAVEfmt ");
  u(16, 16);
  u(20, 65537);
  u(24, rate);
  u(28, rate * 2);
  u(32, 1048578);
  label(36, "data");
  u(40, size);
  let j = 44;
  for (const part of parts)
    for (const x of part) {
      v.setInt16(j, Math.max(-32768, Math.min(32767, x * 32768)), true);
      j += 2;
    }
  return new Blob([v.buffer], { type: "audio/wav" });
}
// Live input level before recording, so a muted or wrong microphone shows up
// before the take. Reports a peak that falls back slowly, about ten times a second.
export async function monitor(id: string, level: (v: number) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: id ? { exact: id } : undefined,
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  ctx.createMediaStreamSource(stream).connect(analyser);
  void ctx.resume().catch(() => {});
  const buf = new Float32Array(analyser.fftSize);
  let shown = 0;
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let peak = 0;
    for (const x of buf) peak = Math.max(peak, Math.abs(x));
    shown = Math.max(peak, shown * 0.8);
    level(shown);
  }, 100);
  return () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
}
export async function input(
  id: string,
  level: (v: number, s: number) => void,
  onLost: () => void,
) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: id ? { exact: id } : undefined,
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  const ctx = new AudioContext();
  const close = () => {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
  const url =
    "data:text/javascript;charset=utf-8," +
    encodeURIComponent(`
 class Capture extends AudioWorkletProcessor{
 constructor(){super();this.b=new Float32Array(4096);this.i=0;this.port.onmessage=()=>{this.port.postMessage(this.b.slice(0,this.i));this.port.postMessage(null);this.done=true}}
 process([channels]){if(this.done)return false
 if(channels[0])for(const x of channels[0]){this.b[this.i++]=x;if(this.i===4096){this.port.postMessage(this.b);this.i=0}}
 return true}}
 registerProcessor('capture',Capture)`);
  try {
    await ctx.resume();
    await ctx.audioWorklet.addModule(url);
    const node = new AudioWorkletNode(ctx, "capture");
    const chunks: Float32Array[] = [];
    let count = 0;
    const finished = new Promise<void>(
      (resolve) =>
        (node.port.onmessage = ({ data }) => {
          if (data === null) {
            resolve();
            return;
          }
          chunks.push(data);
          count += data.length;
          let peak = 0;
          for (const x of data) peak = Math.max(peak, Math.abs(x));
          level(peak, count / ctx.sampleRate);
        }),
    );
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(ctx.destination);
    stream.getAudioTracks()[0].onended = onLost;
    return async (suppressTimes: number[] = []) => {
      node.port.postMessage("stop");
      await Promise.race([finished, new Promise((r) => setTimeout(r, 900))]);
      close();
      const cleaned = suppressTimes.length
        ? suppressClicks(chunks, ctx.sampleRate, suppressTimes)
        : chunks;
      return wav(cleaned, ctx.sampleRate);
    };
  } catch (e) {
    close();
    throw e;
  }
}
export async function analyze(blob: Blob, name: string, body: string) {
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const samples = audio.getChannelData(0);
    const peaks = Array.from({ length: 230 }, (_, i) => {
      let max = 0;
      for (
        let j = Math.floor((i * samples.length) / 230);
        j < ((i + 1) * samples.length) / 230;
        j++
      )
        max = Math.max(max, Math.abs(samples[j]));
      return max;
    });
    const type = blob.type.startsWith("audio/") ? blob.type : "audio/mpeg";
    const data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(blob.slice(0, blob.size, type));
    });
    return { data, name, seconds: audio.duration, peaks, cues: lines(body) };
  } finally {
    void ctx.close();
  }
}
