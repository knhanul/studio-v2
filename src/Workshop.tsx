import { useEffect, useState } from "react";
import {
  archive,
  catalog,
  migrate,
  openCard,
  session,
  type Card,
  type Session,
} from "./catalog.ts";
import { clock, fresh, validate } from "./model.ts";
import { steps } from "./workflow.ts";
import "./workshop.css";
import { ReadinessBadge, useReadiness } from "./Readiness";
const date = (ms: number) =>
  new Date(ms).toLocaleString("ko-KR", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const title = (item: Card) => item.alias || item.title;
const stages = ["원문", "낭송", "자막", "장면 구성", "미디어", "MP4 저장"];
export function Workshop({ start }: { start: (s: Session) => void }) {
  const [items, set] = useState<Card[]>([]),
    [id, pick] = useState(""),
    [filter, choose] = useState("all"),
    [query, search] = useState(""),
    [busy, wait] = useState(false),
    [error, alert] = useState("");
  const readiness = useReadiness();
  const reload = async () => set(await catalog());
  useEffect(() => {
    migrate()
      .catch(() =>
        alert(
          "이전 자동 저장본을 확인하지 못했습니다. 백업 파일을 열어 주세요.",
        ),
      )
      .then(reload)
      .catch(() =>
        alert("작품 저장소를 열 수 없습니다. 파일 백업을 사용하세요."),
      );
  }, []);
  const list = items.filter(
    (c) =>
      (filter === "archive"
        ? c.archived
        : !c.archived &&
          (filter === "all" ||
            (filter === "ready"
              ? c.stages[5]
              : filter === "check"
                ? c.issue || c.review > 0 || !!c.pending
                : !c.stages[5]))) &&
      [title(c), c.title, c.author]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const item = list.find((x) => x.id === id) ?? list[0];
  async function perform(fn: () => Promise<void>) {
    wait(true);
    alert("");
    try {
      await fn();
    } catch (e) {
      alert((e as Error).message || "저장된 작품을 열지 못했습니다.");
    } finally {
      wait(false);
    }
  }
  function resume(c: Card, point = c.current, copy = false, tab = point.tab) {
    void perform(async () => start(await openCard(c, point, copy, tab)));
  }
  return (
    <>
      <header>
        <b>
          <i>∿</i> NUNI <span>Studio</span>
        </b>
        <small>v2 · 0.20.0</small>
        <div className="spacer">작품 관리</div>
        <label>
          백업 열기
          <input
            type="file"
            hidden
            accept=".json"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                void perform(async () =>
                  start(session(validate(JSON.parse(await f.text())))),
                );
            }}
          />
        </label>
        <button
          className="dark"
          disabled={busy}
          onClick={() => start(session(fresh()))}
        >
          ＋ 새 작품
        </button>
      </header>
      <div className="workHome">
        <div className="workTools">
          <h1>내 작품</h1>
          <span>{list.length}편</span>
          <div className="workFilters">
            {Object.entries({
              all: "전체",
              active: "제작 중",
              check: "자막 확인",
              ready: "출력 완료",
              archive: "보관함",
            }).map(([v, label]) => (
              <button
                key={v}
                aria-pressed={filter === v}
                onClick={() => {
                  choose(v);
                  pick("");
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="작품 검색"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="작품명 또는 작가 검색"
          />
        </div>
        {error && (
          <div role="alert" className="workError">
            {error}
          </div>
        )}
        <div className="workBody">
          <div className="workList">
            <div className="workColumns">
              <b>작품명 · 최근 작업순</b>
              <b>제작 진행률</b>
              <b>마지막 작업</b>
            </div>
            {list.map((c) => (
              <button
                key={c.id}
                className="workRow"
                onClick={() => pick(c.id)}
                onDoubleClick={() => !c.archived && !busy && resume(c)}
                aria-pressed={c === item}
              >
                <div className="workTitle">
                  {c.cover ? (
                    <img src={c.cover} alt="" />
                  ) : (
                    <div className="workCover">{c.title.slice(0, 1)}</div>
                  )}
                  <div>
                    <strong>{title(c)}</strong>
                    <small>
                      {c.author || "작가 미입력"} ·{" "}
                      {c.takes ? clock(c.duration).split(".")[0] : "녹음 전"}
                    </small>
                  </div>
                </div>
                <div>
                  <b>{c.progress}%</b>
                  <progress value={c.progress} max="100" />
                  <small className={c.issue ? "warning" : ""}>{c.note}</small>
                </div>
                <div>
                  <strong>{steps[c.current.tab]}</strong>
                  <small>{date(c.updated)}</small>
                </div>
              </button>
            ))}
            {!list.length && (
              <div className="emptyWorks">
                <strong>
                  {items.length
                    ? "조건에 맞는 작품이 없습니다."
                    : "첫 작품을 시작하세요"}
                </strong>
                <p>
                  {items.length
                    ? "검색어와 분류를 확인하세요."
                    : "오른쪽 위에서 ‘＋ 새 작품’을 누르거나 기존 .nuni.json 파일을 여세요."}
                </p>
              </div>
            )}
          </div>
          {item && (
            <div className="workDetail">
              <div className="workInfo">
                {item.cover ? (
                  <img
                    className="heroCover"
                    src={item.cover}
                    alt="작품 대표 이미지"
                  />
                ) : (
                  <div className="heroCover workCover">
                    {item.title.slice(0, 1)}
                  </div>
                )}
                <h2>{title(item)}</h2>
                <small>
                  {item.alias ? item.title + " · " : ""}녹음 {item.takes}
                  개　자막 {item.lines}행　장면 {item.scenes}개
                </small>
                <div className="workSteps">
                  {stages.map((s, i) => (
                    <span className={item.stages[i] ? "complete" : ""} key={s}>
                      {item.stages[i] ? "✓" : "○"} {s}
                    </span>
                  ))}
                </div>
                <div className="workNote">
                  <strong>{item.note}</strong>
                  {!!item.review && <div>검토 표시된 자막 {item.review}행</div>}
                  {!item.archived && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        resume(
                          item,
                          item.current,
                          false,
                          item.review && !item.issue ? 3 : item.next,
                        )
                      }
                    >
                      {steps[item.review && !item.issue ? 3 : item.next]}에서
                      확인 →
                    </button>
                  )}
                </div>
                <h3>버전 기록</h3>
                <small>복구하면 별도 작품으로 열립니다.</small>
                {!item.prior && !item.versions.length && (
                  <p>
                    편집 화면에서 ‘버전 저장’을 눌러 현재 상태를 보관하세요.
                  </p>
                )}
                {[
                  ...(item.prior
                    ? [{ ...item.prior, label: "직전 자동 저장" }]
                    : []),
                  ...item.versions,
                ].map((point, i) => (
                  <button
                    className="workPoint"
                    key={i}
                    disabled={busy}
                    onClick={() => resume(item, point, true)}
                  >
                    <span>
                      <b>{point.label}</b>
                      <small>
                        {date(point.time)} · {steps[point.tab]}
                      </small>
                    </span>
                    복구
                  </button>
                ))}
              </div>
              <div className="workActions">
                {!item.archived && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => resume(item)}
                  >
                    이어하기 · {steps[item.current.tab]} →
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => resume(item, item.current, true)}
                >
                  작품 복제
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    perform(async () => {
                      await archive(item);
                      await reload();
                      pick("");
                    })
                  }
                >
                  {item.archived ? "보관함에서 꺼내기" : "보관함으로"}
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="workFoot">
          <span>
            이 기기의 앱 또는 브라우저에 저장됩니다. 다른 기기로 옮길 때는 작품
            백업을 사용하세요.
          </span>
          <ReadinessBadge readiness={readiness} />
        </div>
      </div>
    </>
  );
}
