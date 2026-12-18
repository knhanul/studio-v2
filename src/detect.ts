import { measure } from "./board.ts";
export async function detect(data: string) {
  const ctx = new AudioContext();
  try {
    const raw = atob(data.split(",")[1]);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const buffer = await ctx.decodeAudioData(bytes.buffer);
    const samples = buffer.getChannelData(0);
    for (let ch = 1; ch < buffer.numberOfChannels; ch++) {
      const other = buffer.getChannelData(ch);
      for (let i = 0; i < samples.length; i++)
        if (Math.abs(other[i]) > Math.abs(samples[i])) samples[i] = other[i];
    }
    return measure(samples, buffer.sampleRate);
  } finally {
    void ctx.close();
  }
}
