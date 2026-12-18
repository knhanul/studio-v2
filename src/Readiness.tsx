import { useEffect, useState } from "react";
import "./readiness.css";

export type EncoderCheck = { ok: boolean; version: string; missing: string[] };
export type Readiness =
  | { kind: "browser" }
  | { kind: "checking" }
  | { kind: "error" }
  | ({ kind: "done" } & EncoderCheck);

// Ask the desktop app once whether its FFmpeg can finish an MP4, so a missing
// tool shows up before the user has built a whole film.
export function useReadiness() {
  const bridge = window.nuniExport;
  const [state, set] = useState<Readiness>(() =>
    bridge?.check ? { kind: "checking" } : { kind: "browser" },
  );
  function load(again = false) {
    if (!bridge?.check) return;
    set({ kind: "checking" });
    bridge
      .check(again)
      .then((r) => set({ kind: "done", ...r }))
      .catch(() => set({ kind: "error" }));
  }
  useEffect(() => load(), []);
  return { state, retry: () => load(true) };
}

export function describe(s: Readiness) {
  if (s.kind === "browser")
    return {
      tone: "info",
      label: "브라우저판 · MP4는 변환 도구로 저장",
      detail:
        "영상 출력에서 출력용 파일을 저장한 뒤 Export-MP4.cmd로 변환합니다. Node.js 24와 FFmpeg가 필요합니다.",
    };
  if (s.kind === "checking")
    return { tone: "info", label: "MP4 출력 환경 확인 중", detail: "" };
  if (s.kind === "error")
    return {
      tone: "warn",
      label: "MP4 출력 환경을 확인하지 못했습니다",
      detail: "다시 확인을 누르세요. 계속되면 앱을 다시 시작하세요.",
    };
  if (s.ok)
    return {
      tone: "ok",
      label: "MP4 출력 준비됨 · FFmpeg " + s.version,
      detail: "",
    };
  if (s.missing.includes("ffmpeg"))
    return {
      tone: "warn",
      label: "FFmpeg 없음 · MP4 저장 불가",
      detail:
        "앱 폴더에 ffmpeg.exe를 넣거나 FFmpeg를 설치해 PATH에 추가한 뒤 다시 확인을 누르세요.",
    };
  return {
    tone: "warn",
    label: "FFmpeg " + s.version + " · 필요한 기능 없음",
    detail:
      "없는 기능: " +
      s.missing.join(", ") +
      ". libass와 libx264가 포함된 FFmpeg(full 빌드)를 설치하세요.",
  };
}

export function ReadinessBadge({
  readiness: { state, retry },
}: {
  readiness: ReturnType<typeof useReadiness>;
}) {
  const d = describe(state);
  return (
    <div className={"readiness " + d.tone} role="status">
      <b>{d.label}</b>
      {d.detail && <small>{d.detail}</small>}
      {(state.kind === "error" || (state.kind === "done" && !state.ok)) && (
        <button onClick={retry}>다시 확인</button>
      )}
    </div>
  );
}
