import { expect, test } from "@playwright/test";

import { readFileSync } from "node:fs";
import { coffeeTrip } from "../src/office/coffee-motion";

const anchors = JSON.parse(
  readFileSync(new URL("../src/office/art/office-anchors.json", import.meta.url), "utf8"),
) as typeof import("../src/office/art/office-anchors.json");
const homes = [anchors["staff-0"], anchors["staff-1"], anchors["staff-2"], anchors.lead];

for (const [i, home] of homes.entries()) {
  test(`휴식 경로 ${i + 1} · 같은 통로로 돌아오며 양쪽 끝에서 올바른 동작을 쓴다`, () => {
    const trip = coffeeTrip(home, anchors["coffee-stop"], i === 3);
    expect(trip.at(0)).toMatchObject({ ...home, stage: "stand", frame: 0 });
    expect(trip.at(trip.arrive + 3050)).toMatchObject({ ...anchors["coffee-stop"], stage: "sip", frame: 63 });
    expect(trip.at(trip.duration)).toMatchObject({ ...home, stage: "sit", frame: 0 });
    expect(trip.at(trip.duration - trip.arrive).frame).toBeDefined();
    let maxStep = 0;
    for (let t = 0; t < trip.duration; t += 16) {
      const pose = trip.at(t);
      const next = trip.at(t + 16);
      if (!Number.isInteger(pose.frame) || pose.frame < 0 || pose.frame >= 64) throw Error(`잘못된 프레임 ${pose.frame}`);
      maxStep = Math.max(maxStep, Math.hypot(next.x - pose.x, next.y - pose.y));
      if (t < trip.arrive) {
        const back = trip.at(trip.duration - t);
        if (Math.hypot(back.x - pose.x, back.y - pose.y) > 0.01) throw Error(`왕복 경로 불일치 ${t}ms`);
      }
    }
    expect(maxStep).toBeLessThan(1.2);
  });
}
