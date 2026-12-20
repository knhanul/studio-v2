import { accept, type Kind } from "./media";
export const asData = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(Error("파일 읽기 실패"));
    r.onload = () => resolve(String(r.result));
    r.readAsDataURL(file);
  });
export async function inspect(data: string, kind: Kind) {
  if (
    !accept(kind)
      .split(",")
      .some((t) => data.startsWith("data:" + t + ";base64,"))
  )
    throw Error("지원하지 않는 파일입니다. " + accept(kind));
  if (kind === "image") {
    const img = new Image();
    img.src = data;
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight, seconds: 0 };
  }
  return new Promise<{ width: number; height: number; seconds: number }>(
    (resolve, reject) => {
      const el = document.createElement(kind === "video" ? "video" : "audio");
      const timer = setTimeout(() => bad(), 12000);
      function bad() {
        clearTimeout(timer);
        reject(Error("재생할 수 없는 파일입니다. 형식과 코덱을 확인하세요."));
      }
      el.onloadedmetadata = () => {
        clearTimeout(timer);
        const vid = el as HTMLVideoElement;
        if (
          !Number.isFinite(el.duration) ||
          el.duration <= 0 ||
          (kind === "video" && !vid.videoWidth)
        )
          return bad();
        resolve({
          width: vid.videoWidth || 0,
          height: vid.videoHeight || 0,
          seconds: el.duration,
        });
      };
      el.onerror = bad;
      el.preload = "metadata";
      el.src = data;
    },
  );
}

/**
 * Extracts the final visual frame of a video data URL as a PNG (or JPEG if huge)
 * so the next continuous clip can start seamlessly from the exact ending frame.
 */
export async function extractLastFrame(videoDataUrl: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onseeked = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
    };
    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(Error(msg));
    };
    const timer = setTimeout(
      () => fail("이전 클립의 마지막 프레임을 추출하는 데 시간이 초과되었습니다."),
      12000,
    );
    video.onerror = () =>
      fail("이전 클립 영상을 읽어 마지막 프레임을 추출하지 못했습니다.");
    video.onloadedmetadata = () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) {
        fail("이전 클립 영상의 크기나 길이를 확인할 수 없습니다.");
        return;
      }
      // Step ~0.08s back from EOF so we avoid a black/empty trailing frame.
      const target = Math.max(
        0,
        Math.min(video.duration - 0.08, video.duration * 0.985),
      );
      try {
        video.currentTime = target;
      } catch {
        fail("이전 클립의 끝 시점으로 이동하지 못했습니다.");
      }
    };
    video.onseeked = () => {
      if (settled) return;
      const draw = () => {
        if (settled) return;
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) {
          fail("마지막 프레임 해상도를 읽을 수 없습니다.");
          return;
        }
        const maxSide = 1920;
        const scale = Math.min(1, maxSide / Math.max(vw, vh));
        const w = Math.max(2, Math.round(vw * scale));
        const h = Math.max(2, Math.round(vh * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          fail("프레임 추출용 캔버스를 생성할 수 없습니다.");
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        let out = canvas.toDataURL("image/png");
        // Keep payload safely under the 24MB bridge limit.
        if (out.length > 12_000_000) {
          out = canvas.toDataURL("image/jpeg", 0.92);
        }
        settled = true;
        cleanup();
        resolve(out);
      };
      requestAnimationFrame(() => requestAnimationFrame(draw));
    };
    video.src = videoDataUrl;
  });
}
