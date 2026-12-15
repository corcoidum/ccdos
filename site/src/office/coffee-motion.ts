import type { ViewPoint } from "./camera";

// 전부 1배 viewBox 길이. 사원은 책상 앞 통로와 회의 탁자 사이를 지나고 팀장은 뒤 통로를 쓴다.
const COS30 = Math.sqrt(3) / 2;
const SPEED = 0.072; // ms당 이동 거리
const STAND = 600;
const DRINK = 6100;
const STRIDE = 36; // 두 걸음. Blender의 발 앞뒤 진폭은 9cm다.

export function coffeeTrip(home: ViewPoint, stop: ViewPoint, lead: boolean) {
  const exit = lead ? 105 : 48;
  const aisle = { x: home.x - COS30 * exit, y: home.y + exit / 2 };
  const nearCup = { x: stop.x - COS30 * 31, y: stop.y + 31 / 2 + 2 };
  const path = [home, aisle];
  if (!lead) {
    // (459, 311)에서 모퉁이를 돌아 책상 오른쪽을 지나 (459, 178)까지 올라간다.
    path.push({ x: 560 + COS30 * (459 - 311), y: 535 }, { x: nearCup.x + COS30 * 90, y: nearCup.y + 45 });
  }
  path.push(nearCup, stop);

  const distances = [0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    distances.push(distances[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = distances[distances.length - 1];
  const arrive = STAND + length / SPEED;
  const duration = 2 * arrive + DRINK;

  function point(distance: number) {
    if (distance <= 0) return home;
    if (distance >= length) return stop;
    const i = distances.findIndex((end) => end >= distance);
    const a = path[i - 1], b = path[i];
    const t = (distance - distances[i - 1]) / (distances[i] - distances[i - 1]);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function at(ms: number) {
    const returning = ms > arrive + DRINK;
    const t = returning ? duration - ms : ms;
    if (t < STAND) {
      const frame = Math.min(5, Math.floor(Math.max(0, t) / 100));
      return { ...home, frame, behind: lead, stage: returning ? "sit" : "stand" };
    }
    if (t >= arrive) return { ...stop, behind: true, ...drinkPose(t - arrive) };

    const distance = (t - STAND) * SPEED;
    const sign = returning ? -1 : 1;
    // 경로 끝에서는 양쪽 표본 간격을 같이 줄여 정지 자세로 넘어갈 때 발이 튀지 않게 한다.
    const radius = Math.min(9, distance, length - distance);
    const a = point(distance - sign * radius);
    const b = point(distance + sign * radius);
    const center = point(distance);
    // 코너에서 접선이 변하는 방향으로 몸을 돌린다. 반대편 발부터 내딛도록 걸음 위상은 이동 거리로 정한다.
    const angle = Math.round(Math.atan2((b.x - a.x) / Math.sqrt(3), b.y - a.y) * 4 / Math.PI);
    const heading = (angle + 8) % 8;
    const step = Math.floor((returning ? length - distance : distance) * 8 / STRIDE) % 8;
    const frame = heading % 2 ? [14, 22, 30, 6][(heading - 1) / 2] + step : 38 + heading / 2;
    return {
      x: (a.x + center.x * 2 + b.x) / 4,
      y: (a.y + center.y * 2 + b.y) / 4,
      behind: lead || distance > distances[3],
      frame, stage: returning ? "back" : "walk",
    };
  }
  return { at, duration, arrive };
}

// coffee_pose.py의 양손으로 잡기 → 들어 올리기 → 한 모금. 같은 동작을 거꾸로 재생해 제자리에 놓는다.
function drinkPose(ms: number) {
  const t = Math.min(ms, DRINK - ms);
  if (ms > DRINK - 360) return { frame: [39, 14, 38][Math.min(2, Math.floor((ms - DRINK + 360) / 120))], stage: "turn" };
  const stage = ms < DRINK / 2 ? "pick" : "place";
  if (t < 1000) return { frame: 42 + Math.max(0, Math.floor((t - 400) / 120)), stage };
  if (t < 1600) return { frame: 47 + Math.floor((t - 1000) / 75), stage };
  return { frame: 55 + Math.min(8, Math.max(0, Math.floor((t - 1850) / 85))), stage: "sip" };
}
