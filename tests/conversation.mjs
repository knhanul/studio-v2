import test from "node:test";
import assert from "node:assert/strict";
import {
  conversationTab,
  referenceBuffer,
} from "../integrations/connector/extension/conversation.js";
test("keep the intended conversation, stop on closed or changed tabs", async () => {
  const data = {},
    list = [{ id: 1, url: "https://grok.com/c/a" }];
  globalThis.chrome = {
    tabs: { query: async () => list },
    storage: {
      session: {
        get: async () => data,
        set: async (x) => Object.assign(data, x),
      },
    },
  };
  const id = crypto.randomUUID(),
    get = () => conversationTab("Grok", "nuni-" + id, "https://grok.com/*");
  try {
    assert.equal((await get()).id, 1);
    list.unshift({ id: 2, url: "https://grok.com/c/b" });
    assert.equal((await get()).id, 1);
    await assert.rejects(
      conversationTab(
        "Grok",
        "nuni-" + crypto.randomUUID(),
        "https://grok.com/*",
      ),
      /하나만/,
    );
    list[1].url = list[0].url;
    await assert.rejects(get(), /바뀌/);
    list.pop();
    await assert.rejects(get(), /닫혔/);
  } finally {
    delete globalThis.chrome;
  }
});
test("parts must be complete, ordered and used once", () => {
  const buf = referenceBuffer(),
    part = (id, index, part) => buf.push(id, { index, total: 2, part });
  part("a", 0, "data:image/png;base64,");
  part("b", 0, "data:image/jpeg;base64,");
  assert.equal(buf.take("b", 2), null);
  part("a", 1, "QQ==");
  assert.equal(buf.take("a", 2), "data:image/png;base64,QQ==");
  assert.equal(buf.take("a", 2), null);
  part("c", 1, "QQ==");
  assert.equal(buf.take("c", 2), null);
});
