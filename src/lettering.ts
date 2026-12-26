export const faces = { sans: "고딕", serif: "명조" };
export const motions = {
  none: "없음",
  fade: "페이드",
  zoom: "확대·축소",
  soft: "초점 전환",
};
export type Lettering = {
  face: keyof typeof faces;
  bold: boolean;
  outline: number;
  shadow: number;
  margin: number;
  enter: keyof typeof motions;
  exit: keyof typeof motions;
  duration: number;
};
export type CaptionPosition = "top" | "center" | "bottom";
export type CaptionStyle = Lettering & {
  id: string;
  name: string;
  position: CaptionPosition;
  /** Multiplier relative to base mix.size (0.6 ~ 2.0) */
  scale: number;
  color: string;
  box: boolean;
};
export const standard: Lettering = {
  face: "sans",
  bold: true,
  outline: 3,
  shadow: 0,
  margin: 7,
  enter: "none",
  exit: "none",
  duration: 320,
};
export const defaultCaptionStyles = (): CaptionStyle[] => [
  {
    id: "title",
    name: "제목 (도입)",
    position: "center",
    scale: 1.45,
    color: "#ffffff",
    box: false,
    face: "serif",
    bold: true,
    outline: 3,
    shadow: 4,
    margin: 10,
    enter: "fade",
    exit: "fade",
    duration: 550,
  },
  {
    id: "author",
    name: "지은이 (부제)",
    position: "center",
    scale: 0.9,
    color: "#e6ecf7",
    box: false,
    face: "serif",
    bold: false,
    outline: 2,
    shadow: 3,
    margin: 12,
    enter: "fade",
    exit: "fade",
    duration: 500,
  },
  {
    id: "emphasis",
    name: "강조 구절",
    position: "center",
    scale: 1.2,
    color: "#fff1c4",
    box: false,
    face: "serif",
    bold: true,
    outline: 3,
    shadow: 3,
    margin: 10,
    enter: "zoom",
    exit: "fade",
    duration: 450,
  },
  {
    id: "ending",
    name: "마무리 (여운)",
    position: "center",
    scale: 1.05,
    color: "#f4f6fb",
    box: false,
    face: "serif",
    bold: false,
    outline: 2,
    shadow: 3,
    margin: 10,
    enter: "soft",
    exit: "fade",
    duration: 750,
  },
];
export function validLettering(v: Lettering) {
  const range = (x: number, n: number, m: number) =>
    Number.isInteger(x) && x >= n && x <= m;
  return (
    !!v &&
    typeof v.face === "string" &&
    Object.hasOwn(faces, v.face) &&
    typeof v.bold === "boolean" &&
    range(v.outline, 0, 10) &&
    range(v.shadow, 0, 12) &&
    range(v.margin, 3, 30) &&
    range(v.duration, 50, 1500) &&
    [v.enter, v.exit].every(
      (x) => typeof x === "string" && Object.hasOwn(motions, x),
    )
  );
}
export function validCaptionStyle(s: CaptionStyle) {
  return (
    validLettering(s) &&
    typeof s.id === "string" &&
    s.id.length >= 1 &&
    s.id.length <= 40 &&
    typeof s.name === "string" &&
    s.name.trim().length >= 1 &&
    s.name.length <= 40 &&
    ["top", "center", "bottom"].includes(s.position) &&
    Number.isFinite(s.scale) &&
    s.scale >= 0.5 &&
    s.scale <= 2.5 &&
    typeof s.color === "string" &&
    /^#[0-9a-f]{6}$/i.test(s.color) &&
    typeof s.box === "boolean"
  );
}
export function resolveCaptionStyles(styles?: CaptionStyle[]): CaptionStyle[] {
  return styles && styles.length ? styles : defaultCaptionStyles();
}
export function resolveCueLook(
  base: {
    position: "top" | "center" | "bottom" | "off";
    size: number;
    color: string;
    box: boolean;
    lettering?: Lettering;
    captionStyles?: CaptionStyle[];
  },
  styleId?: string,
) {
  if (styleId && styleId !== "body") {
    const found = resolveCaptionStyles(base.captionStyles).find(
      (s) => s.id === styleId,
    );
    if (found) {
      return {
        position: found.position,
        size: Math.max(2, Math.min(14, base.size * found.scale)),
        color: found.color,
        box: found.box,
        lettering: {
          face: found.face,
          bold: found.bold,
          outline: found.outline,
          shadow: found.shadow,
          margin: found.margin,
          enter: found.enter,
          exit: found.exit,
          duration: found.duration,
        } as Lettering,
        styleId: found.id,
      };
    }
  }
  return {
    position: base.position,
    size: base.size,
    color: base.color,
    box: base.box,
    lettering: base.lettering,
    styleId: "body",
  };
}
export function timing(v: Lettering, ms: number) {
  const d = Math.min(v.duration, Math.floor(ms * 0.4));
  return {
    intro: v.enter === "none" ? 0 : d,
    outro: v.exit === "none" ? 0 : d,
  };
}
export function frameStyle(v: Lettering, ms: number, at: number) {
  const { intro, outro } = timing(v, ms);
  const progress = Math.max(
    0,
    Math.min(1, intro ? at / intro : 1, outro ? (ms - at) / outro : 1),
  );
  const fx = at < intro ? v.enter : v.exit;
  return {
    opacity: progress,
    scale: fx === "zoom" ? 0.88 + 0.12 * progress : 1,
    blur: fx === "soft" ? 0.12 * (1 - progress) : 0,
  };
}
