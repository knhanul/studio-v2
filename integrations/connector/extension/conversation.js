// Session-only tab binding. No prompts or media are stored here.
export async function conversationTab(site, key, pattern, fallback) {
  if (!/^nuni-[a-f0-9-]{36}(-music)?$/.test(key || "")) return fallback();
  const name = "nuni-thread-" + site + "-" + key;
  const tabs = await chrome.tabs.query({ url: pattern });
  const pin = (await chrome.storage.session.get(name))[name];
  if (!pin && tabs.length !== 1)
    throw Error(
      site + " 대화 탭을 하나만 열고 다시 요청하세요. 전송하지 않았습니다.",
    );
  const tab = pin ? tabs.find((t) => t.id === pin.id) : tabs[0];
  if (!tab)
    throw Error(
      site +
        " 작업 탭이 닫혔습니다. 원래 대화만 열고 ‘대화 다시 지정’을 누르세요.",
    );
  const path = new URL(tab.url).pathname.replace(/\/+$/, "") || "/";
  const entry =
    site === "Grok" ? path === "/" : /^\/(?:u\/\d+\/)?app$/.test(path);
  if (pin?.path && pin.path !== path)
    throw Error(
      site +
        " 대화가 바뀌었습니다. 원래 대화로 돌아가거나 ‘대화 다시 지정’을 누르세요. 전송하지 않았습니다.",
    );
  await chrome.storage.session.set({
    [name]: { id: tab.id, path: entry ? "" : path },
  });
  return tab;
}
export function referenceBuffer() {
  const pending = new Map();
  return {
    push(id, { index, total, part }) {
      if (
        !Number.isInteger(total) ||
        total < 1 ||
        total > 50 ||
        typeof part !== "string" ||
        part.length > 480000 ||
        !id
      )
        return;
      if (index === 0) {
        const job = { total, parts: [] };
        pending.set(id, job);
        const timer = setTimeout(() => {
          if (pending.get(id) === job) pending.delete(id);
        }, 90000);
        timer.unref?.();
      }
      const job = pending.get(id);
      if (
        !job ||
        index !== job.parts.length ||
        total !== job.total ||
        index >= total
      ) {
        pending.delete(id);
        return;
      }
      job.parts.push(part);
    },
    take(id, total) {
      const job = pending.get(id);
      pending.delete(id);
      if (!job || job.total !== total || job.parts.length !== total)
        return null;
      const data = job.parts.join("");
      return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(data)
        ? data
        : null;
    },
  };
}

// A new chat has no conversation id until its first message is accepted.
if (globalThis.chrome?.tabs?.onUpdated)
  chrome.tabs.onUpdated.addListener(async (id, change) => {
    if (!change.url) return;
    const u = new URL(change.url);
    const site =
      u.hostname === "grok.com"
        ? "Grok"
        : u.hostname === "gemini.google.com"
          ? "Gemini"
          : "";
    if (
      !site ||
      !u.pathname.match(
        site === "Grok" ? /^\/c\/[^/]+/ : /^\/(?:u\/\d+\/)?app\/[^/]+/,
      )
    )
      return;
    const state = await chrome.storage.session.get(null);
    for (const [key, pin] of Object.entries(state)) {
      if (
        key.startsWith("nuni-thread-" + site + "-") &&
        pin.id === id &&
        !pin.path
      )
        await chrome.storage.session.set({
          [key]: { id, path: u.pathname.replace(/\/+$/, "") },
        });
    }
  });
