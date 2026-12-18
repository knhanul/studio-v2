import { standard } from "./lettering.ts";
import type { Mix } from "./timeline.ts";
export const looks: Record<string, Partial<Mix>> = {
  "시 낭송": {
    lettering: {
      ...standard,
      face: "serif",
      shadow: 5,
      enter: "fade",
      exit: "fade",
      duration: 450,
    },
    box: false,
    color: "#fff7df",
    size: 5.5,
  },
  다큐멘터리: {
    lettering: {
      ...standard,
      outline: 6,
      shadow: 4,
      enter: "fade",
      duration: 200,
    },
    box: false,
    color: "#ffffff",
    size: 5,
  },
  동화: {
    lettering: {
      ...standard,
      outline: 7,
      shadow: 5,
      enter: "zoom",
      exit: "zoom",
    },
    box: false,
    color: "#ffed99",
    size: 6,
  },
  여운: {
    lettering: {
      ...standard,
      face: "serif",
      bold: false,
      shadow: 5,
      enter: "soft",
      exit: "soft",
      duration: 600,
    },
    box: false,
    color: "#ffffff",
    size: 6,
  },
  또렷하게: {
    lettering: { ...standard },
    box: true,
    color: "#ffffff",
    size: 5.5,
  },
};
