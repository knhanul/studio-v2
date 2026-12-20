import { generated } from "./files";
import { shell, app } from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { geminiAdapter } from "./legacy/create/gemini/adapter";
import { pipeClient } from "./legacy/create/gemini/pipe-client";
import { registerNativeHost } from "./legacy/create/gemini/native-host";
import { registerSiteHost } from "./legacy/ai/web-connector/native-host";
import { GROK_SITE, CHATGPT_SITE } from "./legacy/ai/web-connector/site";
import { textAdapters } from "./legacy/ai/text-request";
import { cliPick } from "./legacy/ai/cli-connector/service";
import { CLAUDE_TOOL } from "./legacy/ai/claude/claude-cli";
import { CODEX_TOOL } from "./legacy/ai/codex/codex-cli";
import { ANTIGRAVITY_TOOL } from "./legacy/ai/antigravity/antigravity-cli";
const tools = {
  claude: CLAUDE_TOOL,
  codex: CODEX_TOOL,
  antigravity: ANTIGRAVITY_TOOL,
};
const adapters = textAdapters();
const sites = { grok: GROK_SITE, chatgpt: CHATGPT_SITE };
export const providers = ["gemini", ...Object.keys(adapters)];
const mediaPending = new Map<
  string,
  { jobId: string; finish: (err: string, data?: any) => void }
>();
const pending = new Map<string, (err: string, text?: string) => void>();
pipeClient.onMessage((m: any) => {
  const data = m.payload || {};
  const media = mediaPending.get(m.requestId);
  if (media) {
    if (
      (m.jobId && m.jobId !== media.jobId) ||
      (data.jobId && data.jobId !== media.jobId)
    )
      return;
    if (m.type === "RESPONSE_RECEIVED") media.finish("", data);
    if (m.type === "DOWNLOAD_EVENT") {
      if (data.state === "complete" && data.downloadPath)
        media.finish("", {
          downloadPath: data.downloadPath,
          mimeType: data.mimeType,
        });
      else if (data.state === "interrupted")
        media.finish(
          data.message || "다운로드가 중단되었습니다. 파일을 직접 가져오세요.",
        );
      return;
    }
    if (m.type === "ERROR") {
      // Gemini에서 생성 완료 후 사용자가 다운로드 버튼을 누르면 DOWNLOAD_EVENT로 파일이 전달된다.
      if (data.code === "READY_FOR_USER_DOWNLOAD") return;
      media.finish(data.message || "생성 실패");
    }
    return;
  }
  const done = pending.get(m.requestId);
  if (!done) return;
  if (m.type === "RESPONSE_RECEIVED")
    done("", data.text || data.codeBlocks?.[0]?.text || data.codeBlocks?.[0]);
  if (m.type === "ERROR") done(data.message || "Gemini 응답 수신 실패");
});
function gemini(prompt: string, audio?: string, projectId = "nuni-v2") {
  const requestId = randomUUID(),
    jobId = randomUUID();
  return new Promise<string>((ok, no) => {
    const done = (err: string, text?: string) => {
      clearTimeout(timer);
      pending.delete(requestId);
      if (err || typeof text !== "string" || !text.trim())
        no(Error(err || "응답이 비어 있습니다. 웹에서 직접 확인하세요."));
      else ok(text);
    };
    const timer = setTimeout(
      () =>
        done("응답 대기 시간이 지났습니다. 재전송 전 웹 대화를 확인하세요."),
      480000,
    );
    pending.set(requestId, done);
    const mime = audio?.slice(5, audio.indexOf(";"));
    const ext =
      mime === "audio/mpeg" ? "mp3" : mime?.split("/")[1].replace(/^x-/, "");
    geminiAdapter
      .submitPrompt({
        requestId,
        jobId,
        projectId,
        stage: "analysis",
        prompt,
        ...(audio
          ? {
              attachments: [
                {
                  name: "nuni-" + requestId.slice(0, 8) + "." + ext,
                  mimeType: mime,
                  dataUrl: audio,
                  role: "scene-reference",
                },
              ],
            }
          : {}),
      })
      .then((r) => {
        if (!r.success)
          done(r.message || "첨부 또는 전송을 확인할 수 없습니다.");
      })
      .catch((e) => done(String(e)));
  });
}
function geminiFile(
  stage: string,
  prompt: string,
  reference?: string,
  projectId = "nuni-v2",
) {
  const jobId = randomUUID(),
    requestId = randomUUID();
  return new Promise<any>((accept, reject) => {
    const finish = (err: string, data?: any) => {
      clearTimeout(timer);
      mediaPending.delete(requestId);
      if (err) reject(Error(err));
      else accept(data);
    };
    const timer = setTimeout(
      () => finish("응답 시간 초과 · 재요청 전에 AI 탭을 확인하세요."),
      stage === "video" ? 1200000 : 600000,
    );
    mediaPending.set(requestId, { jobId, finish });
    const mime = reference?.split(";")[0].slice(5);
    geminiAdapter
      .submitPrompt({
        requestId,
        jobId,
        projectId,
        sceneId: "shot-" + jobId.slice(0, 8),
        stage,
        prompt,
        ...(stage === "music" ? { toolMode: "menu" } : {}),
        ...(reference
          ? {
              attachments: [
                {
                  name:
                    "reference-" +
                    requestId.slice(0, 8) +
                    "." +
                    mime?.split("/")[1],
                  mimeType: mime,
                  dataUrl: reference,
                  role: "scene-reference",
                },
              ],
            }
          : {}),
      })
      .then((r) => {
        if (!r.success) finish(r.message || "전송 상태 확인 필요");
      })
      .catch((e) => finish(String(e)));
  });
}
let running = false;
export async function handle(
  action: string,
  id: string,
  prompt?: string,
  audio?: string,
  projectId = "nuni-v2",
) {
  if (!providers.includes(id)) throw Error("지원하지 않는 AI");
  if (action === "extension")
    return (
      (await shell.openPath(
        join(app.getAppPath(), "integrations", "connector", "extension"),
      )) || "Chrome 확장 페이지에서 이 폴더를 선택하세요."
    );
  if (action === "register") {
    if (process.platform !== "win32")
      throw Error("Windows에서만 등록할 수 있습니다.");
    const result =
      id === "gemini"
        ? registerNativeHost()
        : Object.hasOwn(sites, id)
          ? registerSiteHost(sites[id])
          : null;
    if (!result) throw Error("웹 AI만 등록할 수 있습니다.");
    if (!result.ok) throw Error(result.message);
    return result.message;
  }
  if (action === "pick" && Object.hasOwn(tools, id))
    return (await cliPick(tools[id], () => null)).message;
  const isTextVideo = action === "text-video";
  const isCheckTextVideo = action === "check-text-video";
  const media = ["image", "video", "music"].includes(action) || isTextVideo;
  if (media) {
    if (
      id !== "gemini" &&
      !(
        id === "grok" &&
        (action === "image" || action === "video" || isTextVideo)
      )
    )
      throw Error("지원하지 않는 미디어 연결");
    if (
      action === "video"
        ? !audio ||
          typeof audio !== "string" ||
          audio.length > 24000000 ||
          !/^data:image\/(jpeg|png|webp);base64,/.test(audio)
        : !!audio
    )
      throw Error(
        isTextVideo
          ? "텍스트 전용 동영상 요청에는 기준 이미지를 첨부하지 않습니다."
          : "기준 이미지 형식 또는 크기를 확인하세요.",
      );
  }
  if (!media && action !== "check" && action !== "ask" && !isCheckTextVideo)
    throw Error("지원하지 않는 요청");
  if (running) throw Error("다른 AI 요청이 진행 중입니다.");
  running = true;
  try {
    let error = null;
    if (id === "gemini") {
      const s = await geminiAdapter.getStatus();
      if (
        !s.connected ||
        !s.extensionConnected ||
        !s.geminiTabFound ||
        s.versionIssue ||
        ["needed", "restricted"].includes(s.loginState)
      )
        error = !s.connected
          ? "Native Host 연결 안 됨 · Chrome에서 NUNI Studio Connector가 켜져 있는지 확인하세요. 계속 실패하면 AI 연결에서 Gemini 호스트 등록 경로를 확인하세요."
          : s.message + " Gemini 탭과 로그인을 확인하세요.";
      if (!error && isCheckTextVideo) {
        const version =
          s.diagnostics?.status?.extension?.version ?? "확인 불가";
        return (
          "Gemini 텍스트 전용 동영상 연결 확인 완료 · Connector " + version
        );
      }
      if (!error && (action === "check" || (action === "ask" && audio))) {
        const status = s.diagnostics?.status;
        const version = status?.extension?.version ?? "확인 불가";
        if (!status?.content?.audioOnce) {
          const help =
            "Gemini 음성 중복 방지 기능을 확인하지 못했습니다. 현재 확장 " +
            version +
            " · Chrome에서 Connector 1.0.7 이상을 로드한 뒤 Gemini 탭도 새로고침하세요.";
          if (action === "check") return "기본 연결됨 · " + help;
          throw Error(help + " 녹음을 보내지 않았습니다.");
        }
        if (action === "check")
          return (
            "Gemini 연결 확인 완료 · Connector " +
            version +
            " · 음성 1회 첨부 지원"
          );
      }
    } else if (isCheckTextVideo) {
      if (id !== "grok")
        throw Error("텍스트 전용 동영상 연결 확인은 Grok에서만 지원합니다.");
      const tvErr = await adapters.grok.checkTextVideo!();
      return tvErr
        ? "연결 확인 필요 · " + tvErr
        : "Grok 텍스트 전용 동영상 연결 확인 완료 · Connector 1.0.8+";
    } else
      error = isTextVideo
        ? await adapters.grok.checkTextVideo!()
        : media
          ? action === "video"
            ? await adapters.grok.checkVideo!()
            : await adapters.grok.checkImage!()
          : await adapters[id].check();
    if (error) throw Error(error);
    if (action === "check") return "연결 확인 완료 · " + id;
    if (!prompt || typeof prompt !== "string" || prompt.length > 90000)
      throw Error("요청 길이를 확인하세요.");
    if (media) {
      const started = Date.now();
      let file;
      if (id === "gemini")
        file = await geminiFile(
          isTextVideo ? "video" : action,
          prompt,
          audio,
          projectId,
        );
      else if (isTextVideo || action === "video") {
        const r = await adapters.grok.ask(prompt, {
          mode: isTextVideo ? "text-video" : "video",
          reference: isTextVideo ? undefined : audio,
          jobId: randomUUID(),
          projectId,
          sceneId: "clip-" + randomUUID().slice(0, 8),
        });
        if (!r.ok || !r.videos?.length)
          throw Error(r.message || "동영상 수신 실패");
        file = r.videos[0];
      } else {
        const r = await adapters.grok.ask(prompt, {
          mode: "image",
          jobId: randomUUID(),
          projectId,
          sceneId: "shot-" + randomUUID().slice(0, 8),
        });
        if (!r.ok || !r.images?.length)
          throw Error(r.message || "이미지 수신 실패");
        file = r.images[0];
      }
      return await generated(
        file,
        isTextVideo ? "video" : action,
        app?.getPath?.("downloads") || "",
        started,
      );
    }
    if (
      audio &&
      (id !== "gemini" ||
        typeof audio !== "string" ||
        audio.length > 125000000 ||
        !/^data:audio\/[A-Za-z0-9.+-]+;base64,/.test(audio))
    )
      throw Error(
        "음성은 Gemini에서만 첨부할 수 있습니다. 긴 녹음은 직접 첨부하세요.",
      );
    if (id === "gemini") return await gemini(prompt, audio, projectId);
    const r = await adapters[id].ask(prompt, {
      projectId,
      jobId: randomUUID(),
      timeoutMs: 480000,
    });
    if (!r.ok || !r.text) throw Error(r.message || "응답 수신 실패");
    return r.text;
  } finally {
    running = false;
  }
}
