import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Select, saved } from "./AssistPanel";
import { names } from "./assist.ts";
import { detect } from "./detect.ts";
import {
  ready,
  initialScope,
  localPlan,
  readPlan,
  combine,
  type Plan,
  type Scope,
} from "./ensemble.ts";
import { Sample } from "./WeatherPanel";
import { Caption } from "./CaptionDesign";
import { TransitionOverlay } from "./SceneTransitions";
import { weatherNames } from "./weather.ts";
import { joins } from "./transitions.ts";
import { type Take } from "./model.ts";
import { type Mix } from "./timeline.ts";
import { type Project } from "./model.ts";
import {
  brief,
  describeEffect,
  directorRequest,
  inspectPhotos,
  targets,
  type Rows,
} from "./director.ts";
import "./director.css";

function Monitor({
  rows,
  row,
  mix,
  next,
  t,
}: {
  rows: Rows;
  row: Rows[number];
  mix: Mix;
  next: Mix;
  t: Take;
}) {
  const [original, toggle] = useState(false);
  const index = rows.indexOf(row),
    ratio = t.board!.ratio;
  const m = original ? mix : next;
  const preview = rows.map((r) => ({ ...r, cut: m.cuts[r.key] ?? r.cut }));
  const v = preview[index],
    w = m.weather?.[row.key],
    tr = m.transitions?.entries[row.key];
  return (
    <>
      <div className="fxControls">
        <b>
          {row.id} · {original ? "기존 설정" : "적용 결과"}
        </b>
        <button aria-pressed={original} onClick={() => toggle(!original)}>
          {original ? "추천 보기" : "기존 보기"}
        </button>
      </div>
      <div className="fxDisplay">
        <Sample
          previewLabel="연출 미리보기 위치"
          row={v}
          index={index}
          ratio={ratio}
          effect={w}
          overlay={(ms) => {
            const cue =
              !t.omitCaptions &&
              t.cues.find(
                (c) =>
                  c.start !== null &&
                  c.end !== null &&
                  c.start * 1000 <= ms &&
                  ms < c.end * 1000,
              );
            return (
              <>
                <TransitionOverlay
                  rows={preview}
                  ratio={ratio}
                  index={index}
                  time={ms}
                  settings={m.transitions}
                  weather={m.weather}
                />
                {cue && <Caption cue={cue} time={ms} mix={m} />}
              </>
            );
          }}
        />
      </div>
      <small>
        {row.asset?.kind === "image" ? describeEffect(v.cut) : "동영상 원본"} ·{" "}
        {w ? weatherNames[w.kind] : "환경 없음"}
        {index
          ? " · " +
            (tr && tr.kind !== "cut"
              ? joins[tr.kind] + " " + tr.ms + "ms"
              : "즉시 전환")
          : ""}
      </small>
    </>
  );
}
type Props = {
  p: Project;
  rows: Rows;
  mix: Mix;
  save: (m: Mix) => void;
  pause: () => void;
  lock: (v: boolean) => void;
};
export function EffectDirector({ p, rows, mix, save, pause, lock }: Props) {
  const box = useRef<HTMLDialogElement>(null),
    area = useRef<HTMLTextAreaElement>(null);
  const [provider, select] = useState(saved),
    [data, record] = useState<ReturnType<typeof brief>>(),
    [plan, list] = useState<Plan>({ items: [] }),
    [scope, setScope] = useState(initialScope),
    [checked, check] = useState(new Set<string>()),
    [index, pick] = useState(0),
    [manual, show] = useState(false),
    [source, mark] = useState(""),
    [busy, wait] = useState(false),
    [msg, say] = useState(""),
    [reply, write] = useState(""),
    [undo, remember] = useState<{ before: Mix; after: Mix }>();
  const items = plan.items,
    photos = ready(rows),
    ids = photos.map((r) => r.id),
    t = p.takes[p.active],
    request = data ? directorRequest(data) : null;
  const untouched = () =>
    new Set(photos.filter((r) => !mix.cuts[r.key]).map((r) => r.id));
  const changeBusy = (v: boolean) => {
    wait(v);
    lock(v);
  };
  function present(v: Plan, name: string) {
    setScope((s) => ({ ...s, caption: false }));
    list(v);
    mark(name);
    show(false);
    say("");
    pick(0);
  }
  async function open() {
    pause();
    show(false);
    setScope(initialScope());
    check(untouched());
    write("");
    record(undefined);
    list({ items: [] });
    mark("");
    say("음성의 쉼과 이미지 구도를 분석하고 있습니다.");
    select(saved());
    box.current!.showModal();
    changeBusy(true);
    try {
      const [images, pauses] = await Promise.all([
        inspectPhotos(rows),
        detect(t.data).catch(() => null),
      ]);
      const input = brief(p, rows, images, pauses ?? []);
      record(input);
      present(localPlan(input), "로컬 추천");
      if (!pauses || Object.keys(images).length !== targets(rows).length)
        say("일부 분석을 생략했습니다. 장면 설명을 함께 확인하세요.");
    } catch (e) {
      say(String(e));
    } finally {
      changeBusy(false);
    }
  }
  function parse(raw: string, label: string) {
    try {
      present(readPlan(raw, request!.key, rows), label);
    } catch (e) {
      say((e as Error).message);
      show(true);
    }
  }
  async function ask() {
    changeBusy(true);
    say("AI의 추천을 기다리고 있습니다.");
    try {
      const out = await window.nuniAI!.request(
        "effects",
        provider,
        request!.prompt,
      );
      write(out);
      parse(out, names[provider]);
    } catch (e) {
      say(String(e));
    } finally {
      changeBusy(false);
    }
  }
  function close() {
    box.current?.close();
    list({ items: [] });
    record(undefined);
  }
  const after = combine(mix, rows, plan, checked, scope);
  function commit() {
    remember({ before: mix, after });
    save(after);
    close();
  }
  const current = items[index],
    row = photos[index];
  return (
    <>
      <button
        className="primary fxLaunch"
        disabled={!photos.length}
        title={
          photos.length
            ? "움직임·환경·전환·자막 추천"
            : "미디어 제작에서 이미지를 등록하고 검토하세요."
        }
        onClick={open}
      >
        AI 통합 연출
      </button>
      {undo && undo.after === mix && (
        <button
          onClick={() => {
            save(undo.before);
            remember(undefined);
          }}
        >
          추천 적용 취소
        </button>
      )}
      {createPortal(
        <dialog
          className="fxDialog"
          ref={box}
          aria-label="AI 통합 연출"
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) close();
          }}
        >
          <div className="fxTop">
            <div>
              <h2>AI 통합 연출</h2>
              <small>
                이미지 {targets(rows).length}장 · 동영상{" "}
                {photos.length - targets(rows).length}개 · 미등록·재검토 장면{" "}
                {rows.length - photos.length}개 제외
              </small>
            </div>
            <button onClick={close} disabled={busy}>
              닫기
            </button>
          </div>
          <fieldset disabled={busy || !data} className="fxActions">
            {window.nuniAI && (
              <>
                <Select id={provider} set={select} />
                <button className="primary" onClick={ask}>
                  {names[provider]}에 추천 요청
                </button>
              </>
            )}
            <button
              onClick={() => {
                show(!manual);
                say("");
              }}
            >
              {manual ? "목록으로" : "요청문 · 응답 입력"}
            </button>
            <button onClick={() => present(localPlan(data!), "로컬 추천")}>
              로컬 추천
            </button>
            <small>
              AI에는 원문·장면·시간·설정·분석값을 보냅니다. 미디어 파일은
              제외합니다.
            </small>
          </fieldset>
          {manual ? (
            <div className="fxManual">
              <label>
                AI 요청문
                <textarea
                  aria-label="효과 추천 요청문"
                  readOnly
                  ref={area}
                  value={request?.prompt ?? ""}
                />
              </label>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(request!.prompt);
                    say("요청문을 복사했습니다.");
                  } catch {
                    area.current?.select();
                    say("Ctrl+C로 복사하세요.");
                  }
                }}
              >
                요청문 복사
              </button>
              <label>
                AI 응답
                <textarea
                  aria-label="효과 추천 응답"
                  value={reply}
                  onChange={(e) => write(e.target.value)}
                  placeholder="AI에서 받은 JSON 전체를 붙여넣으세요."
                />
              </label>
              <button disabled={busy} onClick={() => parse(reply, "직접 입력")}>
                응답 검증
              </button>
            </div>
          ) : (
            <div className="ensembleBody">
              <div className="scopeBar">
                {(
                  [
                    ["photo", "카메라·빛"],
                    ["weather", "환경 효과"],
                    ["join", "장면 전환"],
                    ["protect", "기존 장면 설정 보호"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={scope[k]}
                      disabled={
                        busy ||
                        (!plan.caption && (k === "weather" || k === "join"))
                      }
                      onChange={(e) =>
                        setScope({ ...scope, [k]: e.target.checked })
                      }
                    />
                    {label}
                  </label>
                ))}
                {plan.caption &&
                !t.omitCaptions &&
                mix.position !== "off" &&
                t.cues.length > 0 ? (
                  <label className="globalCap">
                    <input
                      type="checkbox"
                      checked={scope.caption}
                      onChange={(e) =>
                        setScope({ ...scope, caption: e.target.checked })
                      }
                    />
                    전체 자막 변경 · {plan.caption}
                  </label>
                ) : (
                  <small>
                    {plan.caption ? "자막 제외" : "이미지 효과만 지원"}
                  </small>
                )}
              </div>
              <div className="fxBody">
                <div className="fxLeft">
                  <div className="fxChoices">
                    <b>{source}</b>
                    <button
                      onClick={() => {
                        check(untouched());
                        setScope({ ...scope, protect: true });
                      }}
                    >
                      카메라 미설정
                    </button>
                    <button
                      onClick={() =>
                        check(
                          new Set(checked.size === photos.length ? [] : ids),
                        )
                      }
                    >
                      {checked.size === photos.length
                        ? "전체 해제"
                        : "전체 선택"}
                    </button>
                  </div>
                  <div className="fxList">
                    {items.map((v, i) => {
                      const r = photos[i];
                      return (
                        <div
                          className={i === index ? "fxPicked" : ""}
                          key={v.id}
                        >
                          <input
                            type="checkbox"
                            aria-label={v.id + " 적용"}
                            checked={checked.has(v.id)}
                            onChange={(e) => {
                              const s = new Set(checked);
                              if (e.target.checked) s.add(v.id);
                              else s.delete(v.id);
                              check(s);
                            }}
                          />
                          <button
                            aria-pressed={index === i}
                            onClick={() => pick(i)}
                          >
                            <b>
                              {v.id}　{r.title}
                            </b>
                            <small>
                              {((r.end - r.start) / 1000).toFixed(2)}초{" "}
                              {mix.cuts[r.key] ? " · 카메라 설정 있음" : ""}
                            </small>
                            <span>
                              {r.asset?.kind === "image"
                                ? describeEffect(v)
                                : "동영상 원본"}
                            </span>
                            {v.weather && v.join && (
                              <span>
                                {v.weather === "none"
                                  ? "환경 없음"
                                  : weatherNames[v.weather]}
                                {r.start
                                  ? " · " +
                                    joins[v.join] +
                                    (v.join === "cut" ? "" : " " + v.ms + "ms")
                                  : ""}
                              </span>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="fxRight">
                  {current && row && (
                    <>
                      <Monitor
                        key={current.id + source}
                        rows={rows}
                        row={row}
                        mix={mix}
                        next={after}
                        t={t}
                      />
                      <div className="fxReason">
                        <b>{current.id} · 추천 이유</b>
                        <p>{current.reason}</p>
                        <small>
                          {!checked.has(row.id)
                            ? "장면을 체크하면 추천이 반영됩니다."
                            : scope.protect
                              ? "이미 설정한 항목은 보호됩니다."
                              : "선택한 항목의 기존 설정을 교체합니다."}
                        </small>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
          <div className="fxBottom">
            <span role="status">
              {msg ||
                (after === mix
                  ? "변경할 항목이 없습니다. 장면과 적용 항목을 확인하세요."
                  : scope.caption
                    ? "전체 자막 디자인이 바뀝니다. 낭송과 자막 시간은 유지됩니다."
                    : "체크한 장면에만 적용합니다. 전환은 해당 장면 시작에 들어갑니다.")}
            </span>
            <button
              disabled={busy || manual || !items.length || after === mix}
              className="primary"
              onClick={commit}
            >
              {checked.size
                ? "선택 " + checked.size + "개 적용"
                : "전체 자막 적용"}
            </button>
          </div>
        </dialog>,
        document.getElementById("root")!,
      )}
    </>
  );
}
