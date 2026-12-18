import { paths, validEffect } from "../src/effects.ts";
export function photoFilters(c, count, w, h, fps) {
  if (!validEffect(c)) throw Error("사진 효과가 올바르지 않습니다.");
  const p = paths[c.move],
    s = (c.strength ?? 100) / 100;
  const t = (name) => {
    const v = "(" + name + "/" + Math.max(1, count - 1) + ")";
    return c.curve === "smooth"
      ? "(" + v + "*" + v + "*(3-2*" + v + "))"
      : c.curve === "easeIn"
        ? "(" + v + "*" + v + ")"
        : c.curve === "easeOut"
          ? "(" + v + "*(2-" + v + "))"
          : v;
  };
  const f = t("on");
  function mix(a, b, k) {
    return (
      "(" +
      s +
      "*(" +
      a +
      "+(" +
      (b - a) +
      ")*" +
      f +
      (k ? "+(" + k + ")*sin(PI*" + f + ")" : "") +
      "))"
    );
  }
  const z = "1+" + mix(p.z0, p.z1, p.arcZoom);
  const axis = (d, a, b, k) =>
    "(" + d + "-" + d + "/zoom)/2-" + d + "/zoom*" + mix(a, b, k);
  const x = axis("iw", p.x0, p.x1, p.arcX),
    y = axis("ih", p.y0, p.y1, p.arcY);
  const margin = Math.abs(p.turn) * s * 0.034;
  const W = Math.ceil((w * (1 + margin)) / 2) * 2,
    H = Math.ceil((h * (1 + margin)) / 2) * 2;
  const filters = [];
  if (c.move !== "still") filters.push("format=yuv444p");
  filters.push(
    `zoompan=z='${z}':x='${x}':y='${y}':d=${count}:s=${W}x${H}:fps=${fps}`,
  );
  const v = t("n");
  if (p.turn)
    filters.push(`rotate='${p.turn * s}*PI/180*(2*${v}-1)'`, `crop=${w}:${h}`);
  const eq = (expr) => filters.push("eq=" + expr + ":eval=frame");
  switch (c.tone) {
    case "mono":
      eq("saturation=0");
      break;
    case "memory":
      eq("saturation='1-" + v + "'");
      break;
    case "color":
      eq("saturation='" + v + "'");
      break;
    case "vivid":
      eq("saturation=" + (1 + 0.45 * s));
      break;
    case "mist":
      eq("contrast=" + (1 - 0.32 * s) + ":brightness=" + 0.085 * s);
      break;
    case "dusk":
    case "dawn":
    case "pulse": {
      const change =
        c.tone === "pulse"
          ? ".22*sin(PI*" + v + ")"
          : c.tone === "dawn"
            ? "-.45*(1-" + v + ")"
            : "-.45*" + v;
      eq(`contrast='1+${s}*(${change})':brightness='0.5*${s}*(${change})'`);
      break;
    }
    case "focus":
    case "defocus":
    case "dream": {
      const sigma = Math.min(w, h) * 0.0052 * s;
      if (c.tone === "dream") filters.push("gblur=sigma=" + sigma * 0.45);
      else {
        const f = t("(T*" + fps + ")");
        const amount = c.tone === "focus" ? "1-" + f : f;
        const value = sigma + "*(" + amount + ")";
        filters.push(
          `sendcmd=c='0 [expr] gblur sigma ${value},[expr] gblur sigmaV ${value}'`,
          "gblur=sigma=" + (c.tone === "focus" ? sigma : 0),
        );
      }
      break;
    }
  }
  return filters;
}
