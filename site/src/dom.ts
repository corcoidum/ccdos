export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

export function formatDate(timestamp: string): string {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(timestamp),
  );
}

export function createSectionHeading(
  eyebrow: string, title: string, description: string, level: "h2" | "h3" = "h2",
): HTMLElement {
  const heading = createElement("header", "section-heading");
  heading.append(
    createElement("p", "eyebrow", eyebrow),
    createElement(level, undefined, title),
    createElement("p", "section-description", description),
  );
  return heading;
}
