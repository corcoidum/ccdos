import { breaks as sheet } from "../../../art/office/sprites.json";
import { ANCHORS } from "./anchors";
import { BASE_VIEW } from "./camera";
import { coffeeTrip } from "./coffee-motion";
import { coffeeArt, lightFor } from "./office-art";
import { el } from "./scene";

type Trip = ReturnType<typeof coffeeTrip>;
type Art = ReturnType<typeof coffeeArt>;

// 여러 번 그려도 같은 동작 파일은 방문당 한 번만 가져온다.
async function loadArt(art: Art, signal: AbortSignal) {
  const blobs = await Promise.all([art.sheet, art.saucer, art.row].map(async (url) => {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("커피 동작을 불러오지 못했습니다.");
    return response.blob();
  }));
  const [sheet, saucer, row] = blobs.map((blob) => URL.createObjectURL(blob));
  const urls = { sheet, saucer, row };
  try {
    await Promise.all(Object.values(urls).map((url) => {
      const image = new Image();
      image.src = url;
      return image.decode();
    }));
    return urls;
  } catch (error) {
    release(urls);
    throw error;
  }
}

function release(art: Art) {
  for (const url of Object.values(art)) URL.revokeObjectURL(url);
}

function mount(actor: SVGGElement, art: Art) {
  const scene = actor.ownerSVGElement!;
  const x = Number(actor.dataset.x), y = Number(actor.dataset.y);
  const { width, height, footX, footY, columns, rows } = sheet;
  const viewport = el("svg", {
    x: x - footX / 2, y: y - footY / 2, width: width / 2, height: height / 2,
    overflow: "hidden", "pointer-events": "none", "aria-hidden": "true", class: "office-break",
  }, [el("image", { href: art.sheet, width: width * columns, height: height * rows })]);
  const steam = scene.querySelector<SVGElement>(".office-steam")!;
  const saucer = el("image", {
    href: art.saucer, width: 44, height: 40, "pointer-events": "none", "aria-hidden": "true",
    x: Math.round(ANCHORS.coffee.x) - 22, y: Math.round(ANCHORS.coffee.y + 6) - 20,
  });
  const indicators = scene.querySelector(".office-indicators")!;
  const next = actor.nextSibling;
  const row = el("image", { href: art.row, ...BASE_VIEW, "pointer-events": "none", "aria-hidden": "true" });
  const boss = scene.querySelector('[data-select="boss"]')!;
  indicators.before(row);
  let behind: boolean | undefined;
  function moveBefore(target: Node) {
    const focused = document.activeElement === actor;
    scene.insertBefore(actor, target);
    if (focused) actor.focus({ preventScroll: true });
  }
  // 통로에서 인형과 겹치는 말풍선과 이름표만 잠시 감춘다.
  const labels = [...scene.querySelectorAll<SVGGraphicsElement>("[data-caption] > :not(.office-exclaim)")]
    .map((node) => ({ node, box: node.getBBox() }));
  steam.before(saucer);
  actor.append(viewport);
  const caption = scene.querySelector(`[data-caption="${CSS.escape(actor.dataset.select!)}"]`)!;
  caption.setAttribute("visibility", "hidden");
  let last = -1;
  return {
    actor,
    paint(pose: ReturnType<Trip["at"]>) {
      if (behind !== pose.behind) {
        behind = pose.behind;
        moveBefore(behind ? row : boss);
      }
      actor.setAttribute("transform", `translate(${pose.x - x} ${pose.y - y})`);
      for (const { node, box } of labels) {
        const overlap = pose.x > box.x - 26 && pose.x < box.x + box.width + 26 && pose.y > box.y - 8 && pose.y < box.y + box.height + 76;
        node.classList.toggle("is-obscuring", overlap);
      }
      if (last === pose.frame && actor.dataset.break === pose.stage) return;
      last = pose.frame;
      actor.dataset.break = pose.stage;
      viewport.setAttribute("viewBox", `${last % columns * width} ${Math.floor(last / columns) * height} ${width} ${height}`);
      // 47번부터 인형의 손에 잔이 있다. 원래 잔과 김을 동시에 가린다.
      const held = last >= 47;
      saucer.style.display = held ? "" : "none";
      steam.style.display = held ? "none" : "";
    },
    clear() {
      viewport.remove();
      saucer.remove();
      row.remove();
      for (const { node } of labels) node.classList.remove("is-obscuring");
      steam.style.display = "";
      caption.removeAttribute("visibility");
      actor.removeAttribute("transform");
      delete actor.dataset.break;
      if (actor.isConnected && next?.isConnected) moveBefore(next);
    },
  };
}

type Visit = {
  key: string;
  role: string;
  light: string;
  art: Art;
  trip: Trip;
  start: number;
  view: ReturnType<typeof mount>;
};

// 대기 중에는 타이머 하나만 둔다. 재렌더 시에는 새 SVG에 같은 직원과 경과 시간을 연결한다.
export function coffeeBreaks(root: HTMLElement) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let visit: Visit | undefined;
  let timer: number | undefined;
  let raf = 0;
  let turn = 0;
  let pending: AbortController | undefined;

  function room() {
    return !document.hidden && !reduced.matches && root.querySelector<SVGSVGElement>('.office-scene[data-render="3d"]');
  }

  function schedule(ms: number) {
    if (room() && !visit && !pending && timer === undefined) timer = window.setTimeout(begin, ms);
  }

  function reset() {
    window.clearTimeout(timer);
    timer = undefined;
    pending?.abort();
    pending = undefined;
    cancelAnimationFrame(raf);
    if (visit) {
      visit.view.clear();
      release(visit.art);
    }
    visit = undefined;
  }

  function tick() {
    if (!visit) return;
    const elapsed = performance.now() - visit.start;
    if (!visit.view.actor.isConnected || elapsed >= visit.trip.duration) {
      reset();
      schedule(90_000 + Math.random() * 60_000);
      return;
    }
    visit.view.paint(visit.trip.at(elapsed));
    raf = requestAnimationFrame(tick);
  }

  async function begin() {
    timer = undefined;
    const scene = room();
    if (!scene) return;
    if (root.classList.contains("is-playing")) return schedule(4000);
    const people = [...scene.querySelectorAll<SVGGElement>('.office-actor[data-select^="staff:"], [data-select="lead"]')]
      .filter((actor) => actor.querySelector(".office-sprite")).reverse();
    if (!people.length) return schedule(30_000);
    const candidate = people[turn++ % people.length];
    const role = candidate.querySelector<SVGImageElement>(".office-sprite")!.dataset.role!;
    const key = candidate.dataset.select!;
    const token = new AbortController();
    pending = token;
    let art: Art;
    try {
      art = await loadArt(coffeeArt(role, scene.dataset.phase), token.signal);
    } catch {
      if (pending === token) {
        pending = undefined;
        schedule(30_000);
      }
      return;
    }

    // 디코딩 도중 폴링이나 직원 선택으로 SVG가 바뀌어도 같은 직원을 다시 찾는다.
    if (pending !== token) return release(art);
    pending = undefined;
    const actor = root.querySelector<SVGGElement>(`[data-select="${CSS.escape(key)}"]`);
    const light = lightFor(scene.dataset.phase);
    if (!room() || lightFor(actor?.ownerSVGElement?.dataset.phase) !== light || actor?.querySelector<SVGImageElement>(".office-sprite")?.dataset.role !== role) {
      release(art);
      return schedule(30_000);
    }
    const home = { x: Number(actor.dataset.x), y: Number(actor.dataset.y) };
    const trip = coffeeTrip(home, ANCHORS.coffeeStop, role === "lead");
    visit = { key, role, light, art, trip, start: performance.now(), view: mount(actor, art) };
    tick();
  }

  function sync() {
    const scene = room();
    if (!scene) return reset();
    if (visit) {
      const actor = scene.querySelector<SVGGElement>(`[data-select="${CSS.escape(visit.key)}"]`);
      if (actor === visit.view.actor) return;
      if (lightFor(scene.dataset.phase) === visit.light
          && actor?.querySelector<SVGImageElement>(".office-sprite")?.dataset.role === visit.role
          && actor.dataset.x === visit.view.actor.dataset.x && actor.dataset.y === visit.view.actor.dataset.y) {
        visit.view = mount(actor, visit.art);
        visit.view.paint(visit.trip.at(performance.now() - visit.start));
        return;
      }
      reset();
    }
    schedule(20_000);
  }
  reduced.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  return { sync };
}
