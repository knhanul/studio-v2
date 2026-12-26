declare global {
  interface Window {
    nuniClipboard?: {
      write: (text: string) => Promise<boolean>;
    };
  }
}

export async function copyText(text: string): Promise<boolean> {
  if (typeof text !== "string" || !text.length) return false;
  try {
    if (window.nuniClipboard?.write) {
      const ok = await window.nuniClipboard.write(text);
      if (ok) return true;
    }
  } catch {
    /* fallback below */
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback below */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.opacity = "0";
    const host = document.querySelector("dialog[open]") || document.body;
    host.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return !!ok;
  } catch {
    return false;
  }
}
