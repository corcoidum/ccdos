import { createElement } from "../dom";
import type { PublicNote } from "../search";

let archiveTagPanelCleanup: (() => void) | null = null;

// 화면 이동 때 모바일 스크롤 잠금과 문서 이벤트를 함께 해제한다.
export function closeTagPicker(): void {
  archiveTagPanelCleanup?.();
}

export function createTagPicker(archiveNotes: readonly PublicNote[], onChange: (tag: string) => void) {
  // 프로젝트에서 들어온 경우에도 집계는 archiveNotes 범위 안에서만 한다.
  const tagCounts = new Map<string, number>();
  for (const note of archiveNotes) {
    for (const tag of note.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  const tags = sortTagsForPicker([...tagCounts.keys()]);

  const filterBar = createElement("div", "archive-filter-bar");
  filterBar.dataset.swipeIgnore = "";
  const trigger = createElement("button", "archive-tag-trigger");
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "archive-tag-panel");
  const triggerLabel = createElement("span", "archive-tag-trigger-label");
  const triggerCaret = createElement("span", "archive-tag-trigger-caret");
  triggerCaret.setAttribute("aria-hidden", "true");
  trigger.append(triggerLabel, triggerCaret);
  const panel = createElement("div", "archive-tag-panel");
  panel.id = "archive-tag-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "기록 태그 선택");
  panel.tabIndex = -1;
  panel.hidden = true;
  const panelHeader = createElement("div", "archive-tag-panel-header");
  const panelClose = createElement("button", "archive-tag-panel-close", "닫기");
  panelClose.type = "button";
  panelHeader.append(createElement("p", "archive-tag-panel-title", "태그 선택"), panelClose);
  const search = createElement("input", "archive-tag-search");
  search.type = "search";
  search.placeholder = "태그 검색";
  search.setAttribute("aria-label", "태그 검색");
  search.autocomplete = "off";
  search.spellcheck = false;
  const options = createElement("ul", "archive-tag-options");
  options.setAttribute("aria-label", "태그 목록");
  const emptyOptions = createElement("p", "archive-tag-empty", "일치하는 태그가 없습니다.");
  emptyOptions.hidden = true;
  panel.append(panelHeader, search, options, emptyOptions);
  const backdrop = createElement("div", "archive-tag-backdrop");
  backdrop.hidden = true;
  backdrop.dataset.swipeIgnore = "";
  filterBar.append(trigger, backdrop, panel);

  let activeTag = "all";
  const optionButtons: HTMLButtonElement[] = [];
  for (const tag of ["all", ...tags]) {
    const item = createElement("li");
    const button = createElement("button", "archive-tag-option");
    button.type = "button";
    button.dataset.tag = tag;
    button.append(
      createElement("span", "archive-tag-option-name", tag === "all" ? "전체" : `#${tag}`),
      createElement(
        "span",
        "archive-tag-option-count",
        `${tag === "all" ? archiveNotes.length : (tagCounts.get(tag) ?? 0)}편`,
      ),
    );
    button.addEventListener("click", () => selectTag(tag));
    item.append(button);
    options.append(item);
    optionButtons.push(button);
  }

  function setTag(tag: string): void {
    activeTag = tag;
    triggerLabel.textContent = activeTag === "all" ? "태그 선택" : `#${activeTag}`;
    trigger.setAttribute(
      "aria-label",
      activeTag === "all" ? "태그 선택" : `선택한 태그 #${activeTag}, 태그 바꾸기`,
    );
    trigger.dataset.active = String(activeTag !== "all");
    for (const button of optionButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.tag === activeTag));
    }
  }

  const sheetQuery = window.matchMedia("(max-width: 640px)");
  let scrollLock: string | null = null;
  const syncSheetToViewport = (): void => {
    // 모바일 검색 키보드가 올라오면 보이는 영역(visualViewport) 바로 위에 패널을 붙인다.
    const viewport = window.visualViewport;
    if (!viewport) {
      return;
    }
    const hiddenBelow = Math.max(window.innerHeight - viewport.height - viewport.offsetTop, 0);
    panel.style.setProperty("--archive-sheet-bottom", `${Math.round(hiddenBelow)}px`);
    panel.style.setProperty("--archive-sheet-viewport", `${Math.round(viewport.height)}px`);
  };

  // 바깥을 누르면 닫는다. 모바일 배경막은 click에서 닫아야 아래 카드가 함께 눌리지 않는다.
  const isOutside = (target: EventTarget | null): boolean =>
    target instanceof Node && !panel.contains(target) && !trigger.contains(target) && target !== backdrop;
  const onDocumentPointerDown = (event: PointerEvent): void => {
    if (isOutside(event.target)) {
      closePanel({ restoreFocus: false });
    }
  };
  const onPanelFocusOut = (event: FocusEvent): void => {
    if (isOutside(event.relatedTarget)) {
      closePanel({ restoreFocus: false });
    }
  };
  const onPanelKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePanel();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    const visible = optionButtons.filter((button) => !button.parentElement?.hidden);
    if (visible.length === 0) {
      return;
    }
    event.preventDefault();
    const index = visible.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next =
      index < 0 ? (step > 0 ? visible[0] : visible[visible.length - 1]) : visible[(index + step + visible.length) % visible.length];
    next.focus();
  };

  function openPanel(): void {
    if (!panel.hidden) {
      return;
    }
    closeTagPicker();
    search.value = "";
    filterOptions();
    panel.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    panel.addEventListener("keydown", onPanelKeydown);
    panel.addEventListener("focusout", onPanelFocusOut);
    document.addEventListener("pointerdown", onDocumentPointerDown, true);
    if (sheetQuery.matches) {
      backdrop.hidden = false;
      // 패널 안을 스크롤할 때 뒤의 기록 목록이 따라 움직이지 않게 잠근다.
      scrollLock = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      syncSheetToViewport();
      window.visualViewport?.addEventListener("resize", syncSheetToViewport);
      window.visualViewport?.addEventListener("scroll", syncSheetToViewport);
    }
    archiveTagPanelCleanup = () => closePanel({ restoreFocus: false });
    const selected = optionButtons.find((button) => button.dataset.tag === activeTag);
    selected?.scrollIntoView({ block: "nearest" });
    // 모바일에서는 키보드가 목록을 가리지 않도록 검색창 대신 패널에 포커스를 둔다.
    (sheetQuery.matches ? panel : search).focus({ preventScroll: true });
  }

  function closePanel({ restoreFocus = true }: { restoreFocus?: boolean } = {}): void {
    if (panel.hidden) {
      return;
    }
    panel.hidden = true;
    backdrop.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    panel.removeEventListener("keydown", onPanelKeydown);
    panel.removeEventListener("focusout", onPanelFocusOut);
    document.removeEventListener("pointerdown", onDocumentPointerDown, true);
    window.visualViewport?.removeEventListener("resize", syncSheetToViewport);
    window.visualViewport?.removeEventListener("scroll", syncSheetToViewport);
    if (scrollLock !== null) {
      document.body.style.overflow = scrollLock;
      scrollLock = null;
    }
    archiveTagPanelCleanup = null;
    if (restoreFocus) {
      trigger.focus({ preventScroll: true });
    }
  }

  function filterOptions(): void {
    const query = search.value.trim().replace(/^#/, "").toLocaleLowerCase("ko");
    let shown = 0;
    for (const button of optionButtons) {
      const tag = button.dataset.tag ?? "";
      const match = query === "" || (tag !== "all" && tag.toLocaleLowerCase("ko").includes(query));
      (button.parentElement as HTMLElement).hidden = !match;
      shown += match ? 1 : 0;
    }
    emptyOptions.hidden = shown > 0;
  }

  function selectTag(tag: string): void {
    setTag(tag);
    onChange(tag);
    closePanel();
  }

  trigger.addEventListener("click", () => (panel.hidden ? openPanel() : closePanel()));
  panelClose.addEventListener("click", () => closePanel());
  backdrop.addEventListener("click", () => closePanel());
  search.addEventListener("input", filterOptions);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      const first = optionButtons.find((button) => !button.parentElement?.hidden);
      if (first) {
        selectTag(first.dataset.tag ?? "all");
      }
    }
  });
  return { filterBar, setTag, trigger };
}

// 태그 고르기 목록은 가나다순 다음 알파벳순으로 보여 준다.
function sortTagsForPicker(tags: string[]): string[] {
  const hangul = /^[가-힣ㄱ-ㆎ]/;
  return [...tags].sort((a, b) => {
    const aHangul = hangul.test(a);
    if (aHangul !== hangul.test(b)) {
      return aHangul ? -1 : 1;
    }
    return a.localeCompare(b, aHangul ? "ko" : "en");
  });
}
