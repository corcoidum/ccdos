// 사이버 오피스 4단계: 확대·이동 계산 단위 테스트(설계 문서 9장).
import { expect, test } from "@playwright/test";

import { BASE_VIEW, HOME, MAX_ZOOM, clampCamera, panBy, pinchCamera, viewBoxAttr, viewBoxOf, zoomAt } from "../src/office/camera";

test.describe("확대·이동 계산", () => {
  test("기본 화면은 장면 전체다", () => {
    expect(viewBoxAttr(HOME)).toBe("110 -100 1010 790");
  });

  test("가리킨 점은 확대해도 같은 자리에 남는다", () => {
    const point = { x: 300, y: 200 };
    const before = viewBoxOf(HOME);
    const zoomed = zoomAt(HOME, point, 2);
    const after = viewBoxOf(zoomed);
    expect(zoomed.scale).toBe(2);
    // 점의 화면 비율 위치가 같다
    expect((point.x - after.x) / after.width).toBeCloseTo((point.x - before.x) / before.width, 5);
    expect((point.y - after.y) / after.height).toBeCloseTo((point.y - before.y) / before.height, 5);
  });

  test("배율은 1~3배, 화면은 장면 밖으로 나가지 않는다", () => {
    expect(zoomAt(HOME, { x: 600, y: 300 }, 0.5).scale).toBe(1);
    expect(zoomAt(HOME, { x: 600, y: 300 }, 10).scale).toBe(MAX_ZOOM);
    const far = viewBoxOf(panBy(zoomAt(HOME, { x: 600, y: 300 }, 2), 5000, 5000));
    expect(far.x).toBeCloseTo(BASE_VIEW.x, 5);
    expect(far.y).toBeCloseTo(BASE_VIEW.y, 5);
    expect(viewBoxOf(clampCamera({ cx: -9999, cy: 9999, scale: 1 }))).toEqual(viewBoxOf(HOME));
  });

  test("두 손가락: 벌리면 커지고, 손가락 사이의 장면 지점을 따라간다", () => {
    const start = { camera: HOME, center: { x: 0.5, y: 0.5 }, distance: 100 };
    expect(pinchCamera(start, { x: 0.5, y: 0.5 }, 200).scale).toBe(2);
    // 확대 없이 손가락만 오른쪽으로 옮기면(확대된 상태에서) 장면이 오른쪽으로 끌린다.
    const zoomed = { ...start, camera: zoomAt(HOME, { x: 615, y: 295 }, 2) };
    const moved = pinchCamera(zoomed, { x: 0.6, y: 0.5 }, 100);
    expect(moved.cx).toBeLessThan(zoomed.camera.cx);
  });
});
