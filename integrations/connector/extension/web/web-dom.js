/**
 * NUNI Studio 웹 AI 화면 다루기 (T-AI-11) — Grok·ChatGPT 확장이 같은 파일을 쓴다(두 폴더의 web-dom.js 는 글자까지 같아야 함, 테스트로 확인).
 * 선택자 진단(읽기만)과 글 단계 자동 요청(T-AI-13: 이미지 요청 mode 'image' — 새 응답의 이미지 주소까지, T-AI-14: 동영상 요청 mode 'video' — 대화의 마지막 이미지 확인 뒤 새 응답의 동영상 주소까지): 입력칸 확인 → 요청문 넣기 → 들어간 글 확인 → 보내기 버튼 → 보냈는지 확인 → 새 응답 수집.
 * ⚠ 선택자는 후보이며 실제 Grok·ChatGPT 화면에서 확인되지 않았습니다(*-selectors.js). 확실하지 않으면 보내지 않거나 「불확실」로 멈춥니다.
 * 자동으로 다시 보내지 않고, Enter 키를 쓰지 않으며, 새 대화를 열지 않습니다(지금 열린 대화).
 */
(function (root) {
  const DEFAULT_TIMING = { pollMs: 250, sendButtonMs: 4000, sentConfirmMs: 8000, firstResponseMs: 90000, stableMs: 2500, progressEveryMs: 1500, noImageMs: 30000, noVideoMs: 150000, busyStableMs: 90000, fallbackStableMs: 8000 };
  /** 이미지 요청(T-AI-13 2단계): 이보다 작은 그림(아이콘·미리보기)은 생성 이미지로 보지 않음 */
  const MIN_IMAGE_PX = 256;
  /** 진단·이미지 근처 버튼 이름이 이보다 길면 글(프롬프트)일 수 있어 길이만 남김 (T-AI-13 J5) */
  const MAX_LABEL = 24;

  function create({ win, doc, SELECTORS, label, loginRequired, timing }) {
    const T = { ...DEFAULT_TIMING, ...(timing || {}) };
    const sleep = (ms) => new Promise((r) => win.setTimeout(r, ms));
    const now = () => Date.now();
    const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

    function visible(el) {
      if (!el || !el.getBoundingClientRect) return false;
      const r = el.getBoundingClientRect();
      // jsdom 은 크기가 0 — 테스트에서는 data-nuni-visible 로 대신함
      return (r.width > 0 && r.height > 0) || el.getAttribute?.('data-nuni-visible') === '1';
    }
    function all(key) {
      const out = [];
      for (const s of SELECTORS[key] || []) {
        let nodes = [];
        try { nodes = Array.from(doc.querySelectorAll(s.sel)); } catch { /* 잘못된 선택자 */ }
        for (const n of nodes) if (!out.includes(n)) out.push(n);
      }
      return out;
    }
    function firstVisible(key) {
      for (const s of SELECTORS[key] || []) {
        let nodes = [];
        try { nodes = Array.from(doc.querySelectorAll(s.sel)); } catch { /* 잘못된 선택자 */ }
        const v = nodes.find(visible);
        if (v) return { el: v, sel: s.sel };
      }
      return null;
    }
    function scan(list) {
      return list.map((s) => {
        let nodes = [];
        try { nodes = Array.from(doc.querySelectorAll(s.sel)); } catch { /* 잘못된 선택자 */ }
        return { sel: s.sel, verified: !!s.verified, count: nodes.length, visible: nodes.filter(visible).length };
      });
    }
    function loginState(found) {
      if (found.signIn) return 'needed';
      if (found.composer) return 'ready';
      return 'unknown';
    }

    function probe() {
      const rows = {};
      const found = {};
      for (const key of Object.keys(SELECTORS)) {
        rows[key] = scan(SELECTORS[key]);
        const hit = rows[key].find((r) => r.visible > 0);
        found[key] = hit ? hit.sel : null;
      }
      return { url: win.location.origin + win.location.pathname, title: doc.title, loginState: loginState(found), summary: found, selectors: rows, structure: structure(), note: '읽기만 했습니다. 아무것도 입력·전송하지 않았습니다.' };
    }

    /**
     * 화면 구조 요약 — 읽기만, 글 내용 없음. 선택자가 하나도 안 맞을 때(사이트 화면이 바뀜) 실제 구조를 보고 선택자를 고치기 위해
     * data-testid 값(숫자는 #)·data- 속성 이름·역할 값·관련 클래스 이름·태그 수만 센다.
     */
    function structure() {
      const els = Array.from(doc.querySelectorAll('*'));
      const cut = (v, n = 50) => { const t = norm(v); return t.length > n ? t.slice(0, n) + '…' : t; };
      const tally = (arr, max = 30) => { const m = {}; for (const v of arr) if (v) m[v] = (m[v] || 0) + 1; return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, max)); };
      const cls = (e) => String(e.className && typeof e.className === 'object' ? e.className.baseVal || '' : e.className || '');
      return {
        elements: els.length,
        tags: tally(els.map((e) => e.tagName.toLowerCase()).filter((t) => ['main', 'article', 'section', 'form', 'pre', 'code', 'iframe'].includes(t) || t.includes('-'))),
        testids: tally(els.map((e) => cut(String(e.getAttribute('data-testid') || '').replace(/\d+/g, '#')))),
        dataAttrs: tally(els.flatMap((e) => Array.from(e.attributes || []).map((a) => a.name).filter((n) => n.startsWith('data-') && n !== 'data-testid'))),
        roles: tally(els.flatMap((e) => ['data-turn', 'data-message-author-role', 'data-role', 'role'].map((k) => (e.hasAttribute(k) ? `${k}=${cut(e.getAttribute(k), 30)}` : '')))),
        classes: tally(els.flatMap((e) => cls(e).split(/\s+/).filter((c) => /markdown|prose|message|turn|response|assistant|conversation|thread|user/i.test(c)).map((c) => cut(c, 40)))),
        shadowRoots: els.filter((e) => e.shadowRoot).length
      };
    }

    /**
     * 이미지 진단 (T-AI-13 1단계) — 읽기만. 사람이 사이트에서 직접 만든 이미지가 화면에 어떻게 놓이는지(요소·크기·주소 종류와 호스트·근처 버튼 이름·진행 표시)만 센다.
     * 프롬프트·응답 글·이미지 내용·쿠키·전체 주소(경로·쿼리)는 읽지 않는다. 아무것도 입력·클릭하지 않는다.
     */
    function imageProbe() {
      const cut = (s, n = 60) => { const t = norm(s); return t.length > n ? t.slice(0, n) + '…' : t; };
      // 버튼 이름이 길면 프롬프트 글일 수 있음(사용자 PC 진단 2026-12-04: 이미지 버튼 이름 = 프롬프트) → 길이만
      const short = (s) => { const t = norm(s); return t.length > MAX_LABEL ? `(긴 이름 ${t.length}자)` : t; };
      const source = (u) => {
        const s = String(u || '');
        if (!s) return { scheme: 'none', host: '' };
        if (/^data:/i.test(s)) return { scheme: 'data', host: '', mime: (/^data:([^;,]+)/i.exec(s) || [])[1] || '', bytes: s.length };
        if (/^blob:/i.test(s)) { let host = ''; try { host = new URL(s.slice(5)).host; } catch { /* ignore */ } return { scheme: 'blob', host }; }
        try { const url = new URL(s, win.location.href); return { scheme: url.protocol.replace(':', ''), host: url.host, ext: (/\.([a-z0-9]{2,5})$/i.exec(url.pathname) || [])[1] || '' }; } catch { return { scheme: 'unknown', host: '' }; }
      };
      const box = (el) => { const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 0, height: 0 }; return { w: Math.round(r.width), h: Math.round(r.height) }; };
      const label = (b) => ({ tag: b.tagName.toLowerCase(), aria: short(b.getAttribute('aria-label')), testid: short(b.getAttribute('data-testid')), title: short(b.getAttribute('title')), download: b.hasAttribute('download'), ...(b.tagName === 'A' ? { href: source(b.getAttribute('href')) } : {}) });
      /** 이미지 위로 4단계까지 올라가며 그 안의 버튼·링크 이름 (글 내용은 읽지 않음) */
      function nearbyButtons(el) {
        const out = []; const seen = new Set();
        let node = el.parentElement;
        for (let depth = 0; node && depth < 4 && out.length < 12; depth++, node = node.parentElement) {
          for (const b of Array.from(node.querySelectorAll('button, a[href], [role="button"]'))) {
            if (seen.has(b) || out.length >= 12) continue;
            seen.add(b);
            const l = label(b);
            if (l.aria || l.testid || l.title || l.download || l.href) out.push({ depth, visible: visible(b), ...l });
          }
        }
        return out;
      }
      function media(el) {
        const tag = el.tagName.toLowerCase();
        const src = tag === 'img' ? (el.currentSrc || el.getAttribute('src')) : tag === 'video' ? (el.currentSrc || el.getAttribute('src') || el.querySelector('source')?.getAttribute('src') || el.getAttribute('poster')) : '';
        return {
          tag, visible: visible(el), shown: box(el),
          natural: tag === 'img' ? { w: el.naturalWidth || 0, h: el.naturalHeight || 0 } : tag === 'video' ? { w: el.videoWidth || 0, h: el.videoHeight || 0 } : tag === 'canvas' ? { w: el.width || 0, h: el.height || 0 } : null,
          complete: tag === 'img' ? !!el.complete : undefined,
          hasAlt: tag === 'img' ? !!el.getAttribute('alt') : undefined,
          srcset: tag === 'img' ? !!el.getAttribute('srcset') : undefined,
          testid: short(el.getAttribute('data-testid')),
          source: source(src),
          buttons: nearbyButtons(el)
        };
      }
      const MEDIA = 'img, picture > source, canvas, video';
      const responses = all('response');
      const last = responses.slice(-2);
      const inResponse = last.map((r, i) => ({
        index: responses.length - last.length + i,
        testid: cut(r.getAttribute('data-testid')),
        busy: r.getAttribute('aria-busy') === 'true',
        media: Array.from(r.querySelectorAll(MEDIA)).filter((m) => m.tagName !== 'SOURCE').slice(0, 8).map(media)
      }));
      // 응답 밖에 놓인 큰 이미지(생성 이미지가 응답 요소 밖 갤러리에 놓일 수도 있음) — 작은 아이콘(64px 미만)은 뺌
      const inside = new Set(last.flatMap((r) => Array.from(r.querySelectorAll(MEDIA))));
      const outside = Array.from(doc.querySelectorAll(MEDIA)).filter((m) => m.tagName !== 'SOURCE' && !inside.has(m) && !responses.some((r) => r.contains(m)))
        .map(media).filter((m) => Math.max(m.shown.w, m.shown.h, m.natural?.w || 0, m.natural?.h || 0) >= 64);
      const hosts = {};
      for (const m of [...inResponse.flatMap((r) => r.media), ...outside]) { const k = `${m.source.scheme}:${m.source.host}`; hosts[k] = (hosts[k] || 0) + 1; }
      const count = (sel) => { try { return Array.from(doc.querySelectorAll(sel)).filter(visible).length; } catch { return 0; } };
      return {
        url: win.location.origin + win.location.pathname,
        responses: responses.length,
        lastResponses: inResponse,
        outsideResponses: { count: outside.length, media: outside.slice(0, 8) },
        hosts,
        progress: { stopButton: !!firstVisible('stop'), progressbar: count('[role="progressbar"]'), ariaBusy: count('[aria-busy="true"]') },
        downloadLinks: Array.from(doc.querySelectorAll('a[download]')).slice(0, 8).map(label),
        note: '읽기만 했습니다. 아무것도 입력·클릭·전송하지 않았습니다. 글·이미지 내용과 전체 주소는 읽지 않았습니다.'
      };
    }

    /** 단계·선택자 결과만 (프롬프트·응답 내용 없음) */
    function diag(stage, extra) {
      const p = probe();
      const counts = Object.fromEntries(Object.entries(p.selectors).map(([k, rows]) => [k, rows.map((r) => `${r.sel} ${r.visible}/${r.count}`)]));
      return { stage, url: p.url, loginState: p.loginState, summary: p.summary, selectors: counts, structure: p.structure, ...(extra || {}) };
    }

    // innerText 가 빈 경우(숨은 탭·화면 밖 요소 등)에는 textContent 로 — ChatGPT 응답이 빈 글로 읽혀 수집이 멈추던 문제
    const textOf = (el) => (el ? (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' ? el.value : (String(el.innerText ?? '').trim() ? el.innerText : el.textContent || '')) : '');

    function setNativeValue(el, value) {
      const proto = el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) desc.set.call(el, value); else el.value = value;
      el.dispatchEvent(new win.Event('input', { bubbles: true }));
    }
    function clearComposer(el) {
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') { setNativeValue(el, ''); return; }
      try {
        el.focus();
        const sel = win.getSelection && win.getSelection();
        if (sel) sel.selectAllChildren(el);
        if (typeof doc.execCommand === 'function' && doc.execCommand('delete', false)) return;
      } catch { /* 아래로 */ }
      el.innerHTML = '';
      el.dispatchEvent(new win.InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }));
    }
    /** 들어간 글이 요청문과 같은가 (공백 차이는 무시) */
    const landed = (el, text) => norm(textOf(el)) === norm(text);

    /** Gemini 확장(gemini-dom.js insertPrompt)과 같은 순서: insertText → 합성 붙여넣기 → 입력 이벤트 */
    async function insertPrompt(el, text) {
      const attempts = [];
      const verify = async () => { await sleep(80); return landed(el, text); };
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
        el.focus(); setNativeValue(el, text); attempts.push('native-value');
        return { ok: await verify(), method: 'native-value', attempts };
      }
      try {
        el.focus();
        const sel = win.getSelection && win.getSelection();
        if (sel) sel.selectAllChildren(el);
        if (typeof doc.execCommand === 'function') {
          attempts.push('execCommand:' + doc.execCommand('insertText', false, text));
          if (await verify()) return { ok: true, method: 'execCommand', attempts };
        }
      } catch { attempts.push('execCommand:error'); }
      try {
        if (typeof win.DataTransfer === 'function' && typeof win.ClipboardEvent === 'function') {
          clearComposer(el); el.focus();
          const dt = new win.DataTransfer(); dt.setData('text/plain', text);
          el.dispatchEvent(new win.ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
          attempts.push('paste');
          if (await verify()) return { ok: true, method: 'paste', attempts };
        }
      } catch { attempts.push('paste:error'); }
      try {
        clearComposer(el); el.focus();
        el.dispatchEvent(new win.InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true }));
        if (!(await verify())) {
          const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          el.innerHTML = text.split('\n').map((l) => `<p>${l ? esc(l) : '<br>'}</p>`).join('');
          el.dispatchEvent(new win.InputEvent('input', { inputType: 'insertText', data: text, bubbles: true }));
        }
        attempts.push('input-event');
        if (await verify()) return { ok: true, method: 'input-event', attempts };
      } catch { attempts.push('input-event:error'); }
      return { ok: false, attempts };
    }

    const enabled = (b) => b && !b.disabled && b.getAttribute('aria-disabled') !== 'true';
    const busy = () => !!firstVisible('stop');

    let current = null; // 지금 진행 중인 요청 {jobId, cancelled}

    /** 원본 크기 (jsdom 은 0 — 테스트에서는 data-nuni-natural="1792x1008") */
    function naturalSize(img) {
      const t = /^(\d+)x(\d+)$/.exec(img.getAttribute?.('data-nuni-natural') || '');
      return t ? { w: Number(t[1]), h: Number(t[2]) } : { w: img.naturalWidth || 0, h: img.naturalHeight || 0 };
    }
    /** 응답 안의 다 불러온 생성 이미지(보이는 것만, http(s), 256px 이상, 같은 주소는 하나로) — T-AI-13 사용자 PC 진단 §9 */
    function readyImages(el) {
      const out = []; const seen = new Set();
      for (const img of Array.from(el.querySelectorAll('img'))) {
        const url = String(img.currentSrc || img.getAttribute('src') || '');
        if (!/^https?:\/\//i.test(url) || seen.has(url) || !visible(img)) continue;
        const n = naturalSize(img);
        const complete = img.getAttribute?.('data-nuni-natural') ? true : !!img.complete;
        if (!complete || Math.max(n.w, n.h) < MIN_IMAGE_PX) continue;
        seen.add(url); out.push({ el: img, url, w: n.w, h: n.h });
      }
      return out;
    }
    const DOWNLOAD_LABEL = /^(다운로드|download|download image|이미지 다운로드|save|저장)$/i;
    /**
     * 받기 대안(J1): 마지막 이미지 요청에서 찾은 이미지 근처의 「다운로드」 버튼을 누른다. 서비스 워커가 직접 받기에 실패했을 때만 부른다.
     * 이미지 위로 4단계까지 올라가며 이름(aria-label·글자)이 다운로드인 버튼 하나.
     */
    function clickDownload(jobId, index = 0) {
      const img = lastImages && lastImages.jobId === jobId ? lastImages.items[index] : null;
      if (!img || !img.el.isConnected) return { ok: false, code: 'IMAGE_GONE' };
      let node = img.el.parentElement;
      for (let d = 0; node && d < 4; d++, node = node.parentElement) {
        const b = Array.from(node.querySelectorAll('button, [role="button"], a[href]')).find((x) => DOWNLOAD_LABEL.test(norm(x.getAttribute('aria-label') || x.textContent || '')));
        if (b) { b.click(); return { ok: true, label: norm(b.getAttribute('aria-label') || b.textContent || '') }; }
      }
      return { ok: false, code: 'DOWNLOAD_BUTTON_NOT_FOUND' };
    }
    let lastImages = null; // {jobId, items:[{el,url,w,h}]}

    const pathOf = (url) => { try { const u = new URL(url, win.location.href); return u.origin + u.pathname; } catch { return ''; } };
    /** 대화의 마지막 생성 이미지(응답 안, 보이는·다 불러온 것) 주소 — T-AI-14 L1 「위 이미지」 확인 */
    function lastGeneratedImage() {
      const rs = all('response');
      for (let i = rs.length - 1; i >= 0; i--) { const imgs = readyImages(rs[i]); if (imgs.length) return imgs[imgs.length - 1].url; }
      return '';
    }
    /** 응답 안의 동영상(보이는 것, http(s) 주소, 같은 주소는 하나로) — T-AI-14 사용자 PC 진단 §8: assets.grok.com mp4 */
    function readyVideos(el) {
      const out = []; const seen = new Set();
      for (const v of Array.from(el.querySelectorAll('video'))) {
        const url = String(v.currentSrc || v.getAttribute('src') || v.querySelector('source')?.getAttribute('src') || '');
        if (!/^https?:\/\//i.test(url) || seen.has(url) || !visible(v)) continue;
        const t = /^(\d+)x(\d+)$/.exec(v.getAttribute('data-nuni-natural') || '');
        const n = t ? { w: Number(t[1]), h: Number(t[2]) } : { w: v.videoWidth || 0, h: v.videoHeight || 0 };
        seen.add(url); out.push({ url, w: n.w, h: n.h });
      }
      return out;
    }
    /** 응답 안의 진행 표시(동영상 만드는 중) */
    const working = (el) => !!el && !!el.querySelector('[role="progressbar"], [aria-busy="true"]');

    /**
     * 글 단계 요청 하나. emit(event) 로 진행을 알린다:
     *  {kind:'sent'} · {kind:'progress', chars} · {kind:'result', text, codeBlocks} ·
     *  {kind:'error', sendState:'not_sent'|'uncertain'|'sent', code, message, diagnostics}
     */
    async function attachReference(input, data, cancelled){
      const m=/^data:(image\/(?:jpeg|png|webp));base64,/.exec(data);
      if(!m || data.length>24000000) return false;
      const getRoot=(el)=>el.closest('form')||el.closest('[role="form"]')||el.parentElement?.parentElement?.parentElement;
      const root=getRoot(input);
      if(!root || root===doc.body)return false;
      const isPreview=(r,el,img)=>!el.contains(img)&&((img.naturalWidth>=24&&img.naturalHeight>=24)||/^(blob:|data:image)/.test(img.src));
      const previews=(r=root,el=input)=>[...r.querySelectorAll('img')].filter(img=>isPreview(r,el,img));
      const files=[...root.querySelectorAll('input[type=file]')];
      if(files.some(x=>x.files?.length)||previews().length)return false;
      const bytes=win.atob(data.slice(m[0].length));
      const file=new win.File([Uint8Array.from(bytes,c=>c.charCodeAt(0))],"nuni-reference."+m[1].split('/')[1],{type:m[1]});
      const dt=new win.DataTransfer();dt.items.add(file);
      const picker=files.find(x=>!x.disabled&&(!x.accept||x.accept.includes('image')));
      if(picker){
        picker.files=dt.files;
        picker.dispatchEvent(new win.Event("change",{bubbles:true}));
      }else{
        input.focus();
        input.dispatchEvent(new win.ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true}));
      }
      let since=0;
      for(const start=now();now()-start<25000;await sleep(250)){
        if(cancelled()||!root.isConnected)return false;
        const imgs=previews();
        if(imgs.length===1&&imgs[0].complete&&imgs[0].naturalWidth>0&&!root.querySelector('[aria-busy=true],[role=progressbar],progress')){
          if(!since)since=now();
          if(now()-since>=1200)return async ()=>{
            for(const t0=now();now()-t0<3000;await sleep(150)){
              const curComp=firstVisible('composer')?.el||input;
              const curRoot=root.isConnected?root:getRoot(curComp);
              if(!curRoot||curRoot===doc.body)continue;
              const cur=previews(curRoot,curComp);
              if(cur.length===1&&cur[0].complete&&cur[0].naturalWidth>0)return true;
            }
            return false;
          };
        }else since=0;
      }
      return false;
    }
    async function send({ jobId, prompt, timeoutMs, mode, expectImage, reference }, emit) {
      const imageMode = mode === 'image';
      const textVideoMode = mode === 'text-video';
      const videoMode = mode === 'video' || textVideoMode;
      if (current && !current.done) current.cancelled = true; // 앞의 수집은 멈춤(다시 보내기 등)
      const me = current = { jobId, cancelled: false, done: false };
      const stop = (sendState, code, message, stage, extra) => { me.done = true; emit({ kind: 'error', sendState, code, message, diagnostics: diag(stage, extra) }); };
      const cancelled = () => me.cancelled;
      try {
        if (typeof prompt !== 'string' || !prompt.trim()) return stop('not_sent', 'BAD_REQUEST', '보낼 요청문이 비어 있습니다.', 'check');
        const signIn = firstVisible('signIn');
        const comp = firstVisible('composer');
        if (loginRequired && signIn) return stop('not_sent', 'LOGIN_REQUIRED', `${label} 탭에서 로그인해 주세요. 보내지 않았습니다.`, 'check');
        if (!comp) return stop('not_sent', 'NO_INPUT', `${label} 화면에서 입력칸을 찾지 못했습니다. 보내지 않았습니다(화면이 바뀌었을 수 있음 — 진단 정보를 보내 주세요).`, 'check');
        if (norm(textOf(comp.el))) return stop('not_sent', 'COMPOSER_NOT_EMPTY', `${label} 입력칸에 글이 남아 있습니다. 지우고 다시 시도해 주세요. 보내지 않았습니다.`, 'check');
        if (busy()) return stop('not_sent', 'SITE_BUSY', `${label} 가 아직 앞의 답을 쓰고 있습니다. 끝난 뒤 다시 시도해 주세요. 보내지 않았습니다.`, 'check');
        let verify;
        if(mode==="video"&&reference){
          verify=await attachReference(comp.el,reference,cancelled).catch(()=>false);
          if(!verify||!comp.el.isConnected||norm(textOf(comp.el)))return stop('not_sent','UPLOAD_FAILED','Grok 기준 이미지 첨부를 확인할 수 없어 요청을 보내지 않았습니다. 입력칸과 첨부를 비우세요. 계속 실패하면 기준 이미지를 저장하고 같은 대화에서 직접 제작한 뒤 파일을 가져오세요.','attach');
        }else if (mode === 'video') {
          // T-AI-14 L1: 「위 이미지」 = 대화의 마지막 생성 이미지가 그 장면 기준 이미지일 때만 보냄 (텍스트 전용 text-video 모드에서는 검사 생략)
          const lastImg = lastGeneratedImage();
          if (!expectImage || !lastImg || pathOf(lastImg) !== pathOf(expectImage)) return stop('not_sent', 'REF_NOT_LAST', `${label} 대화의 마지막 이미지가 이 장면 기준 이미지가 아닙니다(다른 이미지가 뒤에 있거나 다른 대화가 열려 있음). 기준 이미지 카드에서 「기준 이미지 재생성」으로 ${label} 에서 다시 만든 뒤 바로 동영상을 요청하거나, 동영상 프롬프트를 복사해 직접 만들어 연결해 주세요. 보내지 않았습니다.`, 'check', { lastImage: !!lastImg });
        }

        const beforeResponses = new Set(all('response'));
        const beforeUsers = all('userMessage').length;
        // 선택자가 안 맞을 때(사이트 화면이 바뀜) 쓰는 대안: 보내기 전부터 있던 요소
        const beforeEls = new WeakSet(Array.from(doc.querySelectorAll('*')));
        const ins = await insertPrompt(comp.el, prompt);
        if (!ins.ok) { try { clearComposer(comp.el); } catch { /* ignore */ } return stop('not_sent', 'INSERT_FAILED', `${label} 입력칸에 요청문을 넣지 못했습니다. 보내지 않았습니다.`, 'insert', { attempts: ins.attempts }); }
        if (cancelled()) { clearComposer(comp.el); return stop('not_sent', 'CANCELLED', '취소했습니다. 보내지 않았습니다.', 'insert'); }

        let btn = null;
        for (const t0 = now(); now() - t0 < T.sendButtonMs; await sleep(T.pollMs)) {
          const b = firstVisible('send');
          if (b && enabled(b.el)) { btn = b; break; }
        }
        if (!btn) { clearComposer(comp.el); return stop('not_sent', 'NO_SEND_BUTTON', `${label} 의 보내기 버튼을 찾지 못했습니다. 넣은 글을 지우고 멈췄습니다(보내지 않음).`, 'send', { method: ins.method }); }
        if(verify&&!(await verify())){clearComposer(comp.el);return stop('not_sent','REFERENCE_CHANGED','기준 이미지가 변경되어 전송을 멈췄습니다.','attach');}
        btn.el.click();

        // 보냈는지 확인: 새 내 메시지 또는 입력칸이 빔
        let sent = false;
        for (const t0 = now(); now() - t0 < T.sentConfirmMs; await sleep(T.pollMs)) {
          const c = firstVisible('composer');
          if (all('userMessage').length > beforeUsers || (c && !norm(textOf(c.el))) || busy()) { sent = true; break; }
        }
        if (!sent) return stop('uncertain', 'SEND_UNCERTAIN', `${label} 에 요청이 올라갔는지 확인하지 못했습니다. ${label} 화면을 확인해 주세요 — 올라갔다면 응답을 복사해 수동 연결로 넣고, 올라가지 않았다면 「다시 보내기」를 눌러 주세요. 자동으로 다시 보내지 않습니다.`, 'confirm', { sendSel: btn.sel });
        emit({ kind: 'sent', method: ins.method });

        // 새 응답 수집: 보내기 전에 없던 응답 말풍선 중 마지막(내 요청문과 같은 글은 제외)
        const promptN = norm(prompt);
        const squash = (t) => String(t || '').replace(/\s+/g, '');
        const promptS = squash(prompt);
        const compNow = () => (firstVisible('composer') || comp || {}).el || null;
        /**
         * 선택자 없이 찾기(사이트 화면이 바뀌어 응답 선택자가 하나도 안 맞을 때, 사용자 진단 2026-12-06 ChatGPT):
         * 대화 영역(main) 안에 보내기 뒤 새로 생긴 덩어리(맨 위 새 요소) 중 화면 순서로 마지막의 글 있는 것.
         * 내 메시지(사용자 메시지 클래스·요청문 일부와 같은 글), 입력칸 양식, 메뉴·툴팁·대화상자, 보내기 전부터 있던 요소는 뺀다.
         */
        const USER_SEL = '[data-message-author-role="user"], [data-turn="user"], .rich-text-user-turn, .text-user-message, .bg-user-message, [class*="user-message"]';
        const SKIP_SEL = '[role="menu"], [role="tooltip"], [role="dialog"], [role="navigation"], nav, aside, header';
        let fbUser = false; let fbCount = 0;
        const fallbackResponse = () => {
          const c = compNow(); const form = c ? (c.closest('form') || c) : null;
          const scope = doc.querySelector('main') || doc.body;
          const lenOf = new Map();
          const len = (e) => { if (!lenOf.has(e)) lenOf.set(e, squash(e.textContent)); return lenOf.get(e); };
          const userish = (e) => { try { if (e.matches(USER_SEL) || e.closest(USER_SEL) || e.querySelector(USER_SEL)) return true; } catch { /* ignore */ } const t = len(e); return !!t && !!promptS && (promptS.includes(t) || t.includes(promptS)); };
          const cands = [];
          for (const e of Array.from(scope.querySelectorAll('*'))) {
            if (beforeEls.has(e)) continue;
            if (form && (form.contains(e) || e.contains(form))) continue;
            const parent = e.parentElement;
            if (parent && !beforeEls.has(parent) && !userish(parent)) continue; // 새 덩어리의 맨 위 요소만(내 메시지와 함께 들어온 덩어리는 한 단계 안으로)
            try { if (e.closest(SKIP_SEL)) continue; } catch { /* ignore */ }
            if (userish(e)) { fbUser = true; continue; }
            if (len(e)) cands.push(e);
          }
          fbCount = cands.length;
          if (!cands.length) return null;
          const max = Math.max(...cands.map((e) => len(e).length));
          const min = Math.min(40, max);
          for (let k = cands.length - 1; k >= 0; k--) if (len(cands[k]).length >= min) return cands[k];
          return null;
        };
        const freshAll = () => all('response').filter((e) => !beforeResponses.has(e) && norm(textOf(e)) !== promptN);
        /** 새 응답 하나: 예전처럼 마지막 후보를 쓰되, 그 글이 비어 있으면(빈 자리표시·생각 중 칸 등) 화면 순서로 마지막의 글 있는 후보 */
        const fresh = () => {
          const list = freshAll();
          if (!list.length) return fallbackResponse();
          const last = list[list.length - 1] || null;
          if (!last || norm(textOf(last))) return last;
          const byDom = list.slice().sort((a, b) => (a === b ? 0 : a.compareDocumentPosition(b) & 4 ? -1 : 1));
          for (let i = byDom.length - 1; i >= 0; i--) if (norm(textOf(byDom[i]))) return byDom[i];
          return last;
        };
        /** 고른 덩어리의 모양(내용 없음): 태그·data- 속성 이름·짧은 클래스 이름 수 — 다음에 선택자를 정하기 위해 */
        const shapeOf = (el) => {
          const tally = (arr) => { const m = {}; for (const v of arr) if (v) m[v] = (m[v] || 0) + 1; return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 20)); };
          const els = [el, ...Array.from(el.querySelectorAll('*'))];
          const cls = (e) => String(e.className && typeof e.className === 'object' ? e.className.baseVal || '' : e.className || '');
          return {
            tag: el.tagName.toLowerCase(),
            tags: tally(els.map((e) => e.tagName.toLowerCase())),
            dataAttrs: tally(els.flatMap((e) => Array.from(e.attributes || []).map((a) => a.name).filter((n) => n.startsWith('data-')))),
            classes: tally(els.flatMap((e) => cls(e).split(/\s+/).filter((c) => c && c.length <= 30 && !/[\[\]:()]/.test(c))))
          };
        };
        /** 수집 진단(내용 없음): 선택자별 새 후보 수·글자 수, 쓰는 중 표시 */
        const collectInfo = () => {
          const rows = (SELECTORS.response || []).map((s) => {
            let nodes = [];
            try { nodes = Array.from(doc.querySelectorAll(s.sel)); } catch { /* 잘못된 선택자 */ }
            const f = nodes.filter((e) => !beforeResponses.has(e));
            return `${s.sel} new ${f.length} chars ${f.map((e) => String(textOf(e)).trim().length).slice(-3).join(',')}`;
          });
          const st = firstVisible('stop');
          const fb = freshAll().length ? null : fallbackResponse();
          return { fresh: rows, busy: !!st, busySel: st ? st.sel : '', busySeen, fallback: { userFound: fbUser, candidates: fbCount, chars: fb ? squash(fb.textContent).length : 0, shape: fb ? shapeOf(fb) : null } };
        };
        const start = now(); const limit = start + (timeoutMs || 8 * 60 * 1000);
        let last = ''; let lastChange = now(); let lastEmit = 0; let seen = false; let busySeen = false;
        for (;;) {
          if (cancelled()) return stop('sent', 'CANCELLED', `앱에서 중단했습니다. ${label} 화면의 생성은 직접 확인해 주세요.`, 'collect', collectInfo());
          if (now() > limit) { me.done = true; emit({ kind: 'error', sendState: 'sent', code: 'RESPONSE_TIMEOUT', message: videoMode ? `${label} 동영상이 제한 시간 안에 나오지 않았습니다. ${label} 화면을 확인해 주세요 — 동영상이 나왔으면 받아서 「동영상 연결」로 연결해 주세요. 자동으로 다시 보내지 않습니다.` : imageMode ? `${label} 이미지가 제한 시간 안에 나오지 않았습니다. ${label} 화면을 확인해 주세요 — 이미지가 나왔으면 받아서 「파일 가져오기」로 연결해 주세요. 자동으로 다시 보내지 않습니다.` : `${label} 응답이 제한 시간 안에 끝나지 않았습니다.`, partialText: imageMode ? '' : last, diagnostics: diag('collect', { chars: last.length, ...collectInfo() }) }); return; }
          const el = fresh();
          const text = el ? String(textOf(el)).trim() : '';
          if (el) seen = true;
          if (videoMode) {
            // 동영상 요청(T-AI-14 3단계): 새 응답에 보이는 mp4 가 생기고 잠시 변화가 없으면 끝. 진행 표시 없이 글만 오래 그대로면 「동영상을 만들지 않음」
            const vids = el ? readyVideos(el) : [];
            const sig = `${vids.map((v) => v.url).join('|')}#${text.length}#${el ? el.querySelectorAll('video, img').length : 0}#${working(el)}`;
            if (sig !== last) { last = sig; lastChange = now(); }
            if (el && now() - lastEmit > T.progressEveryMs) { lastEmit = now(); emit({ kind: 'progress', chars: text.length, videos: vids.length }); }
            if (vids.length && !busy() && !working(el) && now() - lastChange >= T.stableMs) {
              me.done = true;
              emit({ kind: 'result', text: '', codeBlocks: [], videos: vids.map((v) => ({ url: v.url, w: v.w, h: v.h })) });
              return;
            }
            if (el && !vids.length && !busy() && !working(el) && now() - lastChange >= T.noVideoMs) {
              me.done = true;
              emit({ kind: 'error', sendState: 'sent', code: 'VIDEO_NOT_GENERATED', message: `${label} 가 동영상을 만들지 않았습니다. ${label} 화면을 확인해 주세요 — 동영상이 있으면 받아서 「동영상 연결」로 연결하고, 없으면 동영상 프롬프트를 복사해 직접 만들어 주세요. 자동으로 다시 보내지 않습니다.`, partialText: text, diagnostics: diag('collect-video', { chars: text.length, videos: el.querySelectorAll('video').length }) });
              return;
            }
            if (!seen && now() - start > T.firstResponseMs && !busy()) {
              return stop('sent', 'NO_RESPONSE_NODE', `${label} 에 보냈지만 응답을 찾지 못했습니다(화면이 바뀌었을 수 있음). ${label} 화면에서 동영상을 받아 「동영상 연결」로 연결해 주세요.`, 'collect-video');
            }
            await sleep(T.pollMs);
            continue;
          }
          if (imageMode) {
            // 이미지 요청(T-AI-13 2단계): 새 응답에 다 불러온 이미지가 생기고 잠시 변화가 없으면 끝. 글만 오래 그대로면 「이미지를 만들지 않음」
            const imgs = el ? readyImages(el) : [];
            const sig = `${imgs.map((i) => i.url).join('|')}#${text.length}#${el ? el.querySelectorAll('img').length : 0}`;
            if (sig !== last) { last = sig; lastChange = now(); }
            if (el && now() - lastEmit > T.progressEveryMs) { lastEmit = now(); emit({ kind: 'progress', chars: text.length, images: imgs.length }); }
            if (imgs.length && !busy() && now() - lastChange >= T.stableMs) {
              me.done = true;
              lastImages = { jobId, items: imgs };
              emit({ kind: 'result', text: '', codeBlocks: [], images: imgs.map((i) => ({ url: i.url, w: i.w, h: i.h })) });
              return;
            }
            if (el && !imgs.length && !busy() && now() - lastChange >= T.noImageMs) {
              me.done = true;
              emit({ kind: 'error', sendState: 'sent', code: 'IMAGE_NOT_GENERATED', message: `${label} 가 이미지를 만들지 않고 글로만 답했습니다. ${label} 화면을 확인해 주세요 — 이미지가 있으면 받아서 「파일 가져오기」로 연결하고, 없으면 프롬프트를 고쳐 다시 요청해 주세요. 자동으로 다시 보내지 않습니다.`, partialText: text, diagnostics: diag('collect-image', { chars: text.length, imgs: el.querySelectorAll('img').length }) });
              return;
            }
            if (!seen && now() - start > T.firstResponseMs && !busy()) {
              return stop('sent', 'NO_RESPONSE_NODE', `${label} 에 보냈지만 응답을 찾지 못했습니다(화면이 바뀌었을 수 있음). ${label} 화면에서 이미지를 받아 「파일 가져오기」로 연결해 주세요.`, 'collect-image');
            }
            await sleep(T.pollMs);
            continue;
          }
          if (text !== last) { last = text; lastChange = now(); }
          // 응답 칸이 보이면 「응답 수집」으로 (생각 중이라 글이 아직 없어도)
          if (el && now() - lastEmit > T.progressEveryMs) { lastEmit = now(); emit({ kind: 'progress', chars: text.length }); }
          const isBusy = busy();
          if (isBusy) busySeen = true;
          // 선택자 없이 찾은 응답이고 중지 버튼을 한 번도 못 봤으면, 생각 중 표시 같은 짧은 글에서 끝내지 않도록 더 길게·더 오래 기다림
          const viaFallback = !!el && !freshAll().length;
          const settleMs = viaFallback && !busySeen ? Math.max(T.stableMs, T.fallbackStableMs) : T.stableMs;
          const enough = !viaFallback || Math.max(text.length, squash(el.textContent).length) >= 30;
          // 끝: 쓰는 중 표시가 없고 잠시 그대로. 쓰는 중 표시가 남아 있어도 글이 오래(busyStableMs) 그대로면 끝으로 본다(중지 버튼 선택자가 다른 버튼에 맞는 경우)
          if (text && enough && ((!isBusy && now() - lastChange >= settleMs) || now() - lastChange >= T.busyStableMs)) {
            let codeBlocks = Array.from(el.querySelectorAll('pre')).map((p) => String((p.querySelector('code') || p).textContent || '').trim()).filter(Boolean);
            // pre 가 없는 화면(사용자 진단: ChatGPT 새 화면에 pre·code 태그 없음): 코드 편집기 모양 칸
            if (!codeBlocks.length) codeBlocks = Array.from(el.querySelectorAll('.cm-content, [data-language] code, code[class*="language-"]')).map((p) => String(p.textContent || '').trim()).filter(Boolean);
            me.done = true;
            emit({ kind: 'result', text, codeBlocks, ...(isBusy ? { busyIgnored: true } : {}) });
            return;
          }
          if (!seen && now() - start > T.firstResponseMs && !isBusy) {
            return stop('sent', 'NO_RESPONSE_NODE', `${label} 에 보냈지만 응답을 찾지 못했습니다(화면이 바뀌었을 수 있음). ${label} 화면의 응답을 복사해 수동 연결로 넣어 주세요.`, 'collect', collectInfo());
          }
          await sleep(T.pollMs);
        }
      } catch (e) {
        return stop('uncertain', 'CONTENT_ERROR', `${label} 화면에서 오류가 났습니다: ${String(e && e.message || e)}`, 'error');
      }
    }

    function cancel(jobId) {
      if (current && (!jobId || current.jobId === jobId) && !current.done) { current.cancelled = true; return true; }
      return false;
    }

    return { probe, imageProbe, send, clickDownload, cancel, loginState: () => probe().loginState, hasInput: () => !!firstVisible('composer') };
  }

  root.NUNI_WEB_DOM = { create, DEFAULT_TIMING };
})(typeof window !== 'undefined' ? window : globalThis);
