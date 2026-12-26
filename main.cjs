const { app, BrowserWindow, session } = require("electron");
const { pathToFileURL } = require("node:url");
const file = require("node:path").join(__dirname, "dist", "index.html");
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1340,
    height: 900,
    minWidth: 830,
    minHeight: 650,
    autoHideMenuBar: true,
    webPreferences: {
      preload: require("node:path").join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  session.defaultSession.setPermissionRequestHandler((wc, p, cb, d) =>
    cb(
      wc === win.webContents &&
        wc.getURL() === pathToFileURL(file).href &&
        p === "media" &&
        !d.mediaTypes?.includes("video"),
    ),
  );
  win.webContents.on("will-prevent-unload", (e) => {
    if (
      require("electron").dialog.showMessageBoxSync(win, {
        message: "진행 중인 녹음이나 저장을 중단하고 종료할까요?",
        buttons: ["계속 작업", "종료"],
      }) === 1
    )
      e.preventDefault();
  });
  win.loadFile(file);
});
app.on("window-all-closed", () => app.quit());

const { ipcMain } = require("electron");
const path = require("node:path");
const python = path.join(
  __dirname,
  ".venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
let job = null;
ipcMain.handle("nuni:asr", (event, bytes, model) => {
  if (
    event.senderFrame.url !== pathToFileURL(file).href ||
    !["tiny", "base", "small"].includes(model) ||
    !(bytes instanceof Uint8Array) ||
    bytes.length > 150 * 1024 ** 2 ||
    job
  )
    throw Error("음성 길이 및 진행 중인 작업을 확인하세요.");
  return new Promise((resolve, reject) => {
    const child = (job = require("node:child_process").spawn(
      require("node:fs").existsSync(python)
        ? python
        : process.platform === "win32"
          ? "python"
          : "python3",
      [path.join(__dirname, "engine", "asr.py"), "-", model],
      { windowsHide: true },
    ));
    const chunks = [];
    child.stdout.on("data", (v) => chunks.push(v));
    child.stderr.pipe(process.stderr, { end: false });
    child.stdin.on("error", () => {});
    child.on("error", reject);
    child.on("close", (code) => {
      job = null;
      try {
        if (code !== 0) throw Error();
        resolve(
          JSON.parse(
            Buffer.concat(chunks)
              .toString()
              .split("NUNI_RESULT:")
              .pop()
              .split("\n")[0],
          ),
        );
      } catch {
        reject(Error("Python 음성인식 환경과 모델 설치를 확인하세요."));
      }
    });
    child.stdin.end(bytes);
  });
});
ipcMain.on("nuni:cancel", (e) => {
  if (e.senderFrame.url === pathToFileURL(file).href) job?.kill();
});
app.on("will-quit", () => job?.kill());
const connector = require("./dist/ai.cjs");
async function connectAI(event, action, id, prompt, audio, channel) {
  const project = /^[a-f0-9-]{36}$/.test(channel) ? "nuni-"+channel+(action==="music"?"-music":"") : "nuni-v2";
  if (event.senderFrame.url !== pathToFileURL(file).href)
    throw Error("창을 확인하세요.");
  const media = ["image", "video", "text-video", "music"].includes(action);
  const suggestion = action === "style" || action === "effects" || action === "sound";
  if (media || suggestion) {
    const { response } = await require("electron").dialog.showMessageBox(
      BrowserWindow.fromWebContents(event.sender),
      {
        message:
          id +
          "에 " +
          {
            image: "이미지 생성",
            video: "동영상 생성",
            "text-video": "텍스트 전용 동영상 생성",
            music: "배경음악 생성",
            style: "화풍 추천",
            effects: "통합 연출 추천",
            sound: "음향 추천",
          }[action] +
          "을 요청할까요?",
        detail:
          (action === "video"
            ? "기준 이미지 한 장과 요청문을 보냅니다."
            : action === "text-video"
              ? "기준 이미지 없이 텍스트만으로 동영상을 요청합니다(선택한 AI 구독 사용량이 차감될 수 있습니다)."
              : "요청문을 보냅니다.") +
          " 현재 대화 및 계정의 사용량을 확인하세요.\n\n" +
          String(prompt).slice(0, 700),
        buttons: ["취소", "전송"],
        cancelId: 0,
        defaultId: 0,
      },
    );
    if (response !== 1) throw Error("취소했습니다.");
    if (suggestion && audio) throw Error("첨부 불가");
    return connector.handle(
      suggestion ? "ask" : action,
      id,
      prompt,
      audio,project,
    );
  }
  if ((action === "guide" || action === "board") && audio)
    throw Error("가이드에는 음성을 첨부할 수 없습니다.");
  if (
    action === "register" ||
    action === "ask" ||
    action === "guide" ||
    action === "board"
  ) {
    const message =
      action === "register"
        ? id +
          "의 기존 Chrome 연결 프로그램 등록 경로를 이 버전으로 변경할까요?"
        : action === "board"
          ? id +
            "에 제목, 원문, 자막과 시각, 낭송 가이드, 쉼 후보와 연출 방향을 보낼까요? 녹음은 포함하지 않습니다. 웹 AI는 현재 대화를 사용할 수 있습니다."
          : action === "guide"
            ? id +
              "에 제목, 지은이, 원문과 낭송 방향을 전송할까요? 녹음은 포함하지 않습니다. 웹 AI는 현재 열린 대화를 사용할 수 있습니다."
            : id +
              "에 원문과 " +
              (audio ? "녹음 파일" : "단어별 인식 결과 및 시각") +
              "을 보낼까요? 웹 AI는 현재 열린 해당 서비스 대화에 전송될 수 있습니다.";
    const { response } = await require("electron").dialog.showMessageBox(
      BrowserWindow.fromWebContents(event.sender),
      {
        message,
        buttons: ["취소", action === "register" ? "등록" : "전송"],
        cancelId: 0,
        defaultId: 0,
      },
    );
    if (response !== 1) throw Error("취소했습니다.");
  }
  return connector.handle(
    action === "guide" || action === "board" ? "ask" : action,
    id,
    prompt,
    audio,project,
  );
}
ipcMain.handle("nuni:connector", async (...args) => {
  try {
    return { ok: true, value: await connectAI(...args) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
});
ipcMain.handle("nuni:copy", (e, text) => {
  if (!sameWindow(e) || typeof text !== "string") return false;
  require("electron").clipboard.writeText(text);
  return true;
});
ipcMain.handle("nuni:save-folder", async (e, project, folderName) => {
  if (!sameWindow(e) || !project || typeof project !== "object")
    throw Error("저장할 작품 정보를 확인하세요.");
  const win = BrowserWindow.fromWebContents(e.sender);
  const { canceled, filePaths } = await require("electron").dialog.showOpenDialog(
    win,
    {
      title: "작품 폴더를 저장할 상위 폴더 선택",
      buttonLabel: "이 위치에 작품 폴더 생성",
      properties: ["openDirectory", "createDirectory"],
    },
  );
  if (canceled || !filePaths?.length) return null;
  const mod = await import(
    pathToFileURL(path.join(__dirname, "engine", "projectFolder.mjs")).href
  );
  const res = await mod.saveProjectFolder(project, filePaths[0], folderName);
  if (win && !win.isDestroyed()) {
    win.focus();
    win.webContents.focus();
  }
  return res;
});
ipcMain.handle("nuni:open-folder", async (e) => {
  if (!sameWindow(e)) throw Error("창을 확인하세요.");
  const win = BrowserWindow.fromWebContents(e.sender);
  const { canceled, filePaths } = await require("electron").dialog.showOpenDialog(
    win,
    {
      title: "불러올 작품 폴더 선택 (project.nuni.json 포함)",
      buttonLabel: "작품 폴더 열기",
      properties: ["openDirectory"],
    },
  );
  if (canceled || !filePaths?.length) return null;
  const mod = await import(
    pathToFileURL(path.join(__dirname, "engine", "projectFolder.mjs")).href
  );
  const res = await mod.loadProjectFolder(filePaths[0]);
  if (win && !win.isDestroyed()) {
    win.focus();
    win.webContents.focus();
  }
  return res;
});
ipcMain.on("nuni:confirm", (e, message) => {
  if (!sameWindow(e)) {
    e.returnValue = false;
    return;
  }
  const win = BrowserWindow.fromWebContents(e.sender);
  const res = require("electron").dialog.showMessageBoxSync(win, {
    type: "question",
    message: String(message ?? ""),
    buttons: ["취소", "확인"],
    cancelId: 0,
    defaultId: 1,
  });
  if (win && !win.isDestroyed()) {
    win.focus();
    win.webContents.focus();
  }
  e.returnValue = res === 1;
});

const { render, encoder, inspect } = require("./dist/render.cjs");
let encoderCheck;
let outputJob;
function sameWindow(e) {
  return (
    e.senderFrame === e.sender.mainFrame &&
    e.senderFrame.url === pathToFileURL(file).href
  );
}
ipcMain.handle("nuni:render", async (e, request, backup) => {
  if (!sameWindow(e) || outputJob)
    throw Error("출력 창과 진행 중인 작업을 확인하세요.");
  const ctrl = new AbortController();
  outputJob = ctrl;
  const abort = () => ctrl.abort();
  e.sender.once("destroyed", abort);
  try {
    const dialog = require("electron").dialog;
    const name = String(request?.project?.title || "NUNI")
      .replace(/[^가-힣a-zA-Z0-9 _-]/g, "_")
      .slice(0, 80);
    const { canceled, filePath } = await dialog.showSaveDialog(
      BrowserWindow.fromWebContents(e.sender),
      {
        title: "새 MP4 파일로 저장",
        defaultPath: path.join(app.getPath("videos"), name + "-NUNI.mp4"),
        filters: [{ name: "MP4", extensions: ["mp4"] }],
      },
    );
    if (canceled || !filePath || ctrl.signal.aborted) return "";
    const out = await render(request, filePath, {
      signal: ctrl.signal,
      bin: encoder(__dirname),
      progress: (n, msg) => {
        if (!e.sender.isDestroyed()) e.sender.send("nuni:progress", n, msg);
      },
    });
    if (typeof backup !== "string" || !out) return out;
    // Keep the work file beside the film; never replace an existing one.
    const copy = out.replace(/\.mp4$/i, "") + ".nuni.json";
    try {
      await require("node:fs/promises").writeFile(copy, backup, { flag: "wx" });
      return { path: out, backup: copy };
    } catch {
      return { path: out, backup: "" };
    }
  } catch (err) {
    if (ctrl.signal.aborted) return "";
    throw err;
  } finally {
    if (!e.sender.isDestroyed()) e.sender.removeListener("destroyed", abort);
    outputJob = null;
  }
});
ipcMain.handle("nuni:check-encoder", (e, again) => {
  if (!sameWindow(e)) throw Error("출력 창을 확인하세요.");
  if (again || !encoderCheck) encoderCheck = inspect(encoder(__dirname));
  return encoderCheck;
});
ipcMain.on("nuni:stop-render", (e) => {
  if (sameWindow(e)) outputJob?.abort();
});
app.on("before-quit", () => outputJob?.abort());
