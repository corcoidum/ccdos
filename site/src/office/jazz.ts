import track from "./art/coffee-jazz.mp3";

// 장면과 목록을 다시 그려도 같은 컨트롤과 재생 위치를 쓴다.
// Web Audio는 재생을 누른 뒤에만 열고, 디코딩한 한 곡을 계속 순환한다.
export function createJazzPlayer() {
  const element = document.createElement("div");
  element.className = "office-jazz";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "재즈 재생";
  button.title = "창가 자리 · 1분 36초 반복 재생";
  const volume = document.createElement("input");
  volume.type = "range";
  volume.value = "35";
  volume.setAttribute("aria-label", "재즈 음량");
  element.append(button, volume);

  let context: AudioContext | null = null;
  let gain: GainNode | null = null;
  let request: AbortController | null = null;

  function stop() {
    request?.abort();
    request = null;
    gain = null;
    if (context) {
      context.onstatechange = null;
      void context.close();
      context = null;
    }
    button.textContent = "재즈 재생";
    element.classList.remove("is-playing");
  }

  function sync() {
    if (!gain) return;
    const playing = context?.state === "running";
    button.textContent = playing ? "일시정지" : "재즈 재생";
    element.classList.toggle("is-playing", playing);
  }

  volume.addEventListener("input", () => {
    if (gain && context) gain.gain.setTargetAtTime(volume.valueAsNumber / 100, context.currentTime, 0.02);
  });

  button.addEventListener("click", async () => {
    let current = context;
    try {
      if (current) {
        if (!gain) stop(); // 불러오는 중 다시 누르면 취소한다.
        else if (current.state === "running") await current.suspend();
        else await current.resume();
        return;
      }
      button.textContent = "로딩 취소";
      current = context = new AudioContext();
      request = new AbortController();
      await current.resume();
      if (context !== current) return;
      const response = await fetch(track, { signal: request.signal });
      if (!response.ok) throw new Error("오피스 음원 요청 실패");
      const buffer = await current.decodeAudioData(await response.arrayBuffer());
      // 권한이 사라졌거나 사용자가 취소한 요청은 뒤늦게 재생하지 않는다.
      if (context !== current) return;
      request = null;
      gain = current.createGain();
      gain.gain.value = volume.valueAsNumber / 100;
      const source = current.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain).connect(current.destination);
      source.start();
      current.onstatechange = sync;
      sync();
    } catch {
      if (context !== current) return;
      stop();
      button.textContent = "재즈 재시도";
    }
  });

  return { element, stop };
}
