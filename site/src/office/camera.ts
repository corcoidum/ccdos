// 사이버 오피스 확대·이동(설계 문서 9장). SVG viewBox만 바꾸므로 장면을 다시 그리지 않는다.
// 계산은 DOM 없이 하는 순수 함수라 단위 테스트로 확인한다.

// 장면 전체가 보이는 기본 viewBox (scene.ts와 같은 값)
export const BASE_VIEW = { x: 110, y: -100, width: 1010, height: 790 } as const;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

// 화면 중심(viewBox 좌표)과 배율
export type Camera = { cx: number; cy: number; scale: number };
export type ViewPoint = { x: number; y: number };

export const HOME: Camera = {
  cx: BASE_VIEW.x + BASE_VIEW.width / 2,
  cy: BASE_VIEW.y + BASE_VIEW.height / 2,
  scale: 1,
};

// 확대한 화면이 장면 밖으로 나가지 않게 중심을 묶는다.
export function clampCamera(camera: Camera): Camera {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.scale));
  const halfW = BASE_VIEW.width / scale / 2;
  const halfH = BASE_VIEW.height / scale / 2;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  return {
    scale,
    cx: clamp(camera.cx, BASE_VIEW.x + halfW, BASE_VIEW.x + BASE_VIEW.width - halfW),
    cy: clamp(camera.cy, BASE_VIEW.y + halfH, BASE_VIEW.y + BASE_VIEW.height - halfH),
  };
}

export function viewBoxOf(camera: Camera): { x: number; y: number; width: number; height: number } {
  const width = BASE_VIEW.width / camera.scale;
  const height = BASE_VIEW.height / camera.scale;
  return { x: camera.cx - width / 2, y: camera.cy - height / 2, width, height };
}

export function viewBoxAttr(camera: Camera): string {
  const box = viewBoxOf(camera);
  return [box.x, box.y, box.width, box.height].map((value) => Math.round(value * 10) / 10).join(" ");
}

// 화면의 한 점(viewBox 좌표)을 그 자리에 둔 채 배율만 바꾼다.
export function zoomAt(camera: Camera, point: ViewPoint, factor: number): Camera {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.scale * factor));
  const ratio = camera.scale / scale;
  return clampCamera({
    scale,
    cx: point.x + (camera.cx - point.x) * ratio,
    cy: point.y + (camera.cy - point.y) * ratio,
  });
}

// viewBox 좌표로 dx, dy만큼 장면을 끈다(손가락이 오른쪽으로 가면 장면도 오른쪽으로).
export function panBy(camera: Camera, dx: number, dy: number): Camera {
  return clampCamera({ ...camera, cx: camera.cx - dx, cy: camera.cy - dy });
}

// 두 손가락: 시작할 때 두 손가락 사이에 있던 장면 지점이 지금 두 손가락 사이에 오도록 한다.
// start·now는 화면 비율(0~1) 좌표라서 viewBox가 바뀌어도 기준이 흔들리지 않는다.
export type Pinch = { camera: Camera; center: ViewPoint; distance: number };

export function pinchCamera(pinch: Pinch, center: ViewPoint, distance: number): Camera {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinch.camera.scale * (distance / Math.max(pinch.distance, 1))));
  const startBox = viewBoxOf(pinch.camera);
  // 처음 손가락 사이의 장면 좌표
  const anchorX = startBox.x + pinch.center.x * startBox.width;
  const anchorY = startBox.y + pinch.center.y * startBox.height;
  const width = BASE_VIEW.width / scale;
  const height = BASE_VIEW.height / scale;
  return clampCamera({
    scale,
    cx: anchorX - center.x * width + width / 2,
    cy: anchorY - center.y * height + height / 2,
  });
}
