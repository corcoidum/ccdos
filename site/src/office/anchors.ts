// 1배 SVG 좌표. Blender 장면과 함께 생성한 값을 사용하고 픽셀 배율은 곱하지 않는다.
import positions from "./art/office-anchors.json";
import type { ViewPoint } from "./camera";

export type Face = readonly [ViewPoint, ViewPoint, ViewPoint, ViewPoint];

function face(points: ViewPoint[]): Face {
  if (points.length !== 4) throw new Error("오피스 평면에는 네 꼭짓점이 필요합니다.");
  return [points[0], points[1], points[2], points[3]];
}

export const ANCHORS = {
  manager: positions.manager,
  lead: positions.lead,
  staff: [positions["staff-0"], positions["staff-1"], positions["staff-2"]],
  boss: positions.boss,
  planner: positions.planner,
  gardener: positions.gardener,
  pile: positions["pile-openkiki"],
  gauges: [face(positions["gauge-0"]), face(positions["gauge-1"]), face(positions["gauge-2"])],
  flags: [positions["flag-0"], positions["flag-1"], positions["flag-2"]],
  sticky: positions.sticky,
  coffee: positions.coffee,
  coffeeStop: positions["coffee-stop"],
  board: face(positions["done-board"]),
  leds: positions["server-led"],
  window: face(positions.window),
  outline: positions.outline,
} as const;

// 이미지 오류 때만 사용하는 2~6단계 SVG 가구의 원래 자리.
export type Seats = Pick<typeof ANCHORS, "manager" | "lead" | "staff" | "boss" | "planner" | "gardener" | "pile">;
export const SVG_SEATS: Seats = {
  manager: { x: 577, y: 250 },
  lead: { x: 694, y: 367 },
  staff: [{ x: 391, y: 352 }, { x: 530, y: 432 }, { x: 668, y: 512 }],
  boss: { x: 586, y: 605 },
  planner: { x: 356, y: 520 },
  gardener: { x: 967, y: 505 },
  pile: { x: 773, y: 309 },
};
