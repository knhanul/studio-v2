// Korean postposition (조사) helper based on Hangul final consonant (받침).

function lastHangulCode(raw: string): number | null {
  const s = raw.replace(/[\s"'’”\)\]\}>.,!?·…]+$/g, "");
  for (let i = s.length - 1; i >= 0; i--) {
    const code = s.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) return code;
    if (/[0-9]/.test(s[i])) {
      // Korean reading of digits: 0(영),1(일),3(삼),6(육),7(칠),8(팔) have batchim; 1,7,8 have rieul.
      // Encode as synthetic Hangul syllable with matching jongseong.
      const d = s[i];
      if (d === "1" || d === "7" || d === "8") return 0xac00 + 8; // ㄹ 받침
      if (d === "0" || d === "3" || d === "6") return 0xac00 + 1; // 일반 받침
      return 0xac00; // 받침 없음 (2,4,5,9)
    }
  }
  return null;
}

export function hasBatchim(word: string): boolean {
  const code = lastHangulCode(word);
  if (code === null) return false;
  return (code - 0xac00) % 28 !== 0;
}

export function hasRieulBatchim(word: string): boolean {
  const code = lastHangulCode(word);
  if (code === null) return false;
  return (code - 0xac00) % 28 === 8;
}

export function particle(
  word: string,
  kind: "은/는" | "으로/로" | "이/가" | "을/를",
): string {
  const b = hasBatchim(word);
  switch (kind) {
    case "은/는":
      return b ? "은" : "는";
    case "으로/로":
      return !b || hasRieulBatchim(word) ? "로" : "으로";
    case "이/가":
      return b ? "이" : "가";
    case "을/를":
      return b ? "을" : "를";
  }
}

export function josa(
  word: string,
  kind: "은/는" | "으로/로" | "이/가" | "을/를",
): string {
  return word + particle(word, kind);
}
