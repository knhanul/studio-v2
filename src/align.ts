import { lines, type Cue } from "./model.ts";
export type Word = {
  word: string;
  start: number;
  end: number;
  probability?: number;
};
export type Candidate = Cue & { note: string; heard: string };
const clean = (s: string) =>
  Array.from(
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, ""),
  );
const round = (s: number) => Math.round(s * 1000) / 1000;
function originals(body: string) {
  const rows = lines(body);
  if (!rows.length) throw Error("작품 준비에서 원문을 입력하세요.");
  return rows;
}
export function parseWords(raw: unknown, total: number) {
  const obj = raw as {
    duration?: number;
    words?: Word[];
    segments?: { words: Word[] }[];
  };
  const list = Array.isArray(raw)
    ? raw
    : (obj?.words ?? obj?.segments?.flatMap((s) => s.words));
  if (obj?.duration != null && Math.abs(obj.duration - total) > 0.5)
    throw Error("인식 파일과 현재 테이크의 길이가 다릅니다.");
  if (!Array.isArray(list) || !list.length)
    throw Error(
      "인식된 단어가 없습니다. 음성 또는 단어 시각이 포함된 JSON을 확인하세요.",
    );
  let last = 0;
  return list.map((w): Word => {
    if (
      !w ||
      typeof w.word !== "string" ||
      ![w.start, w.end].every(Number.isFinite) ||
      w.start < 0 ||
      w.end <= w.start ||
      w.start < last - 0.03 ||
      w.end > total + 0.3 ||
      w.start >= total
    )
      throw Error("단어 시간과 녹음 길이가 맞지 않습니다.");
    const start = Math.max(last, w.start);
    last = Math.min(total, w.end);
    if (last <= start) throw Error("단어 시간이 겹칩니다.");
    return {
      word: w.word,
      start,
      end: last,
      probability: Number.isFinite(w.probability) ? w.probability : undefined,
    };
  });
}
// Sequence alignment on normalized characters. Keep original line text intact.
export function match(body: string, raw: unknown, total: number): Candidate[] {
  const rows = originals(body),
    words = parseWords(raw, total);
  const ref = rows.flatMap((row, i) =>
    clean(row.text).map((ch) => ({ ch, i })),
  );
  const heard = words.flatMap((w, i) => {
    const chars = clean(w.word);
    return chars.map((ch, j) => ({
      ch,
      i,
      start: w.start + ((w.end - w.start) * j) / chars.length,
      end: w.start + ((w.end - w.start) * (j + 1)) / chars.length,
    }));
  });
  const n = ref.length,
    m = heard.length;
  if (!n || !m) throw Error("대조할 글자가 없습니다.");
  if ((m + 1) * (n + 1) > 16000000)
    throw Error("긴 작품은 나누어 분석해 주세요.");
  const trace = new Uint8Array((n + 1) * (m + 1));
  let prev = Int32Array.from({ length: m + 1 }, (_, k) => -2 * k),
    curr = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    curr[0] = -2 * i;
    for (let j = 1; j <= m; j++) {
      const diag = prev[j - 1] + (ref[i - 1].ch === heard[j - 1].ch ? 3 : -2);
      const up = prev[j] - 2,
        left = curr[j - 1] - 2;
      const best = (curr[j] = Math.max(diag, up, left));
      trace[i * (m + 1) + j] = best === diag ? 1 : best === up ? 2 : 3;
    }
    [prev, curr] = [curr, prev];
  }
  const hits = rows.map(() => [] as number[]);
  let i = n,
    j = m;
  while (i && j) {
    const dir = trace[i * (m + 1) + j];
    if (dir === 1 && ref[i - 1].ch === heard[j - 1].ch)
      hits[ref[i - 1].i].unshift(j - 1);
    if (dir !== 3) i--;
    if (dir !== 2) j--;
  }
  return rows.map((row, k) => {
    const h = hits[k],
      len = clean(row.text).length;
    const begin = h[0],
      finish = h[h.length - 1];
    if (!len || h.length / len < 0.45 || h.length < Math.min(2, len))
      return {
        ...row,
        review: true,
        note: "대응 불확실 · 직접 지정",
        heard: "",
      };
    const first = heard[begin],
      last = heard[finish];
    const span = words.slice(first.i, last.i + 1);
    const note =
      h.length < len || finish - begin + 1 > len
        ? "원문과 차이"
        : span.some((w) => (w.probability ?? 0) < 0.55)
          ? "인식 재확인"
          : len < 3 ||
              rows.some((r, index) => index !== k && r.text === row.text)
            ? "짧거나 반복된 행"
            : first.start !== span[0].start ||
                Math.abs(last.end - span[span.length - 1].end) > 0.001
              ? "단어 내부 경계"
              : "";
    return {
      ...row,
      start: round(first.start),
      end: round(last.end),
      review: !!note,
      note: note || "일치",
      heard: span.map((w) => w.word.trim()).join(" "),
    };
  });
}
// Estimate active frames only. Silence is excluded from character-time allocation.
export function rough(
  body: string,
  samples: Float32Array,
  rate: number,
): Candidate[] {
  const rows = originals(body),
    step = Math.max(1, Math.round(rate * 0.02)),
    energy: number[] = [];
  for (let i = 0; i < samples.length; i += step) {
    let sum = 0;
    for (let j = i; j < Math.min(i + step, samples.length); j++)
      sum += samples[j] ** 2;
    energy.push(Math.sqrt(sum / step));
  }
  const sorted = energy.slice().sort((a, b) => a - b),
    peak = sorted[Math.floor(sorted.length * 0.97)] || sorted.at(-1) || 0;
  if (peak < 0.0002) throw Error("음성이 너무 작거나 무음입니다.");
  const gate = Math.max(
    0.0002,
    Math.min(
      peak * 0.45,
      Math.max(peak * 0.08, sorted[Math.floor(sorted.length * 0.1)] * 2.2),
    ),
  );
  const frames = energy
    .map((v, i) => (v >= gate ? i : -1))
    .filter((i) => i >= 0);
  if (frames.length < rows.length * 2)
    throw Error("원문에 비해 감지된 소리가 너무 짧습니다.");
  const weight = rows.map((r) => Math.max(1, clean(r.text).length)),
    total = weight.reduce((a, b) => a + b);
  let offset = 0,
    idx = 0;
  return rows.map((row, i) => {
    offset += weight[i];
    const start = frames[idx],
      target = Math.round((offset / total) * frames.length);
    let next = Math.max(
      idx + 1,
      Math.min(frames.length - (rows.length - i - 1), target),
    );
    const radius = Math.min(25, Math.floor((next - idx) * 0.28));
    if (i < rows.length - 1) {
      let best = 4;
      for (
        let j = Math.max(idx + 1, target - radius);
        j <= Math.min(target + radius, frames.length - (rows.length - i - 1));
        j++
      ) {
        const score = frames[j] - frames[j - 1] - Math.abs(j - target) * 0.7;
        if (score > best) {
          next = j;
          best = score;
        }
      }
    }
    idx = next;
    return {
      ...row,
      start: round((start * step) / rate),
      end: round(Math.min(samples.length, (frames[idx - 1] + 1) * step) / rate),
      review: true,
      note: "파형 추정",
      heard: "",
    };
  });
}

// Bound estimates by the nearest recognized lines, never overriding their times.
export function fillGaps(
  rows: Candidate[],
  samples: Float32Array,
  rate: number,
) {
  const next = rows.slice();
  for (let i = 0; i < rows.length; ) {
    if (rows[i].start !== null) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < rows.length && rows[j].start === null) j++;
    const from = Math.round((rows[i - 1]?.end ?? 0) * rate);
    const to = Math.round((rows[j]?.start ?? samples.length / rate) * rate);
    if (to > from) {
      try {
        const estimates = rough(
          rows
            .slice(i, j)
            .map((c) => c.text)
            .join("\n"),
          samples.subarray(from, to),
          rate,
        );
        estimates.forEach((c, index) => {
          next[i + index] = {
            ...c,
            start: round(from / rate + c.start!),
            end: round(from / rate + c.end!),
            note: "빈 구간 추정",
          };
        });
      } catch {
        /* Leave unresolved rows blank when no activity is detected. */
      }
    }
    i = j;
  }
  return next;
}
