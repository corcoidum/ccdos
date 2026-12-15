/// <reference types="vite/client" />
import { frame, roles } from "../../../art/office/sprites.json";
import dayBg1 from "./art/office-bg-day@1x.webp";
import dayBg2 from "./art/office-bg-day@2x.webp";
import eveningBg1 from "./art/office-bg-evening@1x.webp";
import eveningBg2 from "./art/office-bg-evening@2x.webp";
import dayFg1 from "./art/office-fg-day@1x.webp";
import dayFg2 from "./art/office-fg-day@2x.webp";
import eveningFg1 from "./art/office-fg-evening@1x.webp";
import eveningFg2 from "./art/office-fg-evening@2x.webp";
import { BASE_VIEW, MAX_ZOOM } from "./camera";
import type { DayPhase } from "./events";
import type { OfficeState } from "./state";
import { selectionKey, type Mood, type Selection } from "./view-model";

const ART = {
  day: { 1: [dayBg1, dayFg1], 2: [dayBg2, dayFg2] },
  evening: { 1: [eveningBg1, eveningFg1], 2: [eveningBg2, eveningFg2] },
} as const;

// URL만 묶고, 브라우저는 현재 조명·표정에 해당하는 파일만 요청한다.
const sprites = import.meta.glob<string>("./art/office-sprite-*.webp", {
  eager: true, import: "default", query: "?no-inline",
});
const staff = ["staff-0", "staff-1", "staff-2"] as const;

export function lightFor(phase?: string): keyof typeof ART {
  return phase === "night" || phase === "evening" ? "evening" : "day";
}

export function spriteFor(state: OfficeState, selection: Selection, phase: DayPhase, mood: Mood) {
  let role = selectionKey(selection);
  if (selection.kind === "staff") {
    // 책상 순서가 바뀌더라도 프로젝트 색을 따른다. 나머지 색은 기존 SVG를 사용한다.
    const color = state.projects.find((project) => project.key === selection.project)?.color.toUpperCase();
    const match = staff.find((key) => roles[key].body === color);
    if (!match) return null;
    role = match;
  }
  const href = sprites[`./art/office-sprite-${role}-${mood}-${lightFor(phase)}.webp`];
  if (!href) return null;
  return { href, role, width: frame.width / 2, height: frame.height / 2, footX: frame.footX / 2, footY: frame.footY / 2 };
}

const breakArt = import.meta.glob<string>(["./art/office-break-*.webp", "./art/office-row-*.webp", "./art/office-saucer-*.webp"], {
  eager: true, import: "default", query: "?no-inline",
});

export function coffeeArt(role: string, phase?: string) {
  const url = (name: string) => breakArt[`./art/office-${name}-${lightFor(phase)}.webp`];
  return { sheet: url(`break-${role}`), saucer: url("saucer"), row: url("row") };
}

// 실제 SVG 표시 폭을 읽을 수 있도록 DOM에 붙인 뒤, 확대 또는 리사이즈 때 호출한다.
export function updateSceneArt(svg: SVGElement, scale: number): void {
  if (svg.dataset.render !== "3d") return;
  const pixels = svg.clientWidth * window.devicePixelRatio * scale;
  const density = scale >= MAX_ZOOM || pixels > BASE_VIEW.width ? 2 : 1;
  if (svg.dataset.density === String(density)) return;
  svg.dataset.density = String(density);
  const light = lightFor(svg.dataset.phase);
  const [background, foreground] = ART[light][density];
  svg.querySelector(".office-bg")!.setAttribute("href", background);
  svg.querySelector(".office-fg")!.setAttribute("href", foreground);
}
