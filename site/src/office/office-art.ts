/// <reference types="vite/client" />
import dayBg1 from "./art/office-bg-day@1x.webp";
import dayBg2 from "./art/office-bg-day@2x.webp";
import eveningBg1 from "./art/office-bg-evening@1x.webp";
import eveningBg2 from "./art/office-bg-evening@2x.webp";
import dayFg1 from "./art/office-fg-day@1x.webp";
import dayFg2 from "./art/office-fg-day@2x.webp";
import eveningFg1 from "./art/office-fg-evening@1x.webp";
import eveningFg2 from "./art/office-fg-evening@2x.webp";
import { BASE_VIEW, MAX_ZOOM } from "./camera";

const ART = {
  day: { 1: [dayBg1, dayFg1], 2: [dayBg2, dayFg2] },
  evening: { 1: [eveningBg1, eveningFg1], 2: [eveningBg2, eveningFg2] },
} as const;

// 실제 SVG 표시 폭을 읽을 수 있도록 DOM에 붙인 뒤, 확대 또는 리사이즈 때 호출한다.
export function updateSceneArt(svg: SVGElement, scale: number): void {
  if (svg.dataset.render !== "3d") return;
  const pixels = svg.clientWidth * window.devicePixelRatio * scale;
  const density = scale >= MAX_ZOOM || pixels > BASE_VIEW.width ? 2 : 1;
  if (svg.dataset.density === String(density)) return;
  svg.dataset.density = String(density);
  const light = svg.dataset.phase === "night" || svg.dataset.phase === "evening" ? "evening" : "day";
  const [background, foreground] = ART[light][density];
  svg.querySelector(".office-bg")!.setAttribute("href", background);
  svg.querySelector(".office-fg")!.setAttribute("href", foreground);
}
