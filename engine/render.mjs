import { freshSound, mixAudio, rate } from "../src/sound.ts";
import { readFile } from "node:fs/promises";
import {
  timing,
  resolveCaptionStyles,
  resolveCueLook,
} from "../src/lettering.ts";
import { paintWeather, weatherSize } from "../src/weather.ts";
import { transitionAt } from "../src/transitions.ts";
import { formatCaptionText } from "../src/model.ts";
import { photoFilters } from "./photo.mjs";
import { spawn } from "node:child_process";
import {
  rename,
  mkdtemp,
  rm,
  writeFile,
  link,
  copyFile,
  stat,
} from "node:fs/promises";
import { constants, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { plan } from "../src/exportPlan.ts";
import { videoAt } from "../src/timeline.ts";
export function encoder(root) {
  const local = join(
    root,
    process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg",
  );
  return existsSync(local) ? local : "ffmpeg";
}
// Everything render() asks of FFmpeg beyond the always-present basics.
const needs = {
  encoders: ["libx264", "aac"],
  filters: [
    "ass",
    "xfade",
    "zoompan",
    "gblur",
    "overlay",
    "amix",
    "alimiter",
    "sendcmd",
    "tpad",
    "rotate",
    "eq",
  ],
};
function query(bin, flag) {
  return new Promise((ok) => {
    let out = "";
    const proc = spawn(bin, ["-hide_banner", flag], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const timer = setTimeout(() => proc.kill("SIGKILL"), 15000);
    proc.stdout.on("data", (d) => (out += d));
    proc.on("error", () => ok(null));
    proc.on("close", (code) => {
      clearTimeout(timer);
      ok(code === 0 ? out : null);
    });
  });
}
// Checks before a long export whether this FFmpeg can finish one.
export async function inspect(bin) {
  const version = await query(bin, "-version");
  if (version === null) return { ok: false, version: "", missing: ["ffmpeg"] };
  const [encoders, filters] = await Promise.all([
    query(bin, "-encoders"),
    query(bin, "-filters"),
  ]);
  const has = (text, name) =>
    !!text && new RegExp("^\\s*\\S+\\s+" + name + "\\s", "m").test(text);
  const missing = [
    ...needs.encoders.filter((x) => !has(encoders, x)),
    ...needs.filters.filter((x) => !has(filters, x)),
  ];
  return {
    ok: !missing.length,
    version: (version.match(/version\s+(\S+)/) ?? [])[1] ?? "",
    missing,
  };
}
function stamp(seconds) {
  const n = Math.max(0, Math.round(seconds * 100)),
    two = (v) => String(Math.floor(v) % 60).padStart(2, "0");
  return (
    Math.floor(n / 360000) +
    ":" +
    two(n / 6000) +
    ":" +
    two(n / 100) +
    "." +
    String(n % 100).padStart(2, "0")
  );
}
export function captions({ mix: m, t, width: w, height: h, fps }, clip) {
  const fontFor = (face) =>
    face === "serif"
      ? process.platform === "win32"
        ? "Batang"
        : process.platform === "darwin"
          ? "AppleMyungjo"
          : "Noto Serif CJK KR"
      : process.platform === "win32"
        ? "Malgun Gothic"
        : process.platform === "darwin"
          ? "Apple SD Gothic Neo"
          : "Noto Sans CJK KR";
  const bgr = (hex) => hex.slice(1).match(/../g).reverse().join("");
  const marginX = Math.round(w * 0.05);
  const styleLine = (name, look) => {
    const lt = look.lettering;
    const sz = Math.round(((Math.min(w, h) * look.size) / 100) * 1.15);
    const al = { top: 8, bottom: 2, center: 5 }[look.position] ?? 2;
    const outline =
      lt && !look.box
        ? (sz * lt.outline) / 100
        : Math.max(1, Math.round(sz * (look.box ? 0.14 : 0.035)));
    const shadow = lt ? (sz * lt.shadow) / 100 : 0;
    const marginV = Math.round(h * ((lt?.margin ?? 7) / 100));
    return `Style: ${name},${fontFor(lt?.face)},${sz},&H00${bgr(look.color)},&H00FFFFFF,&H55000000,&H55000000,${lt?.bold === false ? 0 : -1},0,0,0,100,100,0,0,${look.box ? 3 : 1},${outline},${shadow},${al},${marginX},${marginX},${marginV},1`;
  };
  const customStyles = resolveCaptionStyles(m.captionStyles);
  const styleNameMap = new Map();
  const styleLines = [styleLine("Main", resolveCueLook(m, "body"))];
  customStyles.forEach((st, idx) => {
    const assName = "S" + idx;
    styleNameMap.set(st.id, assName);
    styleLines.push(styleLine(assName, resolveCueLook(m, st.id)));
  });
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${w}
PlayResY: ${h}
WrapStyle: 0
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${styleLines.join("\n")}
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const offset = clip.first / fps;
  return (
    head +
    t.cues
      .filter((c) => c.end > offset && c.start < offset + clip.count / fps)
      .map((c) => {
        const look = resolveCueLook(m, c.style);
        const st = look.lettering;
        const assStyle =
          look.styleId !== "body" && styleNameMap.has(look.styleId)
            ? styleNameMap.get(look.styleId)
            : "Main";
        const sz = Math.round(((Math.min(w, h) * look.size) / 100) * 1.15);
        const text = formatCaptionText(c.text)
          .replace(/[\x00-\x09\x0b-\x1f]/g, "")
          .replaceAll("\\", "＼")
          .replaceAll("{", "｛")
          .replaceAll("}", "｝")
          .replaceAll("\n", "\\N");
        let tags = "";
        if (st) {
          const len =
            Math.round(c.end * 100) * 10 - Math.round(c.start * 100) * 10;
          const { intro, outro } = timing(st, len);
          const blur = (sz * 0.12).toFixed(2);
          if (intro || outro) tags += `\\fad(${intro},${outro})`;
          if (intro && st.enter === "zoom")
            tags += `\\fscx88\\fscy88\\t(0,${intro},\\fscx100\\fscy100)`;
          if (intro && st.enter === "soft")
            tags += `\\blur${blur}\\t(0,${intro},\\blur0)`;
          if (outro && st.exit === "zoom")
            tags += `\\t(${len - outro},${len},\\fscx88\\fscy88)`;
          if (outro && st.exit === "soft")
            tags += `\\t(${len - outro},${len},\\blur${blur})`;
        }
        return (
          "Dialogue: 0," +
          stamp(c.start - (m.lettering ? 0 : offset)) +
          "," +
          stamp(c.end - (m.lettering ? 0 : offset)) +
          "," +
          assStyle +
          ",,0,0,0,," +
          (tags ? "{" + tags + "}" : "") +
          text +
          "\n"
        );
      })
      .join("")
  );
}
function visual(p, c) {
  const { width: w, height: h, fps } = p,
    { cut, asset: a, count } = c;
  const fill = cut.fit === "cover",
    video = a.kind === "video";
  const filters = [
    `scale=${w}:${h}:force_original_aspect_ratio=${fill ? "increase" : "decrease"}:force_divisible_by=2`,
    fill
      ? `crop=${w}:${h}`
      : `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=0x141b28`,
    "setsar=1",
  ];
  if (video) {
    const { rate } = videoAt(0, (c.end - c.start) / 1000, a.seconds, cut.mode);
    filters.push(
      "setpts=(PTS-STARTPTS)/" + rate,
      "fps=" + fps + ":round=up",
      "tpad=stop_mode=clone:stop_duration=" + (count / fps + 1),
    );
  } else {
    filters.push(...photoFilters(cut, count, w, h, fps));
  }
  filters.push("format=yuv420p");

  return filters.join(",");
}
// Hold the outgoing final frame, without captions, under the start of the next shot.
// No time is removed from either clip and narration is never crossfaded.
function transitionGraph(p, c, fx, keepTail) {
  const { fps, width: w, height: h } = p;
  const inputs = [],
    outputs = [];
  const base = visual(p, c);
  const weather = p.mix.weather?.[c.key];
  let layer;
  // Use narration time while applying ASS so an animation survives a shot boundary.
  const subtitle = !p.captions
    ? ""
    : p.mix.lettering
      ? `,settb=1/${fps},setpts=N+${c.first},ass=sub.ass,setpts=N`
      : ",ass=sub.ass";
  if (!weather && !fx.overlap && !fx.intro && !fx.outro && !keepTail)
    return { inputs, outputs, map: ["-map", "0:v:0", "-vf", base + subtitle] };
  let graph =
    "[0:v]" +
    base +
    ",trim=end_frame=" +
    c.count +
    ",settb=1/" +
    fps +
    ",setpts=N,fps=30";
  if (weather) {
    const [width, height] = weatherSize(w, h, weather);
    layer = {
      width,
      height,
      weather,
      frames: c.count,
      fps,
      seed: Number(c.id.slice(1)),
    };
    inputs.push(
      "-f",
      "rawvideo",
      "-pixel_format",
      "rgba",
      "-video_size",
      width + "x" + height,
      "-framerate",
      String(fps),
      "-i",
      "pipe:0",
    );
    // Overlay emits one frame per scene frame. Renumber instead of fps=30:
    // FFmpeg 6.x fps drops the last overlaid frame at end of stream.
    graph +=
      "[scene];[1:v]scale=" +
      w +
      ":" +
      h +
      ":flags=bilinear,format=yuva420p[weather];[scene][weather]overlay=shortest=1:format=yuv420,settb=1/" +
      fps +
      ",setpts=N";
  }
  if (fx.overlap) {
    inputs.push(
      "-f",
      "rawvideo",
      "-pix_fmt",
      "yuv420p",
      "-video_size",
      w + "x" + h,
      "-framerate",
      String(fps),
      "-i",
      "previous.yuv",
    );
    graph +=
      "[incoming];[" +
      (weather ? 2 : 1) +
      ":v]tpad=stop_mode=clone:stop=" +
      (fx.overlap + 1) +
      ",settb=1/" +
      fps +
      ",setpts=N,fps=30[held];[held][incoming]xfade=transition=" +
      fx.kind +
      ":duration=" +
      (fx.overlap / fps).toFixed(6) +
      ":offset=0,format=yuv420p";
  }
  if (fx.intro) graph += ",fade=t=in:s=0:n=" + fx.intro;
  if (fx.outro)
    graph +=
      ",fade=t=out:s=" + Math.max(0, c.count - 1 - fx.outro) + ":n=" + fx.outro;
  if (keepTail) {
    graph +=
      ",split=2[body][copy];[copy]trim=start_frame=" +
      (c.count - 1) +
      ":end_frame=" +
      c.count +
      ",setpts=PTS-STARTPTS[tail];[body]null";
    outputs.push(
      "-map",
      "[tail]",
      "-frames:v",
      "1",
      "-c:v",
      "rawvideo",
      "-threads",
      "1",
      "-pix_fmt",
      "yuv420p",
      "-f",
      "rawvideo",
      "next.yuv",
    );
  }
  graph += subtitle + "[picture]";
  return {
    inputs,
    layer,
    outputs,
    map: [
      "-filter_complex_threads",
      "2",
      "-filter_complex",
      graph,
      "-map",
      "[picture]",
    ],
  };
}
function run(bin, dir, args, signal, update, layer) {
  signal.throwIfAborted();
  return new Promise((ok, fail) => {
    const proc = spawn(
      bin,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-xerror",
        "-progress",
        "pipe:1",
        "-nostats",
        "-filter_threads",
        "2",
        ...args,
      ],
      {
        cwd: dir,
        windowsHide: true,
        stdio: [layer ? "pipe" : "ignore", "pipe", "pipe"],
      },
    );
    // null: FFmpeg gave no frame count (6.x omits it when video is only copied).
    let encoded = null;
    let err = "",
      buffer = "";
    const stop = () => proc.kill("SIGKILL");
    signal.addEventListener("abort", stop, { once: true });
    if (layer && proc.stdin) {
      const { width, height, weather, frames, fps, seed } = layer;
      const bytes = new Uint8ClampedArray(width * height * 4);
      const chunk = Buffer.from(bytes.buffer);
      let frame = 0;
      // Wait for each write before reusing the frame buffer.
      function write(error) {
        if (error || signal.aborted || proc.stdin.destroyed) return;
        if (frame === frames) {
          proc.stdin.end();
          return;
        }
        try {
          paintWeather(bytes, width, height, weather, frame++ / fps, seed);
          proc.stdin.write(chunk, write);
        } catch (e) {
          stop();
          fail(e);
        }
      }
      proc.stdin.on("error", () => {
        /* FFmpeg failure is reported by close. */
      });
      write();
    }
    proc.stderr.on("data", (d) => {
      err = (err + d).slice(-1500);
    });
    proc.stdout.on("data", (d) => {
      const lines = (buffer + d).split("\n");
      buffer = lines.pop();
      for (const s of lines) {
        if (/^frame=/.test(s)) encoded = Number(s.slice(6));
        if (/^out_time_us=\d+/.test(s)) update(Number(s.split("=")[1]) / 1e6);
      }
    });
    proc.on("error", (e) =>
      fail(
        Error(
          e.code === "ENOENT"
            ? "FFmpeg를 찾지 못했습니다. 앱 폴더에 ffmpeg.exe를 넣거나 PATH를 확인하세요."
            : e.message,
        ),
      ),
    );
    proc.on("close", (code) => {
      signal.removeEventListener("abort", stop);
      if (signal.aborted) fail(signal.reason);
      else if (code !== 0) fail(Error("FFmpeg 출력 실패 · " + err.trim()));
      else ok(encoded);
    });
  });
}
const input = [
  "-protocol_whitelist",
  "file",
  "-format_whitelist",
  "mov,matroska,webm,wav,mp3,ogg,flac,aac,png_pipe,jpeg_pipe,webp_pipe,image2,mp4,m4a,3gp,3g2,mj2",
];
async function store(dir, name, data) {
  const split = data.indexOf(",");
  if (split < 0) throw Error("파일 본문을 확인하세요.");
  await writeFile(
    join(dir, name),
    Buffer.from(data.slice(split + 1), "base64"),
  );
}
export async function render(
  request,
  dest,
  {
    bin = "ffmpeg",
    signal = new AbortController().signal,
    progress = () => {},
  } = {},
) {
  const p = plan(request),
    { frames, fps, t, mix, music, clips } = p;
  const path = resolve(dest);
  if (!/\.mp4$/i.test(path) || existsSync(path))
    throw Error("새 MP4 파일 이름을 선택하세요. 기존 파일은 유지됩니다.");
  signal.throwIfAborted();
  const dir = await mkdtemp(join(dirname(path), ".nuni-"));
  let last = -1;
  function report(value, label) {
    const n = Math.min(100, Math.max(last, Math.floor(value)));
    if (n !== last) {
      last = n;
      progress(n, label);
    }
  }
  try {
    const list = [];
    const fx = clips.map((c, i) =>
      transitionAt(mix.transitions, c.key, i, i === clips.length - 1, c.count),
    );
    for (const [i, c] of clips.entries()) {
      const keep = !!fx[i + 1]?.overlap;
      const graph = transitionGraph(p, c, fx[i], keep);
      signal.throwIfAborted();
      const a = c.asset,
        file = c.id + ".mp4";
      const label = c.id + " · 화면 합성";
      report((90 * c.first) / frames, label);
      await store(dir, "source", a.data);
      if (p.captions) await writeFile(join(dir, "sub.ass"), captions(p, c));
      const loop =
        a.kind === "video" && c.cut.mode === "loop"
          ? ["-stream_loop", "-1"]
          : [];
      const count = await run(
        bin,
        dir,
        [
          ...input,
          ...loop,
          "-i",
          "source",
          ...graph.inputs,
          ...graph.map,
          "-an",
          "-frames:v",
          String(c.count),
          "-c:v",
          "libx264",
          "-threads",
          "4",
          "-preset",
          "veryfast",
          "-crf",
          "18",
          "-bf",
          "0",
          "-g",
          "60",
          "-video_track_timescale",
          "90000",
          file,
          ...graph.outputs,
        ],
        signal,
        (s) =>
          report((90 * (c.first + Math.min(c.count, s * fps))) / frames, label),
        graph.layer,
      );
      if (count !== c.count)
        throw Error(
          c.id + " 영상 길이가 맞지 않습니다. 원본 파일을 확인하세요.",
        );
      if (keep) {
        await rm(join(dir, "previous.yuv"), { force: true });
        await rename(join(dir, "next.yuv"), join(dir, "previous.yuv"));
      }
      list.push("file " + file, "duration " + (c.count / fps).toFixed(9));
    }
    report(90, "낭송 및 배경음악 합성");
    await writeFile(join(dir, "list.txt"), list.join("\n") + "\n");
    await store(dir, "voice", t.data);
    const args = [
      "-f",
      "concat",
      "-safe",
      "1",
      "-i",
      "list.txt",
      ...input,
      "-i",
      "voice",
    ];
    let af =
      "[1:a:0]aresample=48000,asetpts=PTS-STARTPTS,apad,atrim=duration=" +
      t.seconds +
      "[v]";
    if (mix.sound || (music && mix.volume)) {
      const effectiveMix = mix.sound ? mix : { ...mix, sound: freshSound() };
      const n = Math.round(t.seconds * rate);
      async function decode(name) {
        await run(
          bin,
          dir,
          [
            ...input,
            "-i",
            name,
            "-vn",
            "-t",
            String(t.seconds),
            "-ar",
            String(rate),
            "-ac",
            "2",
            "-f",
            "f32le",
            name + ".raw",
          ],
          signal,
          () => {},
        );
        const buf = await readFile(join(dir, name + ".raw"));
        return new Float32Array(
          buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        );
      }
      const raw = await decode("voice");
      const voice = raw.length === n * 2 ? raw : new Float32Array(n * 2);
      if (voice !== raw) voice.set(raw.subarray(0, n * 2));
      if (music) await store(dir, "music", music.data);
      const bg = music ? await decode("music") : undefined;
      const { out } = mixAudio(voice, bg, clips, effectiveMix, p.includeSound);
      signal.throwIfAborted();
      await writeFile(join(dir, "mix.raw"), Buffer.from(out.buffer));
      args.splice(
        6,
        args.length - 6,
        "-f",
        "s16le",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-i",
        "mix.raw",
      );
      af += ";[v]anull[out]";
    } else af += ";[v]anull[out]";
    args.push(
      "-filter_complex",
      af,
      "-map",
      "0:v:0",
      "-map",
      "[out]",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      "result.mp4",
    );
    const written = await run(bin, dir, args, signal, (s) =>
      report(90 + Math.min(9, (9 * s) / t.seconds), "음성 합성 및 MP4 저장"),
    );
    signal.throwIfAborted();
    const muxed =
      written ??
      (await run(
        bin,
        dir,
        [...input, "-i", "result.mp4", "-map", "0:v:0", "-f", "null", "-"],
        signal,
        () => {},
      ));
    if (muxed !== frames) throw Error("완성 영상의 프레임 수가 맞지 않습니다.");
    const result = join(dir, "result.mp4");
    if (!(await stat(result)).size) throw Error("출력 결과가 비어 있습니다.");
    try {
      await link(result, path);
    } catch (e) {
      if (
        !["EPERM", "ENOTSUP", "EOPNOTSUPP", "EXDEV", "ENOSYS"].includes(e.code)
      )
        throw e;
      await copyFile(result, path, constants.COPYFILE_EXCL);
    }
    report(100, "저장 완료");
    return path;
  } finally {
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 150,
    });
  }
}
