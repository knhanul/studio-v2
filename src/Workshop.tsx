import { AISettings } from "./AssistPanel";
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
// The six checks behind the progress figure, named and grouped like the
// editor's step list.
const stages = [
  "작품 준비",
  "낭송 녹음",
  "자막 맞추기",
  "스토리보드",
  "미디어 제작",
  "영상 출력",
];
const stageGroups: [string, number[]][] = [
  ["준비", [0]],
  ["낭송", [1, 2]],
  ["영상", [3, 4]],
  ["출력", [5]],
];
// An original short poem to try the whole flow without preparing a text.
const sample = {
  title: "첫눈 오는 아침",
  author: "누니 예제",
  body: "창문을 열면\n하얀 숨이 먼저 나간다\n\n아무도 밟지 않은 길 위에\n오늘의 첫 문장을 쓴다\n\n천천히, 아주 천천히\n눈이 내 이름을 부른다",
};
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
        <small>v2 · 0.23.0</small>
        <AISettings locked={busy} />
        <div className="spacer">작품 관리</div>
        {window.nuniFolder && (
          <button
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                const res = await window.nuniFolder!.open();
                if (res) start(session(validate(res.project as any)));
              })
            }
          >
            작품 폴더 열기
          </button>
        )}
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
            {!list.length && items.length > 0 && (
              <div className="emptyWorks">
                <strong>조건에 맞는 작품이 없습니다.</strong>
                <p>검색어와 분류를 확인하세요.</p>
              </div>
            )}
            {!items.length && (
              <div className="emptyWorks quickStart">
                <strong>첫 작품을 시작하세요</strong>
                <ol>
                  <li>
                    <b>원문 붙여넣기</b>
                    <span>
                      낭송할 시를 붙여 넣습니다. 빈 줄로 연을 나눕니다.
                    </span>
                  </li>
                  <li>
                    <b>낭송 녹음</b>
                    <span>
                      읽으면서 행이 바뀔 때 Space를 누르면 자막 시간도 함께
                      기록됩니다.
                    </span>
                  </li>
                  <li>
                    <b>장면 · 영상 출력</b>
                    <span>
                      쉼 위치로 나눈 장면에 그림이나 영상을 넣고 MP4로
                      저장합니다.
                    </span>
                  </li>
                </ol>
                <div>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => start(session({ ...fresh(), ...sample }, 1))}
                  >
                    예제 시로 바로 녹음해 보기
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => start(session(fresh()))}
                  >
                    ＋ 새 작품으로 시작
                  </button>
                </div>
                <p>
                  기존 작품은 오른쪽 위 ‘백업 열기’로 .nuni.json 파일을 여세요.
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
                  {stageGroups.map(([group, ids]) => (
                    <div key={group}>
                      <small>{group}</small>
                      {ids.map((i) => (
                        <span
                          className={item.stages[i] ? "complete" : ""}
                          key={i}
                        >
                          {item.stages[i] ? "✓" : "○"} {stages[i]}
                        </span>
                      ))}
                    </div>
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
