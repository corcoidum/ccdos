import { ANCHORS } from "./anchors";
import { tile } from "./office-art";
import { el } from "./scene";

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => x * x * (3 - 2 * x);

export function actionLabel(key: string): string {
  if (key.startsWith("staff:")) return "작업 동작 보기";
  switch (key) {
    case "boss": return "결재 동작 보기";
    case "manager": return "서버 점검 보기";
    case "planner": return "제안 전달 보기";
    case "gardener": return "정원사 동작 보기";
    default: return "리뷰 전달 보기";
  }
}

function setFrame(view: SVGPatternElement, frame: number) {
  if (view.dataset.frame === String(frame)) return;
  view.dataset.frame = String(frame);
  view.setAttribute("viewBox", tile(frame));
}

// 실제 상태와 분리된 표시 전용 타임라인. 한 번에 한 명만 자리를 떠나 서류를 전달한다.
export function studioMotion(root: HTMLElement) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let workTimer = 0;
  let demoState: { key: string; started: number } | undefined;
  let cancelTrip: (() => void) | undefined;
  const scene = () => !document.hidden && !reduced.matches &&
    root.querySelector<SVGSVGElement>('.office-stage:not(.is-coffee) .office-scene[data-render="3d"]');
  const find = (key: string) => root.querySelector<SVGGElement>(`.office-actor[data-select="${CSS.escape(key)}"]`);

  function stop() {
    cancelTrip?.();
    cancelTrip = undefined;
    demoState = undefined;
  }

  function sync(refresh = false) {
    const resume = refresh ? demoState : undefined;
    stop();
    clearInterval(workTimer);
    const svg = scene();
    const people = [...root.querySelectorAll<SVGGElement>(".office-actor")].flatMap((actor, i) => {
      const view = actor.querySelector<SVGPatternElement>(".office-pose");
      if (!view) return [];
      const key = actor.dataset.select!;
      const rest = Number(view.dataset.rest);
      setFrame(view, rest);
      delete actor.dataset.working;
      if (!svg || actor.dataset.mood === "sleepy") return [];
      const busy = actor.dataset.mood !== "happy";
      // 대기 중에는 문서에 도장을 찍거나 일을 완료한 것처럼 보이지 않게 한다.
      if (!busy && key !== "gardener" && key !== "manager") return [];
      const typing = key.startsWith("staff:");
      const cycle = typing ? 26 : key === "gardener" ? 83 : 57;
      return [() => {
        if (actor.hasAttribute("data-break") || actor.hasAttribute("data-motion")) return;
        const tick = (Math.floor(performance.now() / (typing ? 86 : 135)) + 7 * i) % cycle;
        if (tick < 16) {
          // 결재 대기 중에는 읽기만 한다. 도장은 병합이 확인됐거나 직접 동작을 볼 때만 쓴다.
          const frame = key === "boss" ? Math.floor(Math.min(tick, 16 - tick) * .7) : tick;
          setFrame(view, 4 + frame);
          const work = key === "gardener" && tick >= 6 && tick <= 11 ? "water" : "work";
          if (actor.dataset.working !== work) actor.dataset.working = work;
        } else {
          delete actor.dataset.working;
          setFrame(view, rest);
        }
      }];
    });
    if (svg && people.length) workTimer = window.setInterval(() => {
      if (!svg.isConnected || svg.dataset.render !== "3d") return sync();
      for (const paint of people) paint();
    }, 85);
    if (resume && svg) perform(resume.key, true, undefined, resume.started);
  }

  function perform(key: string, demo: boolean, recipient?: string, started = performance.now()): number {
    stop();
    const svg = scene();
    const actor = find(key);
    const view = actor?.querySelector<SVGPatternElement>(".office-pose");
    if (!svg || !actor || !view || actor.hasAttribute("data-break")) return 0;
    const x = Number(actor.dataset.x), y = Number(actor.dataset.y);
    const lead = key === "lead";
    const review = lead && (recipient ? find(recipient) : find("staff:coriops") ?? svg.querySelector<SVGGElement>('[data-select^="staff:"]'));
    const deliver = key === "gardener" || key === "planner";
    const target = review && review.dataset.select?.startsWith("staff:") ? review : null;
    // 책상 앞에서 멈춘다. 해당 사원이 커피를 마시는 동안에도 쪽지는 책상에 놓는다.
    const dest = target ? { x: Number(target.dataset.x) + 204, y: Number(target.dataset.y) - 4 }
      : deliver ? { x: ANCHORS.boss.x - 208, y: ANCHORS.boss.y + 15 } : null;
    const deltaX = dest ? dest.x - x : 0;
    const deltaY = dest ? dest.y - y : 0;
    const distance = Math.hypot(deltaX, deltaY);
    const walking = distance / .19;
    const prep = key === "gardener" ? 2150 : key === "planner" ? 1550 : 0;
    const pause = 1060;
    const duration = dest ? prep + walking * 2 + pause : 2450;
    const author = key === "boss" && recipient?.startsWith("staff:") ? find(recipient) : null;
    const cheering = author?.querySelector<SVGPatternElement>(".office-pose");
    const caption = svg.querySelector<SVGGElement>(`[data-caption="${CSS.escape(key)}"]`)!;
    const message = el("g", { class: "office-handoff", "pointer-events": "none", "aria-hidden": "true" }, [
      el("rect", { x: -23, y: -19, width: 46, height: 38, rx: 8, fill: "#fff8dc", stroke: "#8a5140", "stroke-width": 3 }),
      el("path", { d: "M-13 -6h26m-26 11h16", stroke: "#97543b", "stroke-width": 4, "stroke-linecap": "round" }),
    ]);
    let raf = 0;
    const preview = demo ? root.querySelector<HTMLButtonElement>('[data-action="preview"]') : null;
    if (preview) {
      demoState = { key, started };
      svg.dataset.demo = key;
      preview.setAttribute("aria-pressed", "true");
      preview.textContent = "미리보기 정지";
    }
    actor.dataset.motion = dest ? "deliver" : key === "manager" ? "scan" : key === "boss" ? "stamp" : "type";
    delete actor.dataset.working;
    if (author && cheering) author.dataset.motion = "complete";
    cancelTrip = () => {
      cancelAnimationFrame(raf);
      message.remove();
      delete svg.dataset.demo;
      if (preview) {
        preview.setAttribute("aria-pressed", "false");
        preview.textContent = actionLabel(key);
      }
      delete actor.dataset.motion;
      if (author && cheering) {
        delete author.dataset.motion;
        setFrame(cheering, Number(cheering.dataset.rest));
      }
      delete actor.dataset.working;
      actor.removeAttribute("transform");
      caption.removeAttribute("transform");
      setFrame(view, Number(view.dataset.rest));
    };

    const paint = (now: number) => {
      const ms = Math.max(0, now - started);
      if (ms >= duration || !actor.isConnected || actor.hasAttribute("data-break")) return stop();
      let dx = 0, dy = 0;
      let frame: number;
      if (dest && ms >= prep) {
        const local = ms - prep;
        const amount = clamp(Math.min(local, duration - ms) / walking);
        // 모서리에서 급정거하지 않도록 첫 걸음과 마지막 걸음만 부드럽게 한다.
        const progress = amount * .8 + ease(amount) * .2;
        dx = progress * deltaX;
        dy = progress * deltaY;
        if (local >= walking && local < walking + pause) {
          const f = (local - walking) / pause;
          frame = 20;
          if (!message.isConnected) svg.append(message);
          const reach = ease(clamp((f - .1) / .78));
          message.setAttribute("transform", `translate(${x + dx + (lead ? -1 : 1) * (49 + 89 * reach)} ${y + dy - 67 - 26 * Math.sin(Math.PI * reach)})`);
          message.setAttribute("opacity", String(clamp(5 * Math.min(f, 1 - f))));
        } else {
          message.remove();
          const returning = local > walking;
          const stride = (returning ? 1 - progress : progress) * distance;
          frame = (returning ? 28 : 20) + Math.floor(stride / 9.5) % 8;
        }
      } else {
        const progress = ms / (prep || duration);
        frame = 4 + Math.floor(progress * (key.startsWith("staff:") ? 32 : 16)) % 16;
        if (key === "gardener" && frame >= 10 && frame <= 15) actor.dataset.working = "water";
        else delete actor.dataset.working;
        if (key === "manager") {
          const scan = Math.sin(Math.PI * progress) ** 2;
          dx = -56 * scan;
          dy = -54 * scan;
        }
      }
      if (dest || key === "manager") {
        const move = `translate(${dx} ${dy})`;
        actor.setAttribute("transform", move);
        caption.setAttribute("transform", move);
      }
      // 개발자는 실제 병합이 확인되거나 직접 작업 동작을 볼 때 기뻐한다.
      if (ms >= 1650) {
        const cheer = 20 + Math.min(7, Math.floor((ms - 1650) / 100));
        if (key.startsWith("staff:")) frame = cheer;
        if (cheering) setFrame(cheering, cheer);
      }
      setFrame(view, frame);
      raf = requestAnimationFrame(paint);
    };
    paint(performance.now());
    return duration;
  }
  document.addEventListener("visibilitychange", () => sync());
  reduced.addEventListener("change", () => sync());
  return { sync, perform, stop };
}
