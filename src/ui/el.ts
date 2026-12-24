export function el(tag: string, cls: string, content: string, ...children: Node[]): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = content;
  e.append(...children);
  return e;
}
