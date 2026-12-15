// 단계 7: Blender 두 층 사이에 직원과 읽기 전용 표시를 그린다. 이미지 오류 시 SVG로 복구한다.
// 글자는 모두 textContent로만 넣는다. PR 제목 같은 데이터는 장면에 쓰지 않고 패널에만 쓴다.
import {
  STAGE_LABEL,
  STAGE_ORDER,
  moodFor,
  stageCounts,
  dayTotals,
  todayOf,
  type Mood,
  bubbleFor,
  formatRun,
  nextRun,
  type RoutineRole,
  deskProjects,
  selectionKey,
  selectionTitle,
  staleCount,
  type Selection,
} from "./view-model";
import { ANCHORS, SVG_SEATS, type Face, type Seats } from "./anchors";
import { BASE_VIEW, HOME, viewBoxAttr, type ViewPoint } from "./camera";
import type { DayPhase } from "./events";
import { spriteFor } from "./office-art";
import type { OfficeState } from "./state";

const SVG_NS = "http://www.w3.org/2000/svg";
const COS30 = Math.cos(Math.PI / 6);
const ORIGIN_X = 560;
const ORIGIN_Y = 150;

type Point = [number, number];
type Attrs = Record<string, string | number>;

// 평면 좌표(x, y, 높이 z) → 화면 좌표
export function iso(x: number, y: number, z = 0): Point {
  return [round(ORIGIN_X + (x - y) * COS30), round(ORIGIN_Y + (x + y) * 0.5 - z)];
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export function el(tag: string, attrs: Attrs = {}, children: (SVGElement | null)[] = []): SVGElement {
  const node = document.createElementNS(SVG_NS, tag) as SVGElement;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  for (const child of children) if (child) node.append(child);
  return node;
}

function text(content: string, attrs: Attrs): SVGElement {
  const node = el("text", attrs);
  node.textContent = content;
  return node;
}

function poly(points: Point[], fill: string, attrs: Attrs = {}): SVGElement {
  return el("polygon", { points: points.map(([a, b]) => `${a},${b}`).join(" "), fill, ...attrs });
}

function box(
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  colors: [top: string, left: string, right: string],
  z = 0,
): SVGElement {
  const [top, left, right] = colors;
  return el("g", {}, [
    poly([iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], left),
    poly([iso(x + w, y, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x + w, y, z + h)], right),
    poly([iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], top),
  ]);
}

const DESK: [string, string, string] = ["#F3EDE4", "#CFC2B0", "#DCD0BF"];
const MONITOR: [string, string, string] = ["#2B2F3A", "#22252E", "#2B2F3A"];

// 한국 시간 구간별 창밖 색(하늘, 건물, 해·달)과 실내 덧칠(설계 문서 8장)
const SKY: Record<DayPhase, { sky: string; city: string; orb: string; shade: string; shadeOpacity: number; lamp: number }> = {
  morning: { sky: "#F6C9A0", city: "#C98E74", orb: "#FFF1C9", shade: "#F6C9A0", shadeOpacity: 0.04, lamp: 0.06 },
  day: { sky: "#9CC9E8", city: "#7FA3BF", orb: "#FFF6D5", shade: "#FFFFFF", shadeOpacity: 0, lamp: 0.04 },
  evening: { sky: "#E9896A", city: "#7A4A5E", orb: "#FFD39A", shade: "#E9896A", shadeOpacity: 0.08, lamp: 0.14 },
  night: { sky: "#1E2A44", city: "#2C3B5E", orb: "#F6E7B8", shade: "#0B1020", shadeOpacity: 0.09, lamp: 0.22 },
};

// 왼쪽 위 → 오른쪽 위 → 오른쪽 아래 → 왼쪽 아래 순으로 잰 평면의 상대 좌표.
function onFace([a, b, c, d]: Face, u: number, v: number): Point {
  const at = (key: keyof ViewPoint) =>
    round((1 - v) * ((1 - u) * a[key] + u * b[key]) + v * ((1 - u) * d[key] + u * c[key]));
  return [at("x"), at("y")];
}

function patch(face: Face, x: number, y: number, w: number, h: number): Point[] {
  return [onFace(face, x, y), onFace(face, x + w, y), onFace(face, x + w, y + h), onFace(face, x, y + h)];
}

function sky(phase: DayPhase): SVGElement {
  const look = SKY[phase];
  const pane = ANCHORS.window;
  const group = el("g", { "aria-hidden": "true" }, [
    poly(patch(pane, 0, 0, 1, 1), look.sky, { class: "office-sky" }),
  ]);
  const skyline = [0.34, 0.47, 0.29, 0.39, 0.55, 0.37, 0.47, 0.32, 0.43, 0.51, 0.36, 0.45, 0.29, 0.4, 0.57, 0.32];
  const width = 1 / skyline.length;
  skyline.forEach((height, i) => {
    group.append(poly(patch(pane, i * width, 1 - height, width + 0.001, height), look.city));
    if (phase === "night") {
      const [x, y] = onFace(pane, (i + 0.5) * width, 1 - height + 0.08);
      group.append(el("rect", { x, y, width: 4, height: 4, fill: "#F2D27A" }));
    }
  });
  const [cx, cy] = onFace(pane, phase === "morning" || phase === "evening" ? 0.266 : 0.738, 0.48);
  group.append(el("circle", { cx, cy, r: phase === "night" ? 9 : 12, fill: look.orb }));
  return group;
}

function room(phase: DayPhase): SVGElement {
  const look = SKY[phase];
  const W = 620;
  const D = 500;
  const H = 230;
  const group = el("g", { "aria-hidden": "true" });
  group.append(
    poly([iso(0, 0), iso(0, D), iso(0, D, H), iso(0, 0, H)], "#E4D6C4"),
    poly([iso(0, 0), iso(W, 0), iso(W, 0, H), iso(0, 0, H)], "#EEE3D3"),
    poly([iso(0, 0), iso(W, 0), iso(W, D), iso(0, D)], "#D9C3A5"),
  );
  for (let i = 1; i < 12; i += 1) {
    const [x1, y1] = iso((i * W) / 12, 0);
    const [x2, y2] = iso((i * W) / 12, D);
    group.append(el("line", { x1, y1, x2, y2, stroke: "#C9B08E", "stroke-width": 1 }));
  }
  group.append(poly([iso(150, 300), iso(470, 300), iso(470, 470), iso(150, 470)], "#B8573A", { opacity: 0.22 }));

  // 창문과 도시 실루엣. 색은 한국 시간 구간을 따른다.
  group.append(poly([iso(300, 0, 70), iso(540, 0, 70), iso(540, 0, 200), iso(300, 0, 200)], look.sky, { class: "office-sky" }));
  const skyline: [number, number, number][] = [
    [305, 330, 40], [330, 350, 70], [350, 385, 52], [385, 400, 95],
    [400, 440, 60], [440, 465, 82], [465, 500, 45], [500, 535, 66],
  ];
  for (const [a, b, h] of skyline) {
    group.append(poly([iso(a, 0, 70), iso(b, 0, 70), iso(b, 0, 70 + h), iso(a, 0, 70 + h)], look.city));
    // 밤에는 건물 창에 불이 켜진다.
    if (phase === "night") {
      const [wx, wy] = iso((a + b) / 2, 0, 70 + h - 12);
      group.append(el("rect", { x: wx - 2, y: wy - 2, width: 4, height: 4, fill: "#F2D27A", opacity: 0.8 }));
    }
  }
  const [mx, my] = iso(phase === "night" ? 505 : phase === "evening" ? 330 : 470, 0, phase === "evening" ? 110 : 175);
  group.append(el("circle", { cx: mx, cy: my, r: phase === "night" ? 9 : 12, fill: look.orb }));
  const [fx1, fy1] = iso(420, 0, 70);
  const [fx2, fy2] = iso(420, 0, 200);
  group.append(el("line", { x1: fx1, y1: fy1, x2: fx2, y2: fy2, stroke: "#EEE3D3", "stroke-width": 5 }));

  // #DONE 게시판과 시계
  group.append(poly([iso(0, 70, 80), iso(0, 230, 80), iso(0, 230, 175), iso(0, 70, 175)], "#B98A5E"));
  const notes: [number, number, string][] = [
    [85, 150, "#F4D35E"], [125, 155, "#9FD3C7"], [170, 148, "#F4A261"],
    [95, 110, "#CDE7B0"], [140, 112, "#F4D35E"], [190, 108, "#9FD3C7"],
  ];
  for (const [y, z, color] of notes) {
    group.append(poly([iso(0, y, z), iso(0, y + 28, z), iso(0, y + 28, z - 22), iso(0, y, z - 22)], color));
  }
  // 목록에서 빠진 PR이 있을 때 잠깐 붙는 새 쪽지. 평소에는 보이지 않는다.
  group.append(poly([iso(0, 205, 130), iso(0, 228, 130), iso(0, 228, 110), iso(0, 205, 110)], "#FFFDF8", { class: "office-done-new" }));
  group.append(text("#DONE", { x: 430, y: 40, "font-size": 13, "font-weight": 700, fill: "#3B2C22", transform: "rotate(-30 430 40)" }));
  const [cx, cy] = iso(0, 330, 170);
  group.append(el("circle", { cx, cy, r: 16, fill: "#FAF6EF", stroke: "#7A5C45", "stroke-width": 3 }));

  // 서버 랙(실장 자리)과 화분 선반(정원사 자리)
  group.append(box(20, 20, 60, 60, 175, ["#5B6475", "#3E4554", "#4B5364"]));
  for (let k = 0; k < 6; k += 1) {
    const [lx, ly] = iso(80, 30 + k * 8, 40 + k * 22);
    group.append(el("circle", { class: "office-led office-rack-led", cx: lx + 4, cy: ly, r: 2.6, fill: k === 2 ? "#F2B54A" : "#5CD18B" }));
  }
  group.append(box(560, 20, 50, 45, 60, ["#C9A27A", "#A57E59", "#B68E67"]));
  for (const [x, y, r, color] of [[575, 35, 18, "#5E9E6E"], [595, 45, 14, "#7DB88A"]] as const) {
    const [px, py] = iso(x, y, 85);
    group.append(el("circle", { cx: px, cy: py, r, fill: color }));
  }
  return group;
}

// 책상 오른쪽 옆면의 진행 게이지 4칸: 작업 → CI → 리뷰 → 결재. PR이 있는 칸만 프로젝트 색으로 켠다.
function stageGauge(state: OfficeState, project: string, color: string, face: Face): SVGElement {
  const counts = stageCounts(state, project);
  const group = el("g", { class: "office-gauge", "data-gauge": project, "data-stages": counts.join(",") });
  STAGE_ORDER.forEach((owner, i) => {
    const start = i / 4;
    const lit = counts[i] > 0;
    group.append(
      poly(patch(face, start, 0, 0.21, 1), lit ? color : "#E6DCCD", {
        class: lit ? "office-gauge-cell is-lit" : "office-gauge-cell",
        stroke: "#B9AA95",
        "stroke-width": 0.6,
        "data-stage": STAGE_LABEL[owner],
      }),
    );
    if (counts[i] > 1) {
      const [tx, ty] = onFace(face, start + 0.105, 0.5);
      group.append(text(String(counts[i]), { x: tx, y: ty + 3, "text-anchor": "middle", "font-size": 8, "font-weight": 700, fill: "#FFFDF8" }));
    }
  });
  return group;
}

function furniture(state: OfficeState, phase: DayPhase): SVGElement {
  const group = el("g", { "aria-hidden": "true" });
  // 팀장 책상
  group.append(box(240, 60, 110, 55, 48, DESK), box(270, 70, 40, 6, 32, MONITOR, 48));
  // 사원 책상과 프로젝트 깃발
  const desks = deskProjects(state);
  [50, 210, 370].forEach((x, i) => {
    group.append(box(x, 230, 110, 55, 48, DESK), box(x + 30, 238, 44, 6, 34, MONITOR, 48));
    const project = desks[i];
    if (!project) return;
    group.append(box(x + 92, 236, 6, 6, 52, ["#8A7766", "#6E5E50", "#7E6C5D"], 48));
    const [fx, fy] = iso(x + 95, 236, 100);
    group.append(poly([[fx, fy], [fx + 30, fy + 6], [fx + 30, fy + 22], [fx, fy + 16]], project.color));
    const corner = (y: number, z: number) => {
      const [px, py] = iso(x + 110, y, z);
      return { x: px, y: py };
    };
    group.append(stageGauge(state, project.key, project.color, [corner(238, 30), corner(282, 30), corner(282, 16), corner(238, 16)]));
  });
  // 회의 탁자와 결정 대기 포스트잇
  group.append(box(430, 100, 110, 70, 40, ["#8C6A4E", "#6F5340", "#7D5F48"]));
  const [sx, sy] = iso(485, 135, 40);
  group.append(stickyNote(state, { x: sx, y: sy - 21 }));
  // 사장 책상과 결재함
  group.append(
    box(430, 380, 140, 70, 50, ["#6B4A36", "#4E3627", "#5C4030"]),
    box(450, 395, 40, 30, 14, ["#F4E9D8", "#D7C7AE", "#E3D5BE"], 50),
    box(452, 397, 36, 26, 6, ["#FFFDF8", "#E9DFCD", "#F1E8D8"], 64),
  );
  // 스탠드(러그 위, 인물과 겹치지 않는 자리)
  group.append(
    el("ellipse", { cx: 455, cy: 490, rx: 90, ry: 50, fill: "#F2B54A", opacity: SKY[phase].lamp }),
    el("line", { x1: 455, y1: 525, x2: 455, y2: 450, stroke: "#3B2C22", "stroke-width": 3 }),
    el("ellipse", { cx: 455, cy: 450, rx: 18, ry: 9, fill: "#F2B54A" }),
  );
  return group;
}

function stickyNote(state: OfficeState, { x, y }: ViewPoint): SVGElement {
  const count = staleCount(state);
  if (!count) return el("g");
  return el("g", { "aria-hidden": "true" }, [
    el("rect", { class: "office-sticky", x: x - 44, y: y - 13, width: 88, height: 26, rx: 4, fill: "#F4D35E", stroke: "#7A5C45" }),
    text(`결정 대기 ${count}`, { x, y: y + 5, "text-anchor": "middle", "font-size": 12, "font-weight": 700, fill: "#3B2C22" }),
  ]);
}

function indicators(state: OfficeState): SVGElement {
  const group = el("g", { "aria-hidden": "true", class: "office-indicators" });
  const board = ANCHORS.board;
  const [x, y] = onFace(board, 0.08, 0.23);
  group.append(text("#DONE", { "font-size": 14, "font-weight": 700, fill: "#3B2C22", transform: `translate(${x} ${y}) skewY(-30)` }));
  const colors = ["#F4D35E", "#9FD3C7", "#F4A261", "#CDE7B0", "#F4D35E", "#9FD3C7"];
  colors.forEach((fill, i) => {
    group.append(poly(patch(board, 0.08 + (i % 3) * 0.23, i < 3 ? 0.35 : 0.67, 0.15, 0.23), fill));
  });
  group.append(poly(patch(board, 0.77, 0.45, 0.15, 0.23), "#FFFDF8", { class: "office-done-new" }));
  ANCHORS.leds.forEach(({ x, y }, i) => {
    group.append(el("circle", { class: "office-led office-rack-led", cx: x, cy: y, r: 2.6, fill: i === 2 ? "#F2B54A" : "#5CD18B" }));
  });
  deskProjects(state).forEach((project, i) => {
    const { x, y } = ANCHORS.flags[i];
    group.append(
      el("line", { x1: x, y1: y, x2: x, y2: y - 43, stroke: "#806042", "stroke-width": 2.5, "stroke-linecap": "round" }),
      poly([[x, y - 43], [x + 26, y - 38], [x + 26, y - 22], [x, y - 27]], project.color),
      stageGauge(state, project.key, project.color, ANCHORS.gauges[i]),
    );
  });
  group.append(stickyNote(state, ANCHORS.sticky));
  return group;
}

function steam(): SVGElement {
  const cup = ANCHORS.coffee;
  return el("g", {
    "aria-hidden": "true",
    class: "office-steam", transform: `translate(${cup.x} ${cup.y})`, "pointer-events": "none",
    fill: "none", stroke: "#fffbeb", "stroke-width": 2.2, "stroke-linecap": "round", opacity: 0.82,
  }, [
    el("path", { d: "M-4 -6 C1 -13 -10 -16 -4 -24" }),
    el("path", { d: "M4 -8 C10 -16 -1 -21 5 -30" }),
  ]);
}

type PersonLook = { body: string; hair: string; accessory?: (cx: number, cy: number) => SVGElement[] };

function bubble(x: number, top: number, label: string, fill: string, onLeft = false): SVGElement {
  // 숫자와 공백까지 한글 한 칸으로 세면 실장 말풍선이 랙 LED를 가린다.
  const width = Math.max(40, Array.from(label).reduce((w, char) => w + (char.charCodeAt(0) < 128 ? 8 : 13), 20));
  const cx = onLeft ? x - 34 - width / 2 : x;
  const tail = onLeft
    ? `M${cx + width / 2 - 0.5},${top + 8} l7,5 l-7,5`
    : `M${cx - 5},${top + 25.5} l5,6.5 l5,-6.5`;
  return el("g", { class: "office-bubble" }, [
    el("rect", { x: cx - width / 2, y: top, width, height: 26, rx: 13, fill, stroke: "#2B2420", "stroke-width": 1.5 }),
    el("path", { d: tail, fill, stroke: "#2B2420", "stroke-width": 1.5 }),
    text(label, { x: cx, y: top + 18, "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: "#2B2420" }),
  ]);
}

function nameTag(cx: number, cy: number, label: string): SVGElement {
  return text(label, {
    x: cx,
    y: cy + 20,
    "text-anchor": "middle",
    "font-size": 12,
    "font-weight": 700,
    fill: "#3B2C22",
    stroke: "#F6EEE2",
    "stroke-width": 4,
    "paint-order": "stroke",
  });
}

// 이미지가 없을 때 쓸 SVG 표정
function face(cx: number, cy: number, mood: Mood): SVGElement[] {
  const ink = { fill: "none", stroke: "#2B2420", "stroke-width": 1.6, "stroke-linecap": "round" };
  const eyes = mood === "sleepy"
    ? [
        el("path", { d: `M${cx - 9},${cy - 48} q3,2 6,0`, ...ink }),
        el("path", { d: `M${cx + 3},${cy - 48} q3,2 6,0`, ...ink }),
      ]
    : [
        el("circle", { class: "office-eye", cx: cx - 6, cy: cy - 48, r: 2.2, fill: "#2B2420" }),
        el("circle", { class: "office-eye", cx: cx + 6, cy: cy - 48, r: 2.2, fill: "#2B2420" }),
      ];
  const mouth: Record<Mood, string> = {
    happy: `M${cx - 5},${cy - 41} q5,5 10,0`,
    calm: `M${cx - 3},${cy - 40} h6`,
    worried: `M${cx - 4},${cy - 38} q4,-4 8,0`,
    sleepy: `M${cx - 2},${cy - 40} q2,2 4,0`,
  };
  return [...eyes, el("path", { class: "office-mouth", d: mouth[mood], ...ink })];
}

// 땀방울과 z는 스프라이트에 굽지 않고 인형과 함께 움직이게 한다.
function moodMarks(cx: number, cy: number, mood: Mood): SVGElement[] {
  if (mood === "worried") {
    return [el("path", {
      class: "office-sweat", d: `M${cx + 15},${cy - 62} q5,7 0,9 q-5,-2 0,-9z`, fill: "#8FC3E8", stroke: "#5E97C2", "stroke-width": 0.8,
    })];
  }
  if (mood === "sleepy") {
    return [text("z", {
      class: "office-zzz", x: cx + 16, y: cy - 66, "font-size": 12, "font-weight": 700,
      fill: "#516593", stroke: "#F6EEE2", "stroke-width": 2, "paint-order": "stroke",
    })];
  }
  return [];
}

function personBody(cx: number, cy: number, look: PersonLook, mood: Mood = "calm"): SVGElement[] {
  return [
    el("rect", { x: cx - 14, y: cy - 34, width: 28, height: 32, rx: 12, fill: look.body }),
    el("circle", { cx, cy: cy - 50, r: 17, fill: "#F6D7BF" }),
    el("path", { d: `M${cx - 17},${cy - 52} Q${cx},${cy - 78} ${cx + 17},${cy - 52} Q${cx + 8},${cy - 62} ${cx - 17},${cy - 52}Z`, fill: look.hair }),
    ...face(cx, cy, mood),
    el("circle", { cx: cx - 10, cy: cy - 42, r: 3, fill: "#F29E8E", opacity: 0.7 }),
    el("circle", { cx: cx + 10, cy: cy - 42, r: 3, fill: "#F29E8E", opacity: 0.7 }),
    ...(look.accessory ? look.accessory(cx, cy) : []),
  ];
}

// 실장 로봇은 눈 색으로 표정을 낸다: 걱정이면 빨강, 조는 중이면 가는 선
function robotBody(cx: number, cy: number, mood: Mood = "calm"): SVGElement[] {
  const eye = mood === "worried" ? "#E5533D" : "#5CD18B";
  const eyes = mood === "sleepy"
    ? [
        el("rect", { x: cx - 9, y: cy - 50, width: 6, height: 1.6, fill: "#5CD18B" }),
        el("rect", { x: cx + 3, y: cy - 50, width: 6, height: 1.6, fill: "#5CD18B" }),
      ]
    : [el("circle", { cx: cx - 6, cy: cy - 50, r: 3, fill: eye }), el("circle", { cx: cx + 6, cy: cy - 50, r: 3, fill: eye })];
  return [
    el("rect", { x: cx - 16, y: cy - 42, width: 32, height: 40, rx: 14, fill: "#9AA5B4" }),
    el("rect", { x: cx - 13, y: cy - 60, width: 26, height: 22, rx: 9, fill: "#C3CCD7" }),
    ...eyes,
    el("line", { x1: cx, y1: cy - 60, x2: cx, y2: cy - 70, stroke: "#7A8594", "stroke-width": 2 }),
    el("circle", { class: "office-led", cx, cy: cy - 72, r: 4, fill: "#F2B54A" }),
  ];
}

type Actor = {
  selection: Selection;
  x: number;
  y: number;
  label: string;
  bubbleFill: string;
  body: (cx: number, cy: number, mood: Mood) => SVGElement[];
  motion: string;
  // 예약 근무가 있는 직원(ADR-0015). 이름표 아래에 다음 근무 시각을 단다.
  shift?: RoutineRole;
};

function shiftTag(cx: number, cy: number, label: string): SVGElement {
  return text(label, {
    class: "office-shift",
    x: cx,
    y: cy + 34,
    "text-anchor": "middle",
    "font-size": 10,
    "font-weight": 600,
    fill: "#5C4A3C",
    stroke: "#F6EEE2",
    "stroke-width": 3,
    "paint-order": "stroke",
  });
}

function figure(state: OfficeState, actor: Actor, phase: DayPhase, mood: Mood, rendered: boolean): SVGElement {
  const { x, y } = actor;
  const sprite = rendered && spriteFor(state, actor.selection, phase, mood);
  const group = el("g", { class: "office-figure" });
  const fallback = () => group.replaceChildren(...actor.body(x, y, mood), ...moodMarks(x, y, mood));
  if (!sprite) {
    fallback();
    return group;
  }
  const { width, height, footX, footY, href } = sprite;
  const image = el("image", {
    class: "office-sprite", "data-role": sprite.role, x: x - footX, y: y - footY, width, height, "aria-hidden": "true",
  });
  // 한 인형의 파일이 없어도 자리·포커스·나머지 방은 그대로 둔다.
  image.addEventListener("error", fallback, { once: true });
  image.setAttribute("href", href);
  group.append(image, ...moodMarks(x + 6, y, mood));
  return group;
}

function actorNode(state: OfficeState, actor: Actor, selected: boolean, now: Date, phase: DayPhase, captions: SVGElement, rendered: boolean): SVGElement {
  const key = selectionKey(actor.selection);
  const mood = moodFor(state, actor.selection, phase);
  const title = selectionTitle(state, actor.selection);
  const bubbleText = bubbleFor(state, actor.selection);
  const group = el("g", {
    class: `office-actor ${actor.motion}${selected ? " is-selected" : ""}`,
    role: "button",
    tabindex: 0,
    "data-select": key,
    "data-mood": mood,
    "aria-pressed": selected ? "true" : "false",
    "aria-label": bubbleText ? `${title}, ${bubbleText}` : title,
    "data-x": actor.x,
    "data-y": actor.y,
  });
  const { x, y } = actor;
  const behindDesk = rendered && key === "boss";
  group.append(
    // 76×96 프레임의 위쪽 84px와 흔들림·상하 이동까지 포함해 버튼 중심을 발에 고정한다.
    el("ellipse", { class: "office-hit", cx: x, cy: y, rx: rendered || key === "gardener" ? 44 : 31, ry: rendered ? 90 : 82, fill: "transparent" }),
    el("ellipse", { class: "office-ring", cx: x, cy: behindDesk ? y - 49 : y, rx: 26, ry: behindDesk ? 23 : 9 }),
    el("ellipse", { cx: x, cy: y, rx: 18, ry: 6, fill: "#000", opacity: 0.15 }),
    figure(state, actor, phase, mood, rendered),
  );
  const caption = el("g", { "data-caption": key }, [nameTag(x, y, actor.label)]);
  if (actor.shift) {
    // 접근성 설명은 버튼에 귀속시키고 동일한 텍스트를 앞가림 위에서 표시한다.
    const id = `office-shift-${actor.shift}`;
    const shift = shiftTag(x, y, `다음 ${formatRun(nextRun(actor.shift, now), now)}`);
    shift.id = id;
    group.setAttribute("aria-describedby", id);
    group.append(el("defs", {}, [shift]));
    caption.append(el("use", { href: `#${id}` }));
  }
  // 사장 머리 위에는 바로 뒤 사원의 이름표가 있어 결재 말풍선은 왼쪽에 둔다.
  if (bubbleText) caption.append(bubble(x, y - (behindDesk ? 62 : 112), bubbleText, actor.bubbleFill, behindDesk));
  caption.append(exclaim(x + 24, y - 92));
  captions.append(caption);
  return group;
}

// CI 실패·멈춤 사건 때만 잠깐 보이는 느낌표
function exclaim(cx: number, cy: number): SVGElement {
  return el("g", { class: "office-exclaim", "aria-hidden": "true" }, [
    el("circle", { cx, cy, r: 11, fill: "#E5533D" }),
    text("!", { x: cx, y: cy + 5, "text-anchor": "middle", "font-size": 15, "font-weight": 800, fill: "#FFFDF8" }),
  ]);
}

export function actorsFor(state: OfficeState, seats: Seats = ANCHORS): Actor[] {
  const actors: Actor[] = [
    {
      selection: { kind: "owner", owner: "manager" },
      ...seats.manager, label: "실장 · CI", bubbleFill: "#FFFDF8", motion: "is-bob",
      body: robotBody,
    },
    {
      selection: { kind: "owner", owner: "lead" },
      ...seats.lead, label: "팀장 · Claude", bubbleFill: "#FFFDF8", motion: "is-sway", shift: "lead",
      body: (cx, cy, mood) => personBody(cx, cy, {
        body: "#C8643B",
        hair: "#5A3B2A",
        accessory: (x, y) => [
          el("rect", { x: x - 11, y: y - 46, width: 9, height: 6, rx: 3, fill: "none", stroke: "#2B2420", "stroke-width": 1.6 }),
          el("rect", { x: x + 2, y: y - 46, width: 9, height: 6, rx: 3, fill: "none", stroke: "#2B2420", "stroke-width": 1.6 }),
          el("rect", { x: x + 12, y: y - 24, width: 14, height: 18, rx: 2, fill: "#F3EDE4", stroke: "#7A5C45", "stroke-width": 1.2 }),
        ],
      }, mood),
    },
  ];
  // 기획 비서(ADR-0015): 앞쪽 러그 위 빈자리에서 카드를 든 채 서 있다.
  actors.push({
    selection: { kind: "planner" },
    ...seats.planner, label: "기획 비서", bubbleFill: "#EEF3FB", motion: "is-sway", shift: "planner",
    body: (cx, cy, mood) => personBody(cx, cy, {
      body: "#4F6FA8",
      hair: "#2E2A3A",
      accessory: (x, y) => [
        el("rect", { x: x + 12, y: y - 30, width: 16, height: 20, rx: 2, fill: "#FFFDF8", stroke: "#4F6FA8", "stroke-width": 1.4 }),
        el("line", { x1: x + 15, y1: y - 24, x2: x + 25, y2: y - 24, stroke: "#C5D3EA", "stroke-width": 1.5 }),
        el("line", { x1: x + 15, y1: y - 19, x2: x + 25, y2: y - 19, stroke: "#C5D3EA", "stroke-width": 1.5 }),
        el("rect", { x: x + 15, y: y - 15, width: 6, height: 3, fill: "#F2B54A" }),
      ],
    }, mood),
  });
  deskProjects(state).forEach((project, i) => {
    const { x, y } = seats.staff[i];
    actors.push({
      selection: { kind: "staff", project: project.key },
      x, y, label: `사원 · ${project.name}`, bubbleFill: "#FFFDF8", motion: "is-type",
      body: (cx, cy, mood) => personBody(cx, cy, { body: project.color, hair: i === 1 ? "#4A3426" : "#2B2420" }, mood),
    });
  });
  actors.push(
    {
      selection: { kind: "owner", owner: "boss" },
      ...seats.boss, label: "사장", bubbleFill: "#FCE9C9", motion: "",
      body: (cx, cy, mood) => personBody(cx, cy, {
        body: "#22325A",
        hair: "#3B2C22",
        accessory: (x, y) => [el("rect", { x: x + 16, y: y - 33, width: 10, height: 16, rx: 3, fill: "#C8643B" })],
      }, mood),
    },
    {
      selection: { kind: "gardener" },
      ...seats.gardener, label: "정원사", bubbleFill: "#E9F4EC", motion: "is-sway", shift: "gardener",
      body: (cx, cy, mood) => personBody(cx, cy, {
        body: "#6E9F5A",
        hair: "#7A5232",
        accessory: (x, y) => [el("path", { d: `M${x + 16},${y - 25} h14 v10 h-14z M${x + 30},${y - 22} l10,-6`, fill: "#8FB7C9", stroke: "#5E7F8E", "stroke-width": 1.5 })],
      }, mood),
    },
  );
  return actors;
}

function openkikiPile(state: OfficeState, selected: boolean, { x, y }: ViewPoint, captions: SVGElement): SVGElement | null {
  const project = state.projects.find((item) => item.key === "openkiki");
  if (!project) return null;
  const selection: Selection = { kind: "project", project: "openkiki" };
  const count = bubbleFor(state, selection);
  const group = el("g", {
    class: `office-actor${selected ? " is-selected" : ""}`,
    role: "button",
    tabindex: 0,
    "data-select": selectionKey(selection),
    "aria-pressed": selected ? "true" : "false",
    "aria-label": `${selectionTitle(state, selection)}${count ? `, ${count}` : ""}`,
  });
  // 팀장 책상 오른쪽 끝에 쌓인 서류 더미
  const [ox, oy] = iso(0, 0);
  group.append(
    el("rect", { class: "office-hit", x: x - 25, y: y - 24, width: 50, height: 48, fill: "transparent" }),
    el("ellipse", { class: "office-ring", cx: x, cy: y + 2, rx: 27, ry: 10 }),
    el("g", { transform: `translate(${x - ox} ${y - oy})` }, [
      box(-12, -10, 24, 20, 10, ["#FFFDF8", "#E9DFCD", "#F1E8D8"]),
      box(-10, -8, 20, 16, 8, ["#F4E9D8", "#D7C7AE", "#E3D5BE"], 10),
    ]),
  );
  const caption = el("g", { "data-caption": selectionKey(selection) }, [nameTag(x, y + 4, project.name)]);
  if (count) caption.append(bubble(x, y - 64, count, "#EEE9F7"));
  caption.append(exclaim(x + 26, y - 30));
  captions.append(caption);
  group.setAttribute("data-x", String(x));
  group.setAttribute("data-y", String(y));
  return group;
}

export function buildScene(state: OfficeState, selectedKey: string, phase: DayPhase = "night", now: Date = new Date()): SVGElement {
  const svg = el("svg", {
    class: "office-scene",
    "data-phase": phase,
    viewBox: viewBoxAttr(HOME),
    role: "group",
  });

  function draw(rendered: boolean): void {
    const seats = rendered ? ANCHORS : SVG_SEATS;
    const captions = el("g", { class: "office-captions", "aria-hidden": "true" });
    const layer = (name: string) => {
      const image = el("image", { ...BASE_VIEW, class: name, "aria-hidden": "true", "pointer-events": "none" });
      image.addEventListener("error", () => {
        // 어느 한 층이라도 실패하면 가구와 자리를 함께 되돌린다. 카메라와 포커스는 유지한다.
        if (!svg.contains(image)) return;
        const focus = svg.contains(document.activeElement) ? document.activeElement?.getAttribute("data-select") : null;
        draw(false);
        if (focus) svg.querySelector<SVGElement>(`[data-select="${CSS.escape(focus)}"]`)?.focus();
      }, { once: true });
      return image;
    };
    svg.dataset.render = rendered ? "3d" : "svg";
    if (!rendered) delete svg.dataset.density;
    svg.replaceChildren();
    if (rendered) svg.append(sky(phase), layer("office-bg"), steam(), indicators(state));
    else svg.append(room(phase), furniture(state, phase));

    const pile = openkikiPile(state, selectedKey === "project:openkiki", seats.pile, captions);
    if (pile) svg.append(pile);
    for (const actor of actorsFor(state, seats)) {
      svg.append(actorNode(state, actor, selectionKey(actor.selection) === selectedKey, now, phase, captions, rendered));
    }
    // #DONE 게시판 위의 오늘 병합 수(설계 문서 10장 단계 8). 0이면 붙이지 않는다.
    const merged = dayTotals(todayOf(state)).merged;
    if (merged) {
      const [bx, by] = rendered ? onFace(ANCHORS.board, 0.5, 0) : iso(0, 150, 175);
      captions.append(el("g", { "data-caption": "done" }, [bubble(bx, by - 34, `오늘 완료 ${merged}`, "#DDF3E4")]));
    }
    if (rendered) {
      const front = layer("office-fg");
      if (staleCount(state)) {
        // 탁자 전체가 앞가림이므로, 위에 붙인 SVG 쪽지 영역만 뚫는다.
        const { x, y } = ANCHORS.sticky;
        const { x: left, y: top, width, height } = BASE_VIEW;
        const d = `M${left} ${top}h${width}v${height}h-${width}Z M${x - 45} ${y - 14}h90v28h-90Z`;
        svg.append(el("clipPath", { id: "office-fg-clip" }, [el("path", { d, "clip-rule": "evenodd" })]));
        front.setAttribute("clip-path", "url(#office-fg-clip)");
      }
      svg.append(front);
    }
    const look = SKY[phase];
    if (phase === "night" || (!rendered && look.shadeOpacity)) {
      const outline: Point[] = rendered
        ? ANCHORS.outline.map(({ x, y }) => [x, y])
        : [iso(0, 500), iso(0, 500, 230), iso(0, 0, 230), iso(620, 0, 230), iso(620, 0), iso(620, 500)];
      svg.append(poly(outline, look.shade, { class: "office-shade", opacity: look.shadeOpacity, "pointer-events": "none", "aria-hidden": "true" }));
    }
    svg.append(captions);
  }

  draw(true);
  return svg;
}
