/// <reference types="vite/client" />
import { breaks as frame, roles, moods } from "../../../art/office/sprites.json";
import { MAX_ZOOM } from "./camera";
import type { DayPhase } from "./events";
import type { OfficeState } from "./state";
import { selectionKey, type Mood, type Selection } from "./view-model";

// 번들에는 해시 URL만 넣는다. 실제 요청은 해당 조명, 현재 배율, 화면에 있는 역할로 제한한다.
const studio = import.meta.glob<string>("./studio/*.webp", { eager: true, import: "default", query: "?no-inline" });
const breaks = import.meta.glob<string>("./art/office-break-*.webp", { eager: true, import: "default", query: "?no-inline" });
const staff = ["staff-0", "staff-1", "staff-2"] as const;
export const FIGURE_SCALE = 0.84;

export function lightFor(phase?: string) {
  return phase === "night" || phase === "evening" ? "evening" : "day";
}

export function spriteFor(state: OfficeState, selection: Selection, mood: Mood) {
  let role = selectionKey(selection);
  if (selection.kind === "staff") {
    const color = state.projects.find((project) => project.key === selection.project)?.color.toUpperCase();
    const match = staff.find((key) => roles[key].body === color);
    if (!match) return null;
    role = match;
  }
  const href = studio[`./studio/office-work-${role}.webp`];
  if (!href) return null;
  return { href, role, rest: moods.indexOf(mood), rows: ["lead", "planner", "gardener"].includes(role) ? 9 : role.startsWith("staff-") ? 7 : 5 };
}

export function tile(index: number, columns = 4) {
  return `${index % columns * frame.width} ${Math.floor(index / columns) * frame.height} ${frame.width} ${frame.height}`;
}

export function coffeeArt(role: string, phase?: string) {
  return breaks[`./art/office-break-${role}-${lightFor(phase)}.webp`];
}

export function updateSceneArt(svg: SVGElement, scale: number): void {
  if (svg.dataset.render !== "3d") return;
  const pixels = svg.clientWidth * window.devicePixelRatio * scale;
  const density = scale >= MAX_ZOOM || pixels > 768 ? 2 : 1;
  if (svg.dataset.density === String(density)) return;
  svg.dataset.density = String(density);
  const light = svg.dataset.phase === "morning" ? "day" : svg.dataset.phase;
  for (const layer of ["bg", "fg"]) {
    svg.querySelector(`.office-${layer}`)!.setAttribute("href", studio[`./studio/office-${layer}-${light}@${density}x.webp`]);
  }
}
