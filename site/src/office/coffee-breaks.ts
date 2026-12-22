import { breaks as sheet } from "../../../art/office/sprites.json";
import { ANCHORS } from "./anchors";
import { coffeeTrip } from "./coffee-motion";
import { coffeeArt, lightFor, tile } from "./office-art";
import { el, spriteTile } from "./scene";

type Trip = ReturnType<typeof coffeeTrip>;
type Art = ReturnType<typeof coffeeArt>;

// 여러 번 그려도 같은 동작 파일은 방문당 한 번만 가져온다.
async function loadArt(art: Art, signal: AbortSignal) {
  const response = await fetch(art, { signal });
  if (!response.ok) throw new Error("커피 동작을 불러오지 못했습니다.");
  const url = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return url;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function mount(actor: SVGGElement, art: Art) {
  const scene = actor.ownerSVGElement!;
  const x = Number(actor.dataset.x), y = Number(actor.dataset.y);
  const { width, height, columns, rows } = sheet;
  const { pattern, rect } = spriteTile("coffee-sheet", x, y, el("image", {
    href: art, width: width * columns, height: height * rows,
  }), 0, true);
  const viewport = el("g", { "aria-hidden": "true", "pointer-events": "none" }, [el("defs", {}, [pattern]), rect]);
  const cup = scene.querySelector<SVGElement>(".office-cup")!;
  const next = actor.nextSibling;
  function moveBefore(target: Node) {
    const focused = document.activeElement === actor;
    scene.insertBefore(actor, target);
    if (focused) actor.focus({ preventScroll: true });
  }
  moveBefore(scene.querySelector(".office-fg")!);
  actor.append(viewport);
  const caption = scene.querySelector(`[data-caption="${CSS.escape(actor.dataset.select!)}"]`)!;
  caption.setAttribute("visibility", "hidden");
  let last = -1;
  return {
    actor,
    paint(pose: ReturnType<Trip["at"]>) {
      actor.setAttribute("transform", `translate(${pose.x - x} ${pose.y - y})`);
      if (last === pose.frame && actor.dataset.break === pose.stage) return;
      last = pose.frame;
      actor.dataset.break = pose.stage;
      pattern.setAttribute("viewBox", tile(last, columns));
      cup.style.display = last >= 47 ? "none" : "";
    },
    clear() {
      viewport.remove();
      cup.style.display = "";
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
      URL.revokeObjectURL(visit.art);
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
    if (root.classList.contains("is-playing") || root.querySelector("[data-demo]")) return schedule(4000);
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
    if (pending !== token) return URL.revokeObjectURL(art);
    pending = undefined;
    const actor = root.querySelector<SVGGElement>(`[data-select="${CSS.escape(key)}"]`);
    const light = lightFor(scene.dataset.phase);
    if (!room() || root.classList.contains("is-playing") || root.querySelector("[data-demo]") || lightFor(actor?.ownerSVGElement?.dataset.phase) !== light || actor?.querySelector<SVGImageElement>(".office-sprite")?.dataset.role !== role) {
      URL.revokeObjectURL(art);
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
