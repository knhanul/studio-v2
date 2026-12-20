import { Ribbon } from "./Ribbon";
import { useState, useRef, useMemo, useEffect, Fragment } from "react";
import { Select, saved } from "./AssistPanel";
import { names } from "./assist";
import {
  basic,
  current,
  guidePrompt,
  readGuide,
  splitPoem,
  validateGuide,
  endings,
  type Guide,
  type Mark,
} from "./guide.ts";
import type { Project } from "./model.ts";

const signs = { join: "↗ 이어서", short: "/ 호흡", long: "// 여운", free: "" };
type MarkKind = "emphasis" | "breath" | "join" | "short" | "long";
const markHelp: Record<MarkKind, { label: string; desc: string }> = {
  emphasis: {
    label: "노란 밑줄 (강조어)",
    desc: "목소리에 살짝 힘을 주거나 또렷하게 감정을 실어 읽을 핵심 단어입니다.",
  },
  breath: {
    label: "/ (행 안 쉼표)",
    desc: "문장 중간에서 가볍게 숨을 고르며 잠깐 쉬어가는 지점입니다.",
  },
  join: {
    label: "↗ 이어서",
    desc: "행이 바뀌어도 끊지 말고 다음 행으로 자연스럽게 이어서 읽으세요.",
  },
  short: {
    label: "/ 호흡",
    desc: "행 끝에서 짧게 숨을 고른 뒤 다음 행으로 넘어갑니다.",
  },
  long: {
    label: "// 여운",
    desc: "행 끝에서 조금 길게 멈추어 감정의 여운을 남깁니다.",
  },
};
function Annotated({
  text,
  row,
  onPick,
}: {
  text: string;
  row: Mark;
  onPick?: (kind: MarkKind) => void;
}) {
  const start = row.emphasis ? text.indexOf(row.emphasis) : -1;
  const end = start + row.emphasis.length;
  const breath =
    row.after && text.includes(row.after)
      ? text.indexOf(row.after) + row.after.length
      : -1;
  const edges = Array.from(
    new Set(
      [0, text.length, start, end, breath].filter(
        (n) => n >= 0 && n <= text.length,
      ),
    ),
  ).sort((a, b) => a - b);
  return (
    <>
      {edges.slice(1).map((n, i) => {
        const s = text.slice(edges[i], n);
        return (
          <Fragment key={n}>
            {start >= 0 && edges[i] >= start && n <= end ? (
              <mark
                className="clickableMark"
                title={markHelp.emphasis.label + " · 클릭해 안내 보기"}
                onClick={(e) => {
                  e.stopPropagation();
                  onPick?.("emphasis");
                }}
              >
                {s}
              </mark>
            ) : (
              s
            )}
            {n === breath && (
              <span
                className="breath clickableMark"
                aria-label="가볍게 쉬기"
                title={markHelp.breath.label + " · 클릭해 안내 보기"}
                onClick={(e) => {
                  e.stopPropagation();
                  onPick?.("breath");
                }}
              >
                {" "}
                /{" "}
              </span>
            )}
          </Fragment>
        );
      })}
      {signs[row.end] && (
        <span
          className={"ending clickableMark " + row.end}
          title={
            (row.end !== "free" ? markHelp[row.end].label : "") +
            " · 클릭해 안내 보기"
          }
          onClick={(e) => {
            e.stopPropagation();
            if (row.end !== "free") onPick?.(row.end);
          }}
        >
          {signs[row.end]}
        </span>
      )}
    </>
  );
}
// `at`: while recording, the line being read (−1 before the first tap).
export function Reader({
  p,
  size,
  at,
}: {
  p: Project;
  size: number;
  at?: number;
}) {
  const [mode, show] = useState<"all" | "marks" | "flow" | "none">(() => {
    const last = localStorage.getItem("nuni-reader");
    return last === "marks" || last === "flow" || last === "none"
      ? last
      : "all";
  });
  const [legend, setLegend] = useState<MarkKind | "all" | null>(null);
  const ref = useRef<HTMLElement>(null);
  const guide = current(p.guide, p) ? p.guide : undefined;
  const live = at !== undefined;
  // Line index in the body → position among the lines that become captions.
  const spoken = useMemo(() => {
    const m = new Map<number, number>();
    p.body.split(/\r\n?|\n/).forEach((s, i) => s.trim() && m.set(i, m.size));
    return m;
  }, [p.body]);
  const cue = (index: number) => {
    const k = spoken.get(index);
    return !live || k === undefined
      ? ""
      : k < at
        ? " readDone"
        : k === at
          ? " readNow"
          : k === at + 1
            ? " readNext"
            : "";
  };
  useEffect(() => {
    if (!live) return;
    ref.current
      ?.querySelector(at < 0 ? ".readNext" : ".readNow")
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [at, live]);
  const lines = useMemo(
    () => new Map(splitPoem(p.body).map((l) => [l.index, l])),
    [p.body],
  );
  function change(next: typeof mode) {
    const el = ref.current!;
    const anchor = Array.from(
      el.querySelectorAll<HTMLElement>(".readLine"),
    ).find(
      (n) => n.getBoundingClientRect().bottom > el.getBoundingClientRect().top,
    );
    const y = anchor?.getBoundingClientRect().top;
    localStorage.setItem("nuni-reader", next);
    show(next);
    requestAnimationFrame(() => {
      if (anchor && y !== undefined && ref.current)
        ref.current.scrollTop += anchor.getBoundingClientRect().top - y;
    });
  }
  return (
    <>
      <div className="readButtons">
        <small>{p.author}</small>
        {guide && (
          <div>
            {(["all", "marks", "flow", "none"] as const).map((x, i) => (
              <button
                key={x}
                className={mode === x ? "active" : ""}
                aria-pressed={mode === x}
                onClick={() => change(x)}
              >
                {["전체 가이드", "호흡·강조", "이어 보기", "원문만"][i]}
              </button>
            ))}
            <button
              type="button"
              className={legend ? "active" : ""}
              aria-expanded={!!legend}
              onClick={() => setLegend((cur) => (cur ? null : "all"))}
              title="원문에 표시된 노란 밑줄과 호흡 기호 설명 보기"
            >
              표시 안내 ?
            </button>
          </div>
        )}
      </div>
      {guide && legend && (
        <div className="markLegend" role="note">
          <div className="row">
            <b>낭송 표시 안내</b>
            <button type="button" onClick={() => setLegend(null)}>
              닫기
            </button>
          </div>
          <ul>
            {(Object.keys(markHelp) as MarkKind[]).map((k) => (
              <li key={k} className={legend === k ? "picked" : ""}>
                <span className={"legendSample " + k}>
                  {k === "emphasis" ? (
                    <mark>강조어</mark>
                  ) : k === "breath" ? (
                    "/"
                  ) : (
                    signs[k]
                  )}
                </span>
                <span>
                  <b>{markHelp[k].label}</b> — {markHelp[k].desc}
                </span>
              </li>
            ))}
          </ul>
          <small>
            표시를 숨기고 원문만 보려면 위의 ‘원문만’ 버튼을 누르세요.
          </small>
        </div>
      )}
      <article
        ref={ref}
        style={{ fontSize: size, lineHeight: live ? 1.65 : 1.6 }}
        className={live ? "prompter" : undefined}
      >
        {!guide && live
          ? p.body.split(/\r\n?|\n/).map((s, index) =>
              s.trim() ? (
                <div className={"readLine" + cue(index)} key={index}>
                  {s}
                </div>
              ) : (
                <div key={index} className="emptyLine">
                  {s}
                </div>
              ),
            )
          : !guide
            ? p.body || "원문 없이도 녹음할 수 있어요."
            : p.body.split(/\r\n?|\n/).map((s, index) => {
                const line = lines.get(index);
                if (!line)
                  return (
                    <div key={index} className="emptyLine">
                      {s}
                    </div>
                  );
                const row = guide.rows[line.id - 1],
                  tone = guide.stanzas[line.group - 1];
                const flow = mode === "flow";
                const next = lines.get(index + 1);
                const join = !!(flow && row.end === "join" && next);

                return (
                  <div
                    className={
                      "readLine" +
                      (flow ? " flowLine" : "") +
                      (join ? " toNext" : "") +
                      cue(index)
                    }
                    key={index}
                  >
                    {mode === "all" && line.first && tone && (
                      <div className="stanzaNote">
                        {line.group}연　{tone}
                      </div>
                    )}
                    {mode === "all" && row.note && (
                      <div className="lineNote">{row.note}</div>
                    )}
                    <div>
                      {mode === "none" ? (
                        s
                      ) : (
                        <Annotated
                          text={s}
                          row={join ? { ...row, end: "free" } : row}
                          onPick={(kind) =>
                            setLegend((cur) => (cur === kind ? null : kind))
                          }
                        />
                      )}
                    </div>
                    {join ? " " : null}
                  </div>
                );
              })}
      </article>
    </>
  );
}

export function GuidePanel({
  p,
  apply,
}: {
  p: Project;
  apply: (g: Guide, record: boolean) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null),
    manual = useRef<HTMLTextAreaElement>(null);
  const [id, select] = useState(saved),
    [g, set] = useState<Guide | null>(null),
    [key, token] = useState(""),
    [reply, answer] = useState(""),
    [message, say] = useState(""),
    [busy, wait] = useState(false),
    [dirty, touch] = useState(false),
    [prev, undo] = useState<Guide | null>(null);
  const same = current(p.guide, p),
    lines = useMemo(() => splitPoem(p.body), [p.body]);
  const prompt = useMemo(
    () => (g ? guidePrompt(g, key) : ""),
    [key, g?.style, p.title, p.author, p.body],
  );
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  function renew() {
    token(crypto.randomUUID().slice(0, 12));
    answer("");
    say("");
  }
  function open() {
    select(saved());
    set(same ? p.guide! : basic(p));
    touch(false);
    undo(null);
    renew();
    modal.current?.showModal();
  }
  function close() {
    if (busy) return;
    if (dirty && !confirm("적용하지 않은 가이드 변경을 버릴까요?")) return;
    touch(false);
    modal.current?.close();
  }
  function edit(delta: Partial<Guide>) {
    set((old) => (old ? { ...old, ...delta } : null));
    touch(true);
  }
  function rowEdit(i: number, v: Partial<Mark>) {
    edit({
      rows: g!.rows.map((r, j) => (i === j ? { ...r, pin: true, ...v } : r)),
    });
  }
  function parse(v: string) {
    try {
      const { result, warnings } = readGuide(v, key, g!, names[id]);
      undo(g);
      set(result);
      touch(true);
      say(
        warnings.length
          ? "원문과 일치하지 않는 표시를 제외했습니다. 확인할 행은 " +
              warnings.join(", ") +
              "행입니다."
          : "분석을 불러왔습니다. 낭송 표시를 검토한 뒤 적용하세요.",
      );
    } catch (e) {
      say((e as Error).message);
    }
  }
  async function ask() {
    wait(true);
    say("AI 응답을 기다리는 중입니다.");
    try {
      const raw = await window.nuniAI!.request("guide", id, prompt);
      answer(raw);
      parse(raw);
    } catch (e) {
      say(String(e) + " · 다시 요청하기 전에 대화를 확인하세요.");
    } finally {
      wait(false);
    }
  }
  function commit(record: boolean) {
    try {
      const checked = validateGuide(g!);
      touch(false);
      modal.current?.close();
      apply(checked, record);
    } catch (e) {
      say((e as Error).message);
      modal.current?.scrollTo(0, 0);
    }
  }
  return (
    <>
      <div className="guideCard">
        <div className="row">
          <h2>낭송 가이드</h2>
          {same && <small>{p.guide!.origin}</small>}
        </div>
        <p>
          {same
            ? p.guide!.direction ||
              "낭송실에서 호흡과 강조 표시를 볼 수 있습니다."
            : p.guide
              ? "작품 정보가 바뀌어 이전 가이드를 숨겼습니다. 다시 작성해 주세요."
              : "화자의 감정과 쉬어 읽을 곳, 강조할 말을 정합니다."}
        </p>
        <Ribbon label="작품 분석" disabled={false}>
          <button
            className="primary wide"
            disabled={!lines.length}
            onClick={open}
          >
            {same ? "가이드 보기·수정" : "낭송 가이드 열기"}
          </button>
        </Ribbon>
      </div>
      <dialog
        className="sync guide"
        ref={modal}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        {g && (
          <>
            <div className="guideTop row">
              <h2>작품 분석과 낭송 가이드</h2>
              <button disabled={busy} onClick={close}>
                닫기
              </button>
            </div>
            <div className="guideContent">
              <div className="row">
                <b>{p.title || "제목 없는 작품"}</b>
                <small>
                  {g.stanzas.length}연 · {lines.length}행 · {g.origin}
                </small>
              </div>
              <p>
                기본 표시는 문장부호와 빈 줄로 정합니다. 호흡과 강약은 제안이며
                녹음 시간을 제한하지 않습니다.
              </p>
              <fieldset disabled={busy}>
                <div className="guideRequest">
                  <Select
                    id={id}
                    set={(v) => {
                      select(v);
                      renew();
                    }}
                  />
                  <input
                    aria-label="낭송 방향"
                    value={g.style}
                    maxLength={180}
                    placeholder="예) 차분하게, 끝으로 갈수록 힘 있게"
                    onChange={(e) => {
                      edit({ style: e.target.value });
                      renew();
                    }}
                  />
                  {window.nuniAI ? (
                    <button className="primary" onClick={ask}>
                      {names[id]} 분석 요청
                    </button>
                  ) : (
                    <button
                      className="primary"
                      onClick={() => {
                        manual.current!.closest("details")!.open = true;
                        manual.current!.select();
                      }}
                    >
                      요청문 보기
                    </button>
                  )}
                </div>
                <details className="guideManual">
                  <summary>요청문 복사와 AI 응답 붙여넣기</summary>
                  <p>
                    선택한 AI에 아래 요청문을 보내고, 같은 창에 JSON 응답을
                    붙여넣으세요. 녹음 파일은 필요하지 않습니다.
                  </p>
                  <textarea
                    ref={manual}
                    aria-label="낭송 분석 요청문"
                    value={prompt}
                    readOnly
                  />
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(prompt);
                        say("요청문을 복사했습니다.");
                      } catch {
                        manual.current?.select();
                        say("Ctrl+C를 눌러 복사하세요.");
                      }
                    }}
                  >
                    분석 요청문 복사
                  </button>
                  <textarea
                    aria-label="낭송 분석 응답"
                    placeholder="응답 JSON"
                    value={reply}
                    onChange={(e) => answer(e.target.value)}
                  />
                  <button disabled={!reply.trim()} onClick={() => parse(reply)}>
                    분석 결과 불러오기
                  </button>
                </details>
                <div role="status">{message}</div>
                {prev && (
                  <button
                    onClick={() => {
                      set(prev);
                      undo(null);
                      say("분석 전 상태로 돌아갔습니다.");
                    }}
                  >
                    분석 전으로 되돌리기
                  </button>
                )}
                <div className="analysisFields">
                  {(["theme", "speaker", "direction"] as const).map((k, i) => (
                    <div key={k}>
                      {
                        ["주제와 이미지", "화자와 감정 변화", "낭송 톤과 속도"][
                          i
                        ]
                      }
                      <textarea
                        maxLength={400}
                        value={g[k]}
                        placeholder="AI 분석 또는 직접 작성"
                        onChange={(e) => edit({ [k]: e.target.value })}
                      />
                    </div>
                  ))}
                </div>
                <p>
                  수정한 행은 자동으로 고정됩니다. 다시 분석할 때는 고정한 행을
                  유지합니다. 강조와 중간 호흡에는 원문에 한 번만 나오는 표현을
                  입력하세요.
                </p>
                {lines.map((l, i) => {
                  const r = g.rows[i];
                  return (
                    <Fragment key={l.id}>
                      {l.first && (
                        <div className="guideGroup">
                          <b>{l.group}연</b>
                          <input
                            aria-label={l.group + "연 감정"}
                            value={g.stanzas[l.group - 1]}
                            maxLength={400}
                            placeholder="이 연의 감정과 읽는 방법"
                            onChange={(e) =>
                              edit({
                                stanzas: g.stanzas.map((x, j) =>
                                  j === l.group - 1 ? e.target.value : x,
                                ),
                              })
                            }
                          />
                        </div>
                      )}
                      <div className="guideLine">
                        <div className="row">
                          <div className="guideSample">
                            <small>{l.id}</small>{" "}
                            <Annotated text={l.text} row={r} />
                          </div>
                          <label>
                            <input
                              type="checkbox"
                              checked={r.pin}
                              onChange={(e) =>
                                rowEdit(i, { pin: e.target.checked })
                              }
                            />{" "}
                            고정
                          </label>
                        </div>
                        <div className="guideInputs">
                          <select
                            aria-label={l.id + "행 끝 호흡"}
                            value={r.end}
                            onChange={(e) =>
                              rowEdit(i, { end: e.target.value as Mark["end"] })
                            }
                          >
                            {Object.entries(endings).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                          {(["emphasis", "after", "note"] as const).map(
                            (k, j) => {
                              const name = [
                                "강조할 말",
                                "이 말 뒤에 쉬기",
                                "발음·강약 메모",
                              ][j];
                              return (
                                <input
                                  key={k}
                                  aria-label={l.id + "행 " + name}
                                  placeholder={name}
                                  maxLength={j === 2 ? 100 : 160}
                                  value={r[k]}
                                  onChange={(e) =>
                                    rowEdit(i, { [k]: e.target.value })
                                  }
                                />
                              );
                            },
                          )}
                        </div>
                      </div>
                    </Fragment>
                  );
                })}
              </fieldset>
            </div>
            <div className="guideBottom">
              <small>
                {g.rows.filter((x) => x.end === "join").length}곳 이어 읽기 ·{" "}
                {g.rows.filter((x) => x.pin).length}행 고정
              </small>
              <button disabled={busy} onClick={() => commit(false)}>
                가이드 적용
              </button>
              <button
                className="dark"
                disabled={busy}
                onClick={() => commit(true)}
              >
                적용 후 낭송 녹음으로
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
