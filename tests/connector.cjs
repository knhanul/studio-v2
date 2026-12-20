const assert = require("node:assert/strict");
const net = require("node:net"),
  path = require("node:path"),
  fs = require("node:fs");
const tmp = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "nuni-test-"),
);
for (const id of ["gemini", "chatgpt", "grok"])
  process.env[
    "NUNI_" + (id === "gemini" ? "STUDIO" : id.toUpperCase()) + "_PIPE"
  ] = path.join(tmp, id);
const servers = new Map();
const { EventEmitter } = require("node:events");
net.createServer = (accept) => ({
  on() {},
  listen(name) {
    servers.set(name, accept);
  },
});
function fakeHost(name) {
  const host = new EventEmitter(),
    peer = new EventEmitter();
  host.write = (s) => queueMicrotask(() => peer.emit("data", Buffer.from(s)));
  peer.write = (s) => queueMicrotask(() => host.emit("line", s.trim()));
  host.destroy = () => peer.emit("close");
  servers.get(name)(peer);
  return host;
}
require.cache[require.resolve("electron")]={exports:{app:{getPath:()=>tmp}}};
const mod = require("../dist/ai.cjs");
async function run(id) {
  const audio = "data:audio/wav;base64," + "A".repeat(1080000);
  const task = mod.handle(
    "ask",
    id,
    "test",
    id === "gemini" ? audio : undefined,
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  const socket = fakeHost(path.join(tmp, id));
  const chunks = [];
  let audioOnce = true;
  let reference = audio,
    response = { text: "reply" };
  socket.on("line", (line) => {
    const msg = JSON.parse(line);
    function reply(type, payload) {
      socket.write(
        JSON.stringify({ ...msg, extensionProtocol: 2, type, payload }) + "\n",
      );
    }
    if (msg.type === "HOST_INFO_REQUEST")
      reply("HOST_INFO_RESULT", { protocol: 2, version: "1.0.5" });
    else if (msg.type.endsWith("_STATUS_REQUEST"))
      reply(msg.type.replace("_REQUEST", "_RESULT"), {
        tabs: [{}],
        extension: { protocol: 2, version: audioOnce?"1.1.0":"1.0.5", send: 1, video:1, image:1 },
        content: { state: "ok", protocol: 2, send: 1, video:1, image:1, referenceUpload:1, audioOnce },
        loginState: "ready",
      });
    else if(msg.type==="NUNI_REFERENCE_PART"){
      assert.ok(Buffer.byteLength(line)<1000000);
      assert.equal(msg.payload.index,chunks.length);
      chunks.push(msg.payload.part);
    }
    else if(msg.type==="SEND_PROMPT_REQUEST" && msg.payload.mode==="video"){
      assert.equal(msg.payload.projectId,"nuni-session");
      assert.equal(chunks.join(""),reference);
      const file=path.join(tmp,"test.mp4");fs.writeFileSync(file,"A");
      reply("SEND_PROMPT_EVENT",{event:{kind:"result",text:"",videos:[{downloadPath:file}]}});
    }
    else if (msg.type === "SEND_PROMPT_REQUEST")
      reply("SEND_PROMPT_EVENT", { event: { kind: "result", text: "reply" } });
    else if (msg.type === "ATTACHMENT_CHUNK_REQUEST") {
      chunks.push(msg.payload.chunkData);
      reply("ATTACHMENT_CHUNK_RESULT", { ok: true });
    } else if (msg.type === "PROMPT_SUBMIT_REQUEST") {
      assert.equal(chunks.join(""), reference);
      reply("PROMPT_SUBMIT_RESULT", {
        success: true,
        sendState: "sent",
        jobId: msg.jobId,
      });
      reply("RESPONSE_RECEIVED", response);
    }
  });
  assert.equal(await task, "reply");
  if(id==="grok"){
    reference=audio.replace("audio/wav","image/png");
    assert.equal(await mod.handle("video",id,"test",reference,"nuni-session"),"data:video/mp4;base64,QQ==");
    assert.equal(chunks.length,3);
    console.log("Grok reference image -> video mock PASS");
  }
  if (id === "gemini") {
    assert.match(await mod.handle("check", id), /1회 첨부 지원/);
    audioOnce = false;
    const prior = chunks.length;
    await assert.rejects(mod.handle("ask", id, "test", audio), /녹음을 보내지 않았습니다/);
    assert.equal(chunks.length, prior);
    audioOnce = true;
    for (const [stage, type] of [
      ["image", "image/png"],
      ["video", "video/mp4"],
      ["music", "audio/mpeg"],
    ]) {
      chunks.length = 0;
      reference =
        stage === "video" ? audio.replace("audio/wav", "image/png") : "";
      const result = "data:" + type + ";base64,QQ==";
      response =
        stage === "image" ? { imageDataUrl: result } : { mediaDataUrl: result };
      assert.equal(
        await mod.handle(stage, id, "test", reference || undefined),
        result,
      );
      console.log(stage, "mock PASS");
    }
    await assert.rejects(mod.handle("video", id, "test", audio));
    await assert.rejects(mod.handle("music", "grok", "test"));
  }
  socket.destroy();
  console.log(id, "mock roundtrip PASS");
}
setTimeout(() => process.exit(1), 25000).unref();
(async () => {
  for (const id of ["grok", "chatgpt", "gemini"]) await run(id);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
