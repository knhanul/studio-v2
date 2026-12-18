import { useEffect, useState } from "react";
import { mixAudio, rate } from "./sound.ts";
import type { Mix, sequence } from "./timeline.ts";
type Rows = ReturnType<typeof sequence>;
async function pcm(data: string, ctx: OfflineAudioContext, n: number) {
  const raw = atob(data.slice(data.indexOf(",") + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const buffer = await ctx.decodeAudioData(bytes.buffer);
  const a = buffer.getChannelData(0),
    b = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : a;
  const scale = buffer.numberOfChannels === 1 ? Math.SQRT1_2 : 1;
  const out = new Float32Array(Math.min(n, a.length) * 2);
  for (let i = 0; i < out.length / 2; i++) {
    out[i * 2] = scale * a[i];
    out[i * 2 + 1] = scale * b[i];
  }
  return out;
}
function stereoWav(data: Int16Array) {
  const v = new DataView(new ArrayBuffer(44));
  function tag(i: number, s: string) {
    for (let k = 0; k < s.length; k++) v.setUint8(i + k, s.charCodeAt(k));
  }
  const u = (i: number, n: number) => v.setUint32(i, n, true);
  tag(0, "RIFF");
  u(4, data.byteLength + 36);
  tag(8, "WAVEfmt ");
  u(16, 16);
  u(20, 131073);
  u(24, rate);
  u(28, rate * 4);
  u(32, 1048580);
  tag(36, "data");
  u(40, data.byteLength);
  return new Blob([v.buffer, data.buffer as ArrayBuffer], {
    type: "audio/wav",
  });
}
export function useSound(
  voice: string,
  bg: string | undefined,
  rows: Rows,
  m: Mix,
  enabled: boolean,
  mute = 0,
) {
  const [state, set] = useState<{
    url?: string;
    curve?: Float32Array;
    error?: string;
    voice?: number;
  }>({});
  const timing = JSON.stringify(rows.map((r) => [r.key, r.start, r.end]));
  useEffect(() => {
    let dead = false,
      url = "";
    set({});
    if (!enabled || !m.sound) return;
    const timer = setTimeout(async () => {
      try {
        const ctx = new OfflineAudioContext(2, 1, rate);
        const n = Math.round((rows.at(-1)!.end * rate) / 1000);
        const a = await pcm(voice, ctx, n);
        if (dead) return;
        const v = a.length === n * 2 ? a : new Float32Array(n * 2);
        if (v !== a) v.set(a);
        const b =
          bg &&
          rows.some((r) => (m.sound?.scenes[r.key]?.bed ?? "main") === "main")
            ? await pcm(bg, ctx, n)
            : undefined;
        if (dead) return;
        const result = mixAudio(v, b, rows, m, true, mute);
        url = URL.createObjectURL(stereoWav(result.out));
        set({ url, curve: result.curve, voice: result.voice });
      } catch {
        if (!dead)
          set({
            error: "음향을 준비하지 못했습니다. 낭송과 BGM 파일을 확인하세요.",
          });
      }
    }, 180);
    return () => {
      dead = true;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [
    voice,
    bg,
    timing,
    m.sound,
    m.volume,
    m.fadeIn,
    m.fadeOut,
    m.repeat,
    enabled,
    mute,
  ]);
  return state;
}
