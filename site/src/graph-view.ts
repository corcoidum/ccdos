import { createElement } from "./dom";
import { publicRecordNumbers, type PublicNote } from "./search";

export type RelationType =
  | "related_to"
  | "builds_on"
  | "supports"
  | "demonstrates"
  | "implemented_by"
  | "uses";

export type RelationDirection = "incoming" | "outgoing" | "undirected";

export type PublicGraphNode = {
  id: string;
  type: "note" | "project";
  label: string;
  url: string;
  tags: string[];
  state: "approved" | "published";
  updated: string;
  published_at: string | null;
  backlinks: Array<{ source: string; type: RelationType }>;
  related_notes: string[];
};

export type PublicGraph = {
  version: number;
  nodes: PublicGraphNode[];
  edges: Array<{ source: string; target: string; type: RelationType }>;
};

type GraphConnection<T> = {
  node: T;
  type: RelationType;
  direction: RelationDirection;
};

type KnowledgeMapOptions = {
  graph: PublicGraph;
  notes: PublicNote[];
  restoreHistory: boolean;
  scope?: ReadonlySet<string>;
  focusId: string | null;
  onOpenNote: (note: PublicNote, trigger: HTMLElement) => void;
  createProjectLink: (node: PublicGraphNode, label: string, className: string) => HTMLAnchorElement;
};

type GraphPosition = {
  x: number;
  y: number;
};

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const VALUE_TAGS = ["hope", "trust", "mercy", "love"] as const;
const INDEX_PAGE_SIZE = 4;
type ValueTag = (typeof VALUE_TAGS)[number];
const RELATION_TYPES: readonly RelationType[] = [
  "related_to",
  "builds_on",
  "supports",
  "demonstrates",
  "implemented_by",
  "uses",
];

const relationLabels: Record<
  RelationType,
  Record<RelationDirection, string>
> = {
  related_to: {
    incoming: "관련 기록",
    outgoing: "관련 기록",
    undirected: "관련 기록",
  },
  builds_on: {
    incoming: "이 기록에서 이어짐",
    outgoing: "이 기록의 기반",
    undirected: "생각을 발전시킨 관계",
  },
  supports: {
    incoming: "이 기록을 뒷받침함",
    outgoing: "이 기록이 뒷받침하는 대상",
    undirected: "서로 뒷받침하는 관계",
  },
  demonstrates: {
    incoming: "이 기록을 보여 주는 사례",
    outgoing: "이 기록이 보여 주는 원칙",
    undirected: "사례와 원칙의 관계",
  },
  implemented_by: {
    incoming: "이 기록이 구현한 개념",
    outgoing: "이 기록을 구현함",
    undirected: "개념과 구현의 관계",
  },
  uses: {
    incoming: "이 기록을 사용함",
    outgoing: "이 기록이 사용함",
    undirected: "사용 관계",
  },
};

const projectIncomingRelationLabels: Partial<Record<RelationType, string>> = {
  demonstrates: "이 프로젝트를 보여 주는 사례",
  implemented_by: "이 프로젝트가 구현한 개념",
  supports: "이 프로젝트를 뒷받침함",
};

const relationFilterLabels: Record<RelationType, string> = {
  related_to: "관련",
  builds_on: "발전",
  supports: "뒷받침",
  demonstrates: "사례",
  implemented_by: "구현",
  uses: "사용",
};

function createSvgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NAMESPACE, tag);
}

export function relationLabel(
  type: RelationType,
  direction: RelationDirection,
  sourceKind: PublicGraphNode["type"] = "note",
  targetKind: PublicGraphNode["type"] = "note",
): string {
  if (targetKind === "project" && type === "related_to") {
    return "관련 프로젝트";
  }
  if (targetKind === "project" && type === "demonstrates") {
    return "이 기록이 보여 주는 프로젝트";
  }
  if (sourceKind === "project" && direction === "incoming") {
    return projectIncomingRelationLabels[type] ?? relationLabels[type][direction];
  }
  return relationLabels[type][direction];
}

export function connectionsForNode<T extends { id: string }>(
  graph: PublicGraph,
  nodesById: ReadonlyMap<string, T>,
  nodeId: string,
): GraphConnection<T>[] {
  const connections: GraphConnection<T>[] = [];
  for (const edge of graph.edges) {
    let targetId: string | null = null;
    let direction: RelationDirection | null = null;
    if (edge.type === "related_to" && (edge.source === nodeId || edge.target === nodeId)) {
      targetId = edge.source === nodeId ? edge.target : edge.source;
      direction = "undirected";
    } else if (edge.source === nodeId) {
      targetId = edge.target;
      direction = "outgoing";
    } else if (edge.target === nodeId) {
      targetId = edge.source;
      direction = "incoming";
    }
    if (!targetId || !direction || targetId === nodeId) {
      continue;
    }
    const node = nodesById.get(targetId);
    if (node) {
      connections.push({ node, type: edge.type, direction });
    }
  }
  return connections.sort(
    (left, right) =>
      left.node.id.localeCompare(right.node.id) ||
      left.type.localeCompare(right.type) ||
      left.direction.localeCompare(right.direction),
  );
}

type LayoutNode = GraphPosition & { id: string; vx: number; vy: number; radius: number; pinned: boolean };

type GraphLayout = {
  nodes: Map<string, LayoutNode>;
  tick: (alpha: number) => void;
};

type ViewSize = { width: number; height: number };

const WIDE_VIEW: ViewSize = { width: 1000, height: 680 };
const NARROW_VIEW: ViewSize = { width: 680, height: 680 };
const TITLE_LIMIT = 18;

/** 연결이 많은 기록일수록 크게 그린다. */
function nodeRadius(degree: number): number {
  return Math.min(13 + Math.sqrt(degree) * 4.5, 30);
}

/**
 * 연결된 기록은 서로 당기고 모든 기록은 서로 밀어내는 force layout.
 * 시작 위치와 계산이 모두 결정론적이라, 같은 graph.json은 언제나 같은 모양으로 놓인다.
 */
function createLayout(
  nodes: PublicGraphNode[],
  edges: ReadonlyArray<{ source: string; target: string }>,
  view: ViewSize,
): GraphLayout {
  const centerX = view.width / 2;
  const centerY = view.height / 2;
  const degrees = new Map<string, number>();
  for (const edge of edges) {
    degrees.set(edge.source, (degrees.get(edge.source) ?? 0) + 1);
    degrees.set(edge.target, (degrees.get(edge.target) ?? 0) + 1);
  }
  const layoutNodes = new Map<string, LayoutNode>();
  nodes.forEach((node, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / Math.max(nodes.length, 1);
    layoutNodes.set(node.id, {
      id: node.id,
      x: centerX + view.width * 0.3 * Math.cos(angle),
      y: centerY + view.height * 0.3 * Math.sin(angle),
      vx: 0,
      vy: 0,
      radius: nodeRadius(degrees.get(node.id) ?? 0),
      pinned: false,
    });
  });
  const list = [...layoutNodes.values()];
  const links = edges
    .map((edge) => ({ source: layoutNodes.get(edge.source), target: layoutNodes.get(edge.target) }))
    .filter((link): link is { source: LayoutNode; target: LayoutNode } => Boolean(link.source && link.target));
  // 가로로 넓은 화면에서는 세로로 더 강하게 모아, 지도가 화면 비율을 따라 퍼지게 한다.
  const gravityY = view.width / view.height;

  const tick = (alpha: number): void => {
    for (let i = 0; i < list.length; i += 1) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        if (distance < 0.01) {
          // 겹친 두 점은 index로 정한 방향으로 떼어, 난수 없이도 풀리게 한다.
          dx = (i % 2 === 0 ? 1 : -1) * 0.5;
          dy = 0.5;
          distance = Math.hypot(dx, dy);
        }
        const repel = (alpha * 5200) / (distance * distance);
        const gap = a.radius + b.radius + 22;
        const overlap = distance < gap ? (gap - distance) * 0.5 : 0;
        const push = repel + overlap;
        const ux = dx / distance;
        const uy = dy / distance;
        a.vx -= ux * push;
        a.vy -= uy * push;
        b.vx += ux * push;
        b.vy += uy * push;
      }
    }
    for (const { source, target } of links) {
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const distance = Math.hypot(dx, dy) || 1;
      const rest = 96 + source.radius + target.radius;
      const pull = alpha * 0.07 * (distance - rest);
      source.vx += (dx / distance) * pull;
      source.vy += (dy / distance) * pull;
      target.vx -= (dx / distance) * pull;
      target.vy -= (dy / distance) * pull;
    }
    for (const node of list) {
      node.vx += (centerX - node.x) * alpha * 0.014;
      node.vy += (centerY - node.y) * alpha * 0.014 * gravityY;
      node.vx *= 0.8;
      node.vy *= 0.8;
      if (!node.pinned) {
        node.x += node.vx;
        node.y += node.vy;
      }
    }
  };

  for (let step = 0; step < 420; step += 1) {
    tick(Math.max(0.02, 1 - step / 380));
  }

  // 계산된 모양을 화면 안에 맞춘다. 이름표가 붙을 아래쪽 여백을 조금 더 남긴다.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const node of list) {
    minX = Math.min(minX, node.x - node.radius);
    maxX = Math.max(maxX, node.x + node.radius);
    minY = Math.min(minY, node.y - node.radius);
    maxY = Math.max(maxY, node.y + node.radius + 20);
  }
  // 좁은 화면에서는 오른쪽 아래의 확대 버튼이 기록을 가리지 않도록 아래를 더 비운다.
  const bottomReserve = view.width === view.height ? 64 : 0;
  if (list.length > 0) {
    const margin = 44;
    const scale = Math.min(
      (view.width - margin * 2) / Math.max(maxX - minX, 1),
      (view.height - margin * 2 - bottomReserve) / Math.max(maxY - minY, 1),
      1.3,
    );
    for (const node of list) {
      node.x = centerX + (node.x - (minX + maxX) / 2) * scale;
      node.y = centerY - bottomReserve / 2 + (node.y - (minY + maxY) / 2) * scale;
      node.vx = 0;
      node.vy = 0;
    }
  }
  return { nodes: layoutNodes, tick };
}

function edgeLine(
  source: LayoutNode,
  target: LayoutNode,
): { x1: number; y1: number; x2: number; y2: number } {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const length = Math.hypot(dx, dy) || 1;
  const startPadding = source.radius + 5;
  const endPadding = target.radius + 10;
  return {
    x1: source.x + (dx / length) * startPadding,
    y1: source.y + (dy / length) * startPadding,
    x2: target.x - (dx / length) * endPadding,
    y2: target.y - (dy / length) * endPadding,
  };
}

function shortTitle(title: string): string {
  return title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT - 1)}…` : title;
}

function overlaps(first: DOMRectReadOnly, second: DOMRectReadOnly): boolean {
  return first.left < second.right && second.left < first.right &&
    first.top < second.bottom && second.top < first.bottom;
}

// 아래와 위를 먼저 살피고, 선택한 제목은 좌우의 빈자리까지 찾는다.
function titleSlot(node: DOMRect, { width, height }: DOMRect, obstacles: DOMRect[], direct: boolean): DOMRect | undefined {
  const x = node.x + node.width / 2 - width / 2;
  const y = node.y + node.height / 2 - height / 2;
  const free = (box: DOMRect) => !obstacles.some((other) => overlaps(other, box));
  for (const shift of direct ? [0, -0.2, 0.2, -0.4, 0.4, -0.5, 0.5] : [0]) {
    for (const top of [node.bottom + 3, node.top - height - 3]) {
      const box = new DOMRect(x + width * shift, top, width, height);
      if (free(box)) return box;
    }
  }
  if (direct) {
    for (const shift of [0, -0.5, 0.5, -1, 1]) {
      for (const left of [node.right + 3, node.left - width - 3]) {
        const box = new DOMRect(left, y + height * shift, width, height);
        if (free(box)) return box;
      }
    }
  }
}

// 기본 위치가 모두 막힌 선택 제목만, 보이는 영역 안에서 가장 가까운 빈자리를 찾는다.
function nearestTitleSlot(node: DOMRect, { width, height }: DOMRect, obstacles: DOMRect[], area: DOMRect) {
  const gap = 3;
  const x = node.x + (node.width - width) / 2;
  const y = node.y + (node.height - height) / 2;
  const left = Math.max(area.left + gap, Math.min(x, area.right - width - gap));
  const top = Math.max(area.top + gap, Math.min(y, area.bottom - height - gap));
  let best: DOMRect | undefined;
  let distance = Infinity;
  // 빈칸의 경계는 번호·프로젝트·먼저 배치된 제목의 가장자리에서 생긴다.
  for (const row of [top, ...obstacles.flatMap((box) => [box.bottom + gap, box.top - height - gap])]) {
    if (row < area.top + gap || row + height > area.bottom - gap) continue;
    const blocked = obstacles.filter((box) => row < box.bottom && row + height > box.top);
    for (const column of [left, ...blocked.flatMap((box) => [box.right + gap, box.left - width - gap])]) {
      if (column < area.left + gap || column + width > area.right - gap) continue;
      const d = (column - x) ** 2 + (row - y) ** 2;
      if (d >= distance || blocked.some((box) => column < box.right && column + width > box.left)) continue;
      best = new DOMRect(column, row, width, height);
      distance = d;
    }
  }
  return best;
}

function directionSymbol(direction: RelationDirection): string {
  return direction === "incoming" ? "←" : direction === "outgoing" ? "→" : "↔";
}

function valueTagFor(tags: readonly string[]): ValueTag | null {
  return VALUE_TAGS.find((value) => tags.includes(value)) ?? null;
}

export function createKnowledgeMap({
  graph,
  notes,
  restoreHistory,
  scope,
  focusId,
  onOpenNote,
  createProjectLink,
}: KnowledgeMapOptions): HTMLElement {
  const notesById = new Map(notes.map((note) => [note.id, note]));
  const recordNumbers = publicRecordNumbers(notes);
  const graphNodes = [...graph.nodes]
    .filter((node) => node.type === "project"
      ? !scope || node.related_notes.some((id) => scope.has(id))
      : notesById.has(node.id) && (!scope || scope.has(node.id)))
    .sort(
      (left, right) =>
        (recordNumbers.get(right.id) ?? 0) - (recordNumbers.get(left.id) ?? 0) ||
        left.id.localeCompare(right.id),
    );
  const graphNodeIds = new Set(graphNodes.map((node) => node.id));
  const graphNodesById = new Map(graphNodes.map((node) => [node.id, node]));
  // 좁은 화면에서는 정사각형 무대에 맞춰 배치해 점이 지나치게 작아지지 않게 한다.
  const view = window.matchMedia("(max-width: 760px)").matches ? NARROW_VIEW : WIDE_VIEW;
  const graphEdges = graph.edges.filter(
    (edge) => graphNodeIds.has(edge.source) && graphNodeIds.has(edge.target),
  );
  const recordNodes = graphNodes.filter((node) => node.type === "note");
  const recordIds = new Set(recordNodes.map((node) => node.id));
  const recordEdges = graphEdges.filter(({ source, target }) => recordIds.has(source) && recordIds.has(target));
  // 종류별로 배치를 보관해 숨겨진 프로젝트가 기록의 위치나 크기에 영향을 주지 않게 한다.
  const recordLayout = createLayout(recordNodes, recordEdges, view);
  let allLayout: GraphLayout | undefined;
  let layout = recordLayout;
  const root = createElement("div", "knowledge-map-interface");
  root.dataset.swipeIgnore = "";

  const controls = createElement("div", "knowledge-map-controls");
  const kindField = createElement("label", "knowledge-map-field");
  const kindSelect = createElement("select", "knowledge-map-select");
  kindSelect.setAttribute("aria-label", "노드 종류");
  kindSelect.append(new Option("기록만", "note"), new Option("기록+프로젝트", "all"));
  kindField.append(kindSelect);

  const valueField = createElement("label", "knowledge-map-field");
  const valueSelect = createElement("select", "knowledge-map-select");
  valueSelect.setAttribute("aria-label", "Living Value 필터");
  valueSelect.append(new Option("모든 가치", "all"));
  for (const value of VALUE_TAGS) {
    valueSelect.append(new Option(value.toUpperCase(), value));
  }
  valueField.append(valueSelect);

  const relationField = createElement("label", "knowledge-map-field");
  const relationSelect = createElement("select", "knowledge-map-select");
  relationSelect.setAttribute("aria-label", "Relation type 필터");
  relationSelect.append(new Option("모든 관계", "all"));
  for (const type of RELATION_TYPES) {
    relationSelect.append(new Option(relationFilterLabels[type], type));
  }
  relationField.append(relationSelect);

  const status = createElement("p", "knowledge-map-status");
  status.setAttribute("aria-live", "polite");
  const reset = createElement("button", "map-filter-reset", "초기화");
  reset.type = "button";
  reset.setAttribute("aria-label", "지도 필터 초기화");
  const fields = createElement("div", "map-filters");
  fields.append(kindField, valueField, relationField);
  controls.append(status, fields, reset);

  const mapLayout = createElement("div", "knowledge-map-layout");
  const visualColumn = createElement("div", "knowledge-map-visual-column");
  const canvas = createElement("div", "knowledge-map-canvas");
  const svg = createSvgElement("svg");
  svg.classList.add("knowledge-map-svg");
  svg.setAttribute("viewBox", `0 0 ${view.width} ${view.height}`);
  svg.style.aspectRatio = `${view.width} / ${view.height}`;
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label", "공개 지식 지도");

  const definitions = createSvgElement("defs");
  const marker = createSvgElement("marker");
  marker.id = "knowledge-map-arrow";
  marker.setAttribute("viewBox", "0 0 10 10");
  marker.setAttribute("refX", "8");
  marker.setAttribute("refY", "5");
  // 선 굵기와 무관하게 화살촉 크기를 고정한다.
  marker.setAttribute("markerUnits", "userSpaceOnUse");
  marker.setAttribute("markerWidth", "11");
  marker.setAttribute("markerHeight", "11");
  marker.setAttribute("orient", "auto-start-reverse");
  const arrow = createSvgElement("path");
  arrow.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
  marker.append(arrow);
  definitions.append(marker);
  // 확대·이동은 이 묶음 하나의 transform으로 처리한다.
  const viewport = createSvgElement("g");
  viewport.classList.add("knowledge-map-viewport");
  svg.append(definitions, viewport);

  const edgeElements = new Map<string, SVGLineElement>();
  graphEdges.forEach((edge, index) => {
    const line = createSvgElement("line");
    const key = `${edge.source}:${edge.target}:${edge.type}:${index}`;
    line.classList.add("knowledge-map-edge");
    line.dataset.source = edge.source;
    line.dataset.target = edge.target;
    line.dataset.type = edge.type;
    if (edge.type !== "related_to") {
      line.setAttribute("marker-end", "url(#knowledge-map-arrow)");
    } else {
      line.classList.add("is-undirected");
    }
    line.setAttribute("aria-hidden", "true");
    edgeElements.set(key, line);
    viewport.append(line);
  });

  const nodeElements = new Map<string, {
    group: SVGGElement;
    core: SVGGeometryElement;
    label: SVGTextElement | null;
    title: SVGTextElement;
    updateRadius: (radius: number) => void;
  }>();
  graphNodes.forEach((node) => {
    const recordNumber = node.type === "note" ? recordNumbers.get(node.id) : undefined;
    const group = createSvgElement("g");
    group.classList.add("knowledge-map-node");
    group.dataset.nodeId = node.id;
    const valueTag = valueTagFor(node.tags);
    if (valueTag) {
      group.dataset.value = valueTag;
    }
    group.setAttribute("role", "button");
    group.setAttribute("tabindex", "0");
    group.setAttribute("aria-label", node.type === "project" ? `프로젝트: ${node.label}` : `${recordNumber}. ${node.label}`);
    const halo = createSvgElement("circle");
    halo.classList.add("knowledge-map-node-halo");
    const core = createSvgElement(node.type === "project" ? "polygon" : "circle");
    core.classList.add("knowledge-map-node-core");
    group.append(halo, core);
    const label = recordNumber === undefined ? null : createSvgElement("text");
    if (label) {
      label.classList.add("knowledge-map-node-number");
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("dominant-baseline", "central");
      label.textContent = String(recordNumber).padStart(2, "0");
      group.append(label);
    }
    const title = createSvgElement("text");
    title.classList.add("knowledge-map-node-title");
    title.setAttribute("text-anchor", "middle");
    title.setAttribute("aria-hidden", "true");
    title.textContent = shortTitle(node.label);
    group.append(title);
    nodeElements.set(node.id, {
      group,
      core,
      label,
      title,
      updateRadius(radius) {
        halo.setAttribute("r", String(radius + 9));
        if (node.type === "project") {
          core.setAttribute("points", `0,${-radius} ${radius},0 0,${radius} ${-radius},0`);
        } else {
          core.setAttribute("r", String(radius));
        }
        if (label) {
          const size = view === NARROW_VIEW ? Math.max(14, radius * 0.8) : Math.max(10, radius * 0.6);
          label.style.fontSize = `${size.toFixed(1)}px`;
        }
      },
    });
    viewport.append(group);
  });

  const placeElements = (): void => {
    for (const [nodeId, { group }] of nodeElements) {
      const position = layout.nodes.get(nodeId);
      if (position) {
        group.setAttribute("transform", `translate(${position.x.toFixed(1)} ${position.y.toFixed(1)})`);
      }
    }
    for (const line of edgeElements.values()) {
      const source = layout.nodes.get(line.dataset.source ?? "");
      const target = layout.nodes.get(line.dataset.target ?? "");
      if (!source || !target) {
        continue;
      }
      const coordinates = edgeLine(source, target);
      line.setAttribute("x1", coordinates.x1.toFixed(1));
      line.setAttribute("y1", coordinates.y1.toFixed(1));
      line.setAttribute("x2", coordinates.x2.toFixed(1));
      line.setAttribute("y2", coordinates.y2.toFixed(1));
    }
  };
  const placeLayout = (): void => {
    for (const [nodeId, { radius }] of layout.nodes) {
      nodeElements.get(nodeId)?.updateRadius(radius);
    }
    placeElements();
  };
  placeLayout();

  const zoomControls = createElement("div", "knowledge-map-zoom");
  zoomControls.setAttribute("role", "group");
  zoomControls.setAttribute("aria-label", "지도 확대와 축소");
  const zoomInButton = createElement("button", "knowledge-map-zoom-button", "+");
  zoomInButton.type = "button";
  zoomInButton.setAttribute("aria-label", "지도 확대");
  const zoomOutButton = createElement("button", "knowledge-map-zoom-button", "−");
  zoomOutButton.type = "button";
  zoomOutButton.setAttribute("aria-label", "지도 축소");
  const zoomResetButton = createElement("button", "knowledge-map-zoom-button knowledge-map-zoom-reset", "맞춤");
  zoomResetButton.type = "button";
  zoomResetButton.setAttribute("aria-label", "지도를 처음 크기로 맞춤");
  zoomControls.append(zoomInButton, zoomOutButton, zoomResetButton);
  // 지도 뒤의 은하수. 장식이라 화면 낭독기에는 숨긴다.
  const galaxyHost = createElement("div", "knowledge-map-galaxy");
  galaxyHost.setAttribute("aria-hidden", "true");
  const touchHint = createElement("p", "knowledge-map-touch-hint", "두 손가락으로 확대·이동");
  touchHint.setAttribute("aria-hidden", "true");
  const wheelHint = createElement("p", "knowledge-map-wheel-hint", "휠로 확대하고 드래그로 이동하세요.");
  wheelHint.setAttribute("aria-hidden", "true");
  canvas.append(galaxyHost, svg, zoomControls, touchHint, wheelHint);

  const legend = createElement("ul", "knowledge-map-legend");
  for (const [className, label] of [
    ["is-directed", "연결 방향"],
    ["is-undirected", "양방향 연결"],
  ]) {
    const item = createElement("li");
    item.append(createElement("span", `knowledge-map-legend-line ${className}`), document.createTextNode(label));
    legend.append(item);
  }

  const guide = createElement("details", "map-guide");
  guide.append(
    createElement("summary", undefined, "지도 읽는 법"),
    createElement("p", undefined, "사람이 직접 연결한 공개 기록과 프로젝트만 표시하는 읽기 전용 지도입니다. 자동으로 관계를 추론하지 않습니다."),
    createElement("p", undefined, "원은 기록, 마름모는 프로젝트입니다. 숫자는 Garden의 기록 번호이며 화살표는 연결 방향, 점선은 양방향 관계를 뜻합니다."),
    createElement("p", undefined, "점이나 목록에서 항목을 고르면 원문과 직접 연결된 항목을 확인할 수 있습니다. 관계 필터는 연결선만 바꾸며 연결이 없는 기록도 남습니다."),
  );
  const indexHeading = createElement("h2", "knowledge-map-index-title", "공개 기록 목록");
  const indexList = createElement("ol", "knowledge-map-index");
  indexList.id = "knowledge-map-index-list";
  const projectIndex = createElement("section");
  const projectHeading = createElement("h2", "knowledge-map-index-title", "공개 프로젝트 목록");
  projectHeading.id = "knowledge-map-project-index-title";
  projectIndex.setAttribute("aria-labelledby", projectHeading.id);
  const projectList = createElement("ul", "knowledge-map-index knowledge-map-index--projects");
  projectIndex.append(projectHeading, projectList);
  const indexButtons = new Map<string, HTMLButtonElement>();
  graphNodes.forEach((node) => {
    const item = createElement("li");
    const button = createElement("button", "knowledge-map-index-button");
    button.type = "button";
    button.dataset.nodeId = node.id;
    const valueTag = valueTagFor(node.tags);
    if (valueTag) {
      button.dataset.value = valueTag;
    }
    if (node.type === "project") {
      button.setAttribute("aria-label", `프로젝트: ${node.label}`);
    } else {
      const recordNumber = recordNumbers.get(node.id);
      button.append(createElement("span", "knowledge-map-index-number", String(recordNumber).padStart(2, "0")));
    }
    button.append(createElement("span", "knowledge-map-index-label", node.label));
    item.append(button);
    (node.type === "project" ? projectList : indexList).append(item);
    indexButtons.set(node.id, button);
  });
  const indexFooter = createElement("div", "knowledge-map-index-footer");
  const indexProgress = createElement("p", "knowledge-map-index-progress");
  indexProgress.setAttribute("aria-live", "polite");
  const indexMoreButton = createElement("button", "knowledge-map-index-more");
  indexMoreButton.type = "button";
  indexMoreButton.setAttribute("aria-controls", indexList.id);
  indexFooter.append(indexProgress, indexMoreButton);
  const keys = createElement("div", "map-keys");
  keys.append(legend, guide);
  visualColumn.append(canvas, keys);
  const directory = createElement("div", "map-directory");
  directory.append(indexHeading, indexList, indexFooter, projectIndex);

  const details = createElement("aside", "knowledge-map-details");
  details.setAttribute("aria-live", "polite");
  details.setAttribute("aria-label", "선택한 항목");
  mapLayout.append(visualColumn, details, directory);
  root.append(controls, mapLayout);

  // 처음부터 이웃 기록을 따라갈 수 있도록 연결된 기록 중 가장 최근 글을 고른다.
  const connectedRecords = new Set(recordEdges.flatMap(({ source, target }) => [source, target]));
  let selectedId: string | null = focusId && recordIds.has(focusId) ? focusId : recordNodes.find(({ id }) => connectedRecords.has(id))?.id
    ?? recordNodes[0]?.id ?? null;
  // 가리키는 동안에는 그 기록의 이웃을 미리 보여 주고, 선택은 바꾸지 않는다.
  let hoveredId: string | null = null;
  let connectionAnchorId: string | null = selectedId;
  let visibleIndexCount = INDEX_PAGE_SIZE;

  const placeTitles = (): void => {
    const zoomed = svg.classList.contains("is-zoomed");
    const compact = svg.clientWidth < 480 && !zoomed;
    const anchor = nodeElements.get(connectionAnchorId ?? "")?.group.transform.baseVal.getItem(0).matrix;
    const obstacles: DOMRect[] = [];
    const candidates: Array<{
      id: string;
      title: SVGTextElement;
      box: DOMRect;
      node: DOMRect;
      priority: number;
      distance: number;
    }> = [];
    // 지도 좌표로 측정하면 확대 배율과 직전 제목 위치에 영향을 받지 않는다.
    for (const [id, { group, core, label, title }] of nodeElements) {
      if (group.classList.contains("is-hidden")) continue;
      const { e: x, f: y } = group.transform.baseVal.getItem(0).matrix;
      const marker = (label ?? core).getBBox();
      obstacles.push(new DOMRect(x + marker.x - 2, y + marker.y - 2, marker.width + 4, marker.height + 4));
      const isDirect = id === selectedId || id === hoveredId || group === document.activeElement;
      // 작은 지도에서는 번호를 가리지 않도록 선택한 제목은 아래 상세에 두고 확대하면 지도에도 표시한다.
      if (compact && id !== hoveredId) continue;
      const isNeighbor = group.classList.contains("is-connected");
      if (!isDirect && !isNeighbor && (!zoomed || group.classList.contains("is-muted"))) continue;
      const priority = isDirect ? 0 : isNeighbor ? 1 : 2;
      const distance = priority === 1 && anchor ? Math.hypot(x - anchor.e, y - anchor.f) : 0;
      const bounds = core.getBBox();
      const node = new DOMRect(x + bounds.x, y + bounds.y, bounds.width, bounds.height);
      const text = title.getBBox();
      const box = new DOMRect(x + text.x, y + text.y, text.width, text.height);
      candidates.push({ id, title, box, node, priority, distance });
    }
    candidates.sort((a, b) => a.priority - b.priority || a.distance - b.distance || (a.id < b.id ? -1 : 1));

    const occupied: DOMRect[] = [];
    const shown = new Set<SVGTextElement>();
    for (const { id, title, box, node, priority } of candidates) {
      const blockers = id === selectedId ? [...obstacles, ...occupied] : obstacles;
      let slot = titleSlot(node, box, blockers, priority === 0);
      if (!slot && id === selectedId) {
        const { x, y, scale } = camera;
        const area = new DOMRect(-x / scale, -y / scale, view.width / scale, view.height / scale);
        slot = nearestTitleSlot(node, box, [...blockers, node], area);
      }
      if (!slot || occupied.some((placed) => overlaps(placed, slot))) continue;
      occupied.push(slot);
      title.setAttribute("transform", `translate(${slot.x - box.x} ${slot.y - box.y})`);
      shown.add(title);
    }
    for (const { title } of nodeElements.values()) {
      title.classList.toggle("is-title-visible", shown.has(title));
    }
  };

  let titleFrame: number | null = null;
  const scheduleTitleLayout = (): void => {
    if (titleFrame !== null) return;
    titleFrame = requestAnimationFrame(() => {
      titleFrame = null;
      if (svg.isConnected) placeTitles();
    });
  };

  const visibleNodes = (): PublicGraphNode[] =>
    graphNodes.filter(
      (node) => (kindSelect.value === "all" || node.type === "note") &&
        (valueSelect.value === "all" || node.tags.includes(valueSelect.value)),
    );

  const visibleRecords = (): PublicGraphNode[] => visibleNodes().filter((node) => node.type === "note");

  const visibleNodeIds = (): Set<string> => new Set(visibleNodes().map((node) => node.id));

  const renderDetails = (visibleIds: Set<string>): void => {
    const node = selectedId ? graphNodesById.get(selectedId) : undefined;
    if (!node) {
      details.replaceChildren(
        createElement("p", "knowledge-map-empty", "현재 필터에 표시할 항목이 없습니다."),
      );
      return;
    }
    const meta = createElement(
      "p",
      "knowledge-map-detail-meta",
      (node.published_at ?? node.updated).slice(0, 10).replaceAll("-", "."),
    );
    const title = createElement("h2", "knowledge-map-detail-title", node.label);
    const label = node.type === "project"
      ? "선택한 프로젝트"
      : `선택한 기록 ${String(recordNumbers.get(node.id)).padStart(2, "0")}`;
    meta.prepend(createElement("strong", undefined, label));
    const tags = createElement("div", "tag-list");
    for (const tag of node.tags) {
      tags.append(createElement("span", "tag", `#${tag}`));
    }
    const openClass = "action-link action-link--primary";
    const note = notesById.get(node.id);
    const openAction = node.type === "project"
      ? createProjectLink(node, "연결된 기록 보기", openClass)
      : createElement("button", openClass, "전문 읽기");
    if (openAction instanceof HTMLButtonElement && note) {
      openAction.type = "button";
      openAction.addEventListener("click", () => onOpenNote(note, openAction));
    }

    const connectionHeading = createElement("h3", "knowledge-map-connections-title", "직접 연결");
    const connectionList = createElement("ul", "knowledge-map-connections");
    const connections = connectionsForNode(graph, graphNodesById, node.id).filter(
      (connection) =>
        visibleIds.has(connection.node.id) &&
        (relationSelect.value === "all" || connection.type === relationSelect.value),
    );
    if (connections.length === 0) {
      connectionList.append(
        createElement("li", "knowledge-map-empty", node.type === "project"
          ? "현재 필터에서 직접 연결된 기록이 없습니다."
          : "현재 필터에서 직접 연결된 기록이나 프로젝트가 없습니다."),
      );
    } else {
      for (const connection of connections) {
        const item = createElement("li");
        const button = createElement("button", "knowledge-map-connection-button");
        button.type = "button";
        button.dataset.nodeId = connection.node.id;
        button.append(
          createElement("span", "knowledge-map-connection-direction", directionSymbol(connection.direction)),
          createElement("span", "knowledge-map-connection-note", connection.node.label),
          createElement(
            "span",
            "knowledge-map-connection-type",
            relationLabel(connection.type, connection.direction, node.type, connection.node.type),
          ),
        );
        button.addEventListener("click", () => selectNode(connection.node.id, true));
        item.append(button);
        connectionList.append(item);
      }
    }
    details.replaceChildren(
      meta,
      title,
      tags,
      openAction,
      connectionHeading,
      connectionList,
    );
  };

  const renderHighlight = (visibleIds: Set<string>): number => {
    // 가리키는 동안에만 나머지를 흐리게 한다. 선택만 한 상태에서는 지도 전체가 또렷하게 남는다.
    const hovering = hoveredId !== null && visibleIds.has(hoveredId);
    const focusId = hovering ? hoveredId : selectedId;
    // 관계선과 이웃 제목의 우선순위가 같은 노드를 기준으로 움직인다.
    connectionAnchorId = focusId;
    let visibleEdgeCount = 0;
    const connectedIds = new Set<string>();
    for (const line of edgeElements.values()) {
      const source = line.dataset.source ?? "";
      const target = line.dataset.target ?? "";
      const type = line.dataset.type as RelationType;
      const visible =
        visibleIds.has(source) &&
        visibleIds.has(target) &&
        (relationSelect.value === "all" || type === relationSelect.value);
      const active = visible && (source === focusId || target === focusId);
      line.classList.toggle("is-hidden", !visible);
      line.classList.toggle("is-active", active);
      line.classList.toggle("is-muted", hovering && visible && !active);
      if (visible) {
        visibleEdgeCount += 1;
        if (source === focusId) connectedIds.add(target);
        if (target === focusId) connectedIds.add(source);
      }
    }
    for (const [nodeId, { group }] of nodeElements) {
      const visible = visibleIds.has(nodeId);
      group.classList.toggle("is-hidden", !visible);
      group.classList.toggle("is-selected", nodeId === selectedId);
      group.classList.toggle("is-hovered", nodeId === hoveredId);
      group.classList.toggle("is-connected", connectedIds.has(nodeId));
      group.classList.toggle(
        "is-muted",
        hovering && visible && nodeId !== focusId && nodeId !== selectedId && !connectedIds.has(nodeId),
      );
      group.setAttribute("aria-pressed", String(nodeId === selectedId));
      group.setAttribute("aria-hidden", String(!visible));
      group.setAttribute("tabindex", visible ? "0" : "-1");
    }
    scheduleTitleLayout();
    return visibleEdgeCount;
  };

  const renderState = (): void => {
    const visibleIds = visibleNodeIds();
    if (!selectedId || !visibleIds.has(selectedId)) {
      selectedId = graphNodes.find((node) => visibleIds.has(node.id))?.id ?? null;
    }
    const visibleEdgeCount = renderHighlight(visibleIds);
    const filteredNodes = visibleRecords();
    const projectCount = visibleIds.size - filteredNodes.length;
    projectIndex.hidden = projectCount === 0;
    const revealedIds = new Set(
      filteredNodes.slice(0, visibleIndexCount).map((node) => node.id),
    );
    for (const [nodeId, button] of indexButtons) {
      const visible = visibleIds.has(nodeId);
      const isRecord = graphNodesById.get(nodeId)?.type === "note";
      button.closest("li")!.hidden = !visible || (isRecord && !revealedIds.has(nodeId));
      button.classList.toggle("is-selected", nodeId === selectedId);
      button.setAttribute("aria-pressed", String(nodeId === selectedId));
    }
    const shownCount = Math.min(visibleIndexCount, filteredNodes.length);
    const remainingCount = Math.max(filteredNodes.length - shownCount, 0);
    indexProgress.textContent =
      filteredNodes.length === 0
        ? "표시할 공개 기록이 없습니다."
        : remainingCount > 0
          ? `최신 기록 ${shownCount} / ${filteredNodes.length}개 표시`
          : `공개 기록 ${filteredNodes.length}개 모두 표시`;
    indexMoreButton.hidden = remainingCount === 0;
    if (remainingCount > 0) {
      const nextCount = Math.min(INDEX_PAGE_SIZE, remainingCount);
      indexMoreButton.textContent = `다음 ${nextCount}개 기록 보기`;
      indexMoreButton.setAttribute(
        "aria-label",
        `공개 기록 ${nextCount}개 더 보기, ${remainingCount}개 남음`,
      );
    }
    const projectStatus = kindSelect.value === "all" ? ` · 프로젝트 ${projectCount}개` : "";
    status.textContent = `기록 ${filteredNodes.length}편${projectStatus} · 연결 ${visibleEdgeCount}개`;
    reset.hidden = kindSelect.value === "note" && valueSelect.value === "all" && relationSelect.value === "all";
    renderDetails(visibleIds);
  };

  // 각 방문 항목에만 지도의 선택과 필터, 펼친 범위를 기억한다.
  const remember = (): void => {
    const map = {
      kind: kindSelect.value, value: valueSelect.value, relation: relationSelect.value,
      selectedId, visibleIndexCount,
    };
    history.replaceState({ ...history.state, map }, "");
  };

  function selectNode(nodeId: string, focusMapNode = false): void {
    if (!visibleNodeIds().has(nodeId)) {
      return;
    }
    if (selectedId !== nodeId) {
      selectedId = nodeId;
      renderState();
      remember();
    } else {
      scheduleTitleLayout();
    }
    if (focusMapNode) {
      nodeElements.get(nodeId)?.group.focus({ preventScroll: true });
      // 목록에서 선택하면 지도와 첫 상세 행을 함께 볼 수 있는 위치로 돌아간다.
      canvas.scrollIntoView({ block: "start" });
    }
  }

  for (const [nodeId, { group }] of nodeElements) {
    group.addEventListener("click", () => selectNode(nodeId));
    group.addEventListener("focus", () => selectNode(nodeId));
    group.addEventListener("blur", scheduleTitleLayout);
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectNode(nodeId);
      }
    });
  }
  for (const [nodeId, button] of indexButtons) {
    button.addEventListener("click", () => selectNode(nodeId, true));
  }
  indexMoreButton.addEventListener("click", (event) => {
    const firstNewNode = visibleRecords()[visibleIndexCount];
    const moveFocusToNewItem = event.detail === 0;
    visibleIndexCount += INDEX_PAGE_SIZE;
    renderState();
    remember();
    if (moveFocusToNewItem && firstNewNode) {
      indexButtons.get(firstNewNode.id)?.focus({ preventScroll: true });
    }
  });
  valueSelect.addEventListener("change", () => {
    visibleIndexCount = INDEX_PAGE_SIZE;
    renderState();
  });
  relationSelect.addEventListener("change", renderState);

  // ---- 확대·이동·끌기 ----
  const MIN_ZOOM = 0.6;
  const MAX_ZOOM = 3;
  const camera = { x: 0, y: 0, scale: 1 };
  let galaxy: { redraw: () => void } | null = null;
  const applyCamera = (): void => {
    galaxy?.redraw();
    viewport.setAttribute(
      "transform",
      `translate(${camera.x.toFixed(1)} ${camera.y.toFixed(1)}) scale(${camera.scale.toFixed(3)})`,
    );
    svg.classList.toggle("is-zoomed", camera.scale >= 1.45);
    // 제목 글씨는 확대해도 같은 크기로 읽히도록, 확대 배율만큼 거꾸로 줄인다.
    svg.style.setProperty("--map-zoom", camera.scale.toFixed(3));
    zoomResetButton.disabled = camera.scale === 1 && camera.x === 0 && camera.y === 0;
    scheduleTitleLayout();
  };
  const viewPoint = (event: { clientX: number; clientY: number }): GraphPosition => {
    const bounds = svg.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * view.width,
      y: ((event.clientY - bounds.top) / Math.max(bounds.height, 1)) * view.height,
    };
  };
  const zoomAt = (point: GraphPosition, factor: number): void => {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.scale * factor));
    const ratio = next / camera.scale;
    camera.x = point.x - (point.x - camera.x) * ratio;
    camera.y = point.y - (point.y - camera.y) * ratio;
    camera.scale = next;
    applyCamera();
  };
  const viewCenter = { x: view.width / 2, y: view.height / 2 };
  zoomInButton.addEventListener("click", () => zoomAt(viewCenter, 1.3));
  zoomOutButton.addEventListener("click", () => zoomAt(viewCenter, 1 / 1.3));
  zoomResetButton.addEventListener("click", () => {
    camera.x = 0;
    camera.y = 0;
    camera.scale = 1;
    applyCamera();
  });
  // PC에서는 지도 위 마우스 휠로 확대·축소한다. 커서가 가리킨 곳을 중심으로 커진다.
  // 더 커지거나 작아질 수 없는 끝에 닿으면 휠을 가로채지 않아, 페이지 스크롤로 자연스럽게 빠져나간다.
  // Ctrl/⌘와 함께 오는 휠(트랙패드 pinch)은 값이 작아 더 민감하게 받는다.
  svg.addEventListener(
    "wheel",
    (event) => {
      let delta = event.deltaY;
      if (event.deltaMode === 1) delta *= 16;
      else if (event.deltaMode === 2) delta *= view.height;
      if (delta === 0) return;
      const factor = Math.exp(-delta * (event.ctrlKey || event.metaKey ? 0.01 : 0.0015));
      const atLimit = (factor > 1 && camera.scale >= MAX_ZOOM) || (factor < 1 && camera.scale <= MIN_ZOOM);
      if (atLimit) return;
      event.preventDefault();
      canvas.classList.add("has-wheeled");
      zoomAt(viewPoint(event), factor);
    },
    { passive: false },
  );

  type Gesture =
    | { kind: "pan"; pointerId: number; start: GraphPosition; origin: GraphPosition }
    | { kind: "node"; pointerId: number; node: LayoutNode; moved: boolean; start: GraphPosition };
  let gesture: Gesture | null = null;
  svg.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || gesture) {
      return;
    }
    const point = viewPoint(event);
    const group = (event.target as Element).closest<SVGGElement>(".knowledge-map-node");
    const node = group ? layout.nodes.get(group.dataset.nodeId ?? "") : undefined;
    gesture = node
      ? { kind: "node", pointerId: event.pointerId, node, moved: false, start: point }
      : { kind: "pan", pointerId: event.pointerId, start: point, origin: { x: camera.x, y: camera.y } };
  });
  svg.addEventListener("pointermove", (event) => {
    if (!gesture || gesture.pointerId !== event.pointerId) {
      return;
    }
    const point = viewPoint(event);
    if (gesture.kind === "pan") {
      camera.x = gesture.origin.x + point.x - gesture.start.x;
      camera.y = gesture.origin.y + point.y - gesture.start.y;
      svg.classList.add("is-panning");
      applyCamera();
      return;
    }
    if (!gesture.moved && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < 5) {
      return;
    }
    if (!gesture.moved) {
      gesture.moved = true;
      svg.setPointerCapture(event.pointerId);
      svg.classList.add("is-dragging");
    }
    // 끄는 기록은 손끝에 고정하고, 이어진 기록들이 따라오도록 몇 걸음만 다시 푼다.
    gesture.node.pinned = true;
    gesture.node.x = (point.x - camera.x) / camera.scale;
    gesture.node.y = (point.y - camera.y) / camera.scale;
    layout.tick(0.12);
    layout.tick(0.12);
    placeElements();
    scheduleTitleLayout();
  });
  const clearGesture = (): void => {
    if (gesture?.kind === "node") {
      gesture.node.pinned = false;
      gesture.node.vx = 0;
      gesture.node.vy = 0;
    }
    gesture = null;
    svg.classList.remove("is-panning", "is-dragging");
  };
  const endGesture = (event: PointerEvent): void => {
    if (gesture?.pointerId === event.pointerId) clearGesture();
  };
  svg.addEventListener("pointerup", endGesture);
  svg.addEventListener("pointercancel", endGesture);

  // ---- 두 손가락: 벌리고 오므려 확대·축소, 함께 끌어 이동 ----
  // 한 손가락은 지금처럼 페이지 스크롤과 기록 선택에 두고, 두 손가락일 때만 지도가 받는다.
  type Pinch = { distance: number; center: GraphPosition; origin: GraphPosition; scale: number };
  let pinch: Pinch | null = null;
  let touching = false;
  const touchCenter = (touches: TouchList): { center: GraphPosition; distance: number } => {
    const first = viewPoint(touches[0]);
    const second = viewPoint(touches[1]);
    return {
      center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      distance: Math.max(Math.hypot(second.x - first.x, second.y - first.y), 1),
    };
  };
  const startPinch = (touches: TouchList): void => {
    const { center, distance } = touchCenter(touches);
    pinch = { distance, center, origin: { x: camera.x, y: camera.y }, scale: camera.scale };
    // 한 손가락으로 시작한 이동·끌기는 두 손가락이 되는 순간 접는다.
    clearGesture();
    svg.classList.add("is-pinching");
    // 한 번 해 보면 안내는 더 필요 없다.
    canvas.classList.add("has-pinched");
  };
  svg.addEventListener(
    "touchstart",
    (event) => {
      touching = true;
      if (event.touches.length >= 2) {
        event.preventDefault();
        startPinch(event.touches);
      }
    },
    { passive: false },
  );
  svg.addEventListener(
    "touchmove",
    (event) => {
      if (!pinch || event.touches.length < 2) {
        return;
      }
      event.preventDefault();
      const { center, distance } = touchCenter(event.touches);
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinch.scale * (distance / pinch.distance)));
      // 처음 두 손가락 사이에 있던 지도 지점이 지금 두 손가락 사이에 오도록 옮긴다.
      const anchorX = (pinch.center.x - pinch.origin.x) / pinch.scale;
      const anchorY = (pinch.center.y - pinch.origin.y) / pinch.scale;
      camera.scale = next;
      camera.x = center.x - anchorX * next;
      camera.y = center.y - anchorY * next;
      applyCamera();
    },
    { passive: false },
  );
  const endTouch = (event: TouchEvent): void => {
    if (event.touches.length >= 2) {
      startPinch(event.touches);
      return;
    }
    if (pinch) {
      pinch = null;
      svg.classList.remove("is-pinching");
    }
    touching = event.touches.length > 0;
  };
  svg.addEventListener("touchend", endTouch);
  svg.addEventListener("touchcancel", endTouch);

  const applyKind = (): void => {
    clearGesture();
    hoveredId = null;
    layout = kindSelect.value === "all"
      ? (allLayout ??= createLayout(graphNodes, graphEdges, view))
      : recordLayout;
    placeLayout();
    renderState();
  };
  kindSelect.addEventListener("change", applyKind);
  fields.addEventListener("change", remember);
  reset.addEventListener("click", () => {
    kindSelect.value = "note";
    valueSelect.value = "all";
    relationSelect.value = "all";
    visibleIndexCount = INDEX_PAGE_SIZE;
    applyKind();
    remember();
    kindSelect.focus({ preventScroll: true });
  });

  for (const [nodeId, { group }] of nodeElements) {
    group.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse" || gesture) {
        return;
      }
      hoveredId = nodeId;
      renderHighlight(visibleNodeIds());
    });
    group.addEventListener("pointerleave", () => {
      if (hoveredId !== nodeId) {
        return;
      }
      hoveredId = null;
      renderHighlight(visibleNodeIds());
    });
  }

  // ---- 은하수 배경: 화면이 그려진 뒤 따로 불러온다 ----
  let pointerInside = false;
  canvas.addEventListener("pointerenter", () => {
    pointerInside = true;
  });
  canvas.addEventListener("pointerleave", () => {
    pointerInside = false;
  });
  void import("./galaxy-backdrop")
    .then(({ mountGalaxy }) => {
      galaxy = mountGalaxy(galaxyHost, {
        view: () => ({ ...camera, width: view.width, height: view.height }),
        engaged: () => pointerInside || touching || gesture !== null || pinch !== null,
      });
      if (galaxy) {
        canvas.classList.add("has-galaxy");
      }
    })
    .catch(() => {
      // 불러오지 못하면 기존 배경 그대로 둔다.
    });

  applyCamera();
  // 새로고침과 직접 진입은 기본 지도를 보여 주고, 방문 기록 탐색과 목록에서 돌아온 경우 상태를 복원한다.
  const saved = restoreHistory ? history.state?.map : undefined;
  if (saved) {
    for (const [field, option] of [
      [kindSelect, saved.kind],
      [valueSelect, saved.value],
      [relationSelect, saved.relation],
    ] as const) {
      if (Array.from(field.options).some(({ value }) => value === option)) field.value = option;
    }
    if (Number.isInteger(saved.visibleIndexCount) && saved.visibleIndexCount >= INDEX_PAGE_SIZE) {
      visibleIndexCount = saved.visibleIndexCount;
    }
    if (graphNodesById.has(saved.selectedId)) selectedId = saved.selectedId;
    applyKind();
  } else {
    renderState();
    if (history.state?.map) remember();
  }
  const titleResizeObserver = new ResizeObserver(() => {
    if (!svg.isConnected) {
      titleResizeObserver.disconnect();
      return;
    }
    scheduleTitleLayout();
  });
  titleResizeObserver.observe(svg);
  titleResizeObserver.observe(document.documentElement);
  void document.fonts.ready.then(scheduleTitleLayout);
  return root;
}
