// Draggable divider between the graph and the side panel.
export function initSplitter(split: HTMLElement, side: HTMLElement): void {
  split.addEventListener('pointerdown', (e) => {
    split.setPointerCapture(e.pointerId);
    split.classList.add('is-drag');
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
    const move = (ev: PointerEvent) => {
      const w = rtl ? ev.clientX : window.innerWidth - ev.clientX;
      side.style.inlineSize = `${Math.max(280, Math.min(window.innerWidth * 0.7, w))}px`;
    };
    const up = () => {
      split.classList.remove('is-drag');
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', up);
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
  });
}
