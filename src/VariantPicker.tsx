import { useRef, useState } from "react";
import { Ribbon } from "./Ribbon";
import { Select, saved } from "./AssistPanel";
import { names } from "./assist";
import { accent, withAccent, type Library } from "./media.ts";
import type { Board } from "./board.ts";
import { looks, subjects, energies } from "./art.ts";
import {
  variantText,
  variantAsk,
  comparisonKey,
  examples,
  readVariants,
  type Variant,
} from "./variants.ts";
import "./variants.css";
export function VariantPicker({
  b,
  m,
  save,
  working,
  busy,
}: {
  b: Board;
  m: Library;
  save: (m: Library) => void;
  working: (v: boolean) => void;
  busy: boolean;
}) {
  const box = useRef<HTMLDialogElement>(null),
    request = useRef<HTMLTextAreaElement>(null);
  const key = comparisonKey(b),
    cache = m.comparison?.key === key ? m.comparison : undefined,
    current = accent(b, m);
  const [provider, setAI] = useState(saved),
    [count, setCount] = useState(cache?.items.length ?? 3),
    [note, setNote] = useState(cache?.note ?? ""),
    [manual, show] = useState(false),
    [raw, reply] = useState(""),
    [msg, say] = useState(""),
    [at, pick] = useState(-1);
  const ask = variantAsk(b, count, note),
    list = cache?.items ?? [],
    chosen = list[at];
  const heading = b.art
    ? [
        looks.find((l) => l[0] === b.art!.id)![1],
        subjects[b.art.subject][0],
        energies[b.art.energy][0],
      ].join(" · ")
    : "공통 연출 기준";
  function present(items: Variant[], source: string) {
    save({ ...m, comparison: { key, items, source, note } });
    pick(-1);
    show(false);
    say("후보를 선택한 뒤 적용하세요. 현재 설정은 유지됩니다.");
  }
  function parse(text: string, source: string) {
    try {
      present(readVariants(text, count), source);
    } catch (e) {
      say((e as Error).message);
      show(true);
    }
  }
  async function askAI() {
    working(true);
    say("응답을 기다리는 중입니다.");
    try {
      const out = await window.nuniAI!.request("style", provider, ask);
      reply(out);
      parse(out, names[provider]);
    } catch (e) {
      say(String(e));
    } finally {
      working(false);
    }
  }
  function apply(v: string) {
    save(withAccent(b, m, v));
    box.current?.close();
  }
  return (
    <>
      <Ribbon label="연출" disabled={busy}>
        <button
          onClick={() => {
            pick(list.findIndex((x) => variantText(x) === current));
            say("");
            show(false);
            box.current?.showModal();
          }}
        >
          AI 화풍 비교
        </button>
      </Ribbon>
      <dialog
        aria-label="AI 화풍 비교"
        className="variantBox"
        ref={box}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="vHead">
          <div>
            <h2>세부 화풍 비교</h2>
            <span>{heading}</span>
          </div>
          <button disabled={busy} onClick={() => box.current?.close()}>
            닫기
          </button>
        </div>
        <div className="vBody">
          <fieldset disabled={busy} className="vRequest">
            <b>추천 후보 수</b>
            <div className="vCount">
              {[3, 6].map((n) => (
                <button
                  key={n}
                  aria-pressed={count === n}
                  onClick={() => {
                    setCount(n);
                    say("");
                  }}
                >
                  {n}개
                </button>
              ))}
            </div>
            <label>
              추가 요청
              <textarea
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="예) 꽃잎의 움직임을 살리고 쓸쓸한 분위기는 유지해 주세요."
              />
            </label>
            {window.nuniAI && (
              <>
                <Select id={provider} set={setAI} />
                <button className="primary" onClick={askAI}>
                  {names[provider]}에 추천 요청
                </button>
              </>
            )}
            <button onClick={() => show(!manual)} aria-expanded={manual}>
              {manual ? "후보로 돌아가기" : "요청문 복사 · 응답 입력"}
            </button>
            <button onClick={() => present(examples(b, count), "기본 예시")}>
              기본 예시 {count}개 보기
            </button>
            <small>
              기본 예시는 AI를 호출하지 않습니다. 새 목록은 최근 후보를
              대체합니다.
            </small>
            <b>현재 추가 화풍</b>
            <p>{current || "적용된 세부 표현 없음"}</p>
          </fieldset>
          <div className="vResults">
            <div hidden={!manual} className="vManual">
              <b>화풍 추천 요청문</b>
              <textarea
                ref={request}
                aria-label="화풍 추천 요청문"
                value={ask}
                readOnly
              />
              <button
                disabled={busy}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(ask);
                    say("복사했습니다. AI에 붙여넣고 응답을 가져오세요.");
                  } catch {
                    request.current?.select();
                    say("Ctrl+C로 선택된 요청문을 복사하세요.");
                  }
                }}
              >
                추천 요청문 복사
              </button>
              <textarea
                disabled={busy}
                aria-label="추천 응답"
                placeholder="AI 응답 JSON 배열을 붙여넣으세요."
                value={raw}
                onChange={(e) => reply(e.target.value)}
              />
              <button
                disabled={busy}
                className="primary"
                onClick={() => parse(raw, "직접 입력")}
              >
                추천 읽기
              </button>
            </div>
            {!manual &&
              (!cache ? (
                <div className="vEmpty">
                  <h2>같은 화풍에서 빛과 구도를 바꿔 보세요</h2>
                  <p>
                    {window.nuniAI
                      ? "왼쪽에서 AI를 선택해 추천을 요청하세요."
                      : "왼쪽에서 요청문을 복사해 AI에 전달한 뒤 응답을 입력하세요."}
                  </p>
                  <p>기본 예시로 먼저 비교해 볼 수도 있습니다.</p>
                </div>
              ) : (
                <>
                  <div className="vSource">
                    <b>
                      {cache.source} · {list.length}개
                    </b>
                    <span>색상과 설명을 비교합니다.</span>
                  </div>
                  <div className="vGrid">
                    {list.map((v, i) => (
                      <button
                        key={i}
                        disabled={busy}
                        aria-pressed={at === i}
                        onClick={() => {
                          pick(i);
                          say("");
                        }}
                      >
                        <span className="vIndex">
                          {variantText(v) === current
                            ? "현재 적용 중"
                            : at === i
                              ? "선택됨"
                              : "후보 " + (i + 1)}
                        </span>
                        <strong>{v.name}</strong>
                        {v.palette && (
                          <span className="swatches">
                            {v.palette.map((color, j) => (
                              <i
                                key={j}
                                title={color}
                                style={{ backgroundColor: color }}
                              />
                            ))}
                          </span>
                        )}
                        <span>{v.desc}</span>
                        {v.reason && <small>{v.reason}</small>}
                      </button>
                    ))}
                  </div>
                </>
              ))}
          </div>
        </div>
        <div className="vFoot">
          <button disabled={busy || !current} onClick={() => apply("")}>
            추가 화풍 해제
          </button>
          <span role="status">
            {msg ||
              (chosen ? chosen.name + " · " : "") +
                "전체 이미지·동영상 요청문에 반영됩니다. 기존 파일은 유지되며 재검토가 필요할 수 있습니다."}
          </span>
          <button
            className="primary"
            disabled={
              busy || manual || !chosen || variantText(chosen) === current
            }
            onClick={() => apply(variantText(chosen))}
          >
            선택한 화풍 적용
          </button>
        </div>
      </dialog>
    </>
  );
}
