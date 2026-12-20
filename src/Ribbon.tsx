import type { ReactNode } from "react";

// Commands live beside the controls they describe, inside each step's own panel.
const tips: Record<string, string> = {
  "구간 편집": "파형에서 구간을 선택하고 편집 방식을 고르세요.",
  적용: "원본을 보존하고 편집 결과를 별도 테이크로 만듭니다.",
  "편집 이력": "편집 전후 테이크를 비교하세요.",
  "대상 · 상태": "기준 테이크를 선택하고 장면 구성을 검토하세요.",
  구성: "화풍을 정한 뒤 AI 또는 로컬 초안으로 시작하세요.",
  완료: "모든 장면의 경계와 설명을 확인한 뒤 확정하세요.",
  "대상 · 진행": "제작 범위와 저장된 결과를 확인하세요.",
  "일괄 제작": "비어 있는 작업만 순서대로 요청합니다.",
  "AI 일괄 제작": "동영상 연결을 확인하고 두 클립으로 먼저 시험할 수 있습니다.",
  "대상 · 확인": "출력할 테이크를 고르고 장면과 자막을 확인하세요.",
  연출: "전체 장면에 적용할 연출을 선택합니다.",
  내보내기: "자막 파일을 따로 저장합니다.",
};
export function Ribbon({
  children,
  label,
  disabled = false,
}: {
  children: ReactNode;
  label: string;
  disabled?: boolean;
}) {
  return (
    <fieldset className="actionGroup" disabled={disabled} aria-label={label}>
      {tips[label] && <p>{tips[label]}</p>}
      <div className="actionItems">{children}</div>
    </fieldset>
  );
}
