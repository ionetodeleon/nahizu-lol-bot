'use client';

import { useEffect, useState } from 'react';

const DELAY_MS = 350;

/**
 * Tooltips de toda la app con un solo componente: cualquier elemento con `title` o `data-tip` muestra un globito a los 350 ms
 * (con el mouse o con el foco del teclado), y cualquier texto cortado con "…" muestra su texto completo. Se oculta con Esc,
 * al hacer click o al salir. El `title` se pasa a `data-tip` para que no salga además el tooltip nativo del navegador.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: Element | null = null;
    const hide = () => {
      clearTimeout(timer);
      current = null;
      setTip(null);
    };
    const textFor = (el: Element): string | null => {
      const t = el.getAttribute('data-tip');
      if (t) return t;
      if (el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 1) {
        const cs = getComputedStyle(el);
        if (cs.textOverflow === 'ellipsis') return el.textContent?.trim() || null;
      }
      return null;
    };
    const find = (start: EventTarget | null): Element | null => {
      let el = start instanceof Element ? start : null;
      for (let i = 0; el && i < 6; i++, el = el.parentElement) {
        const title = el.getAttribute('title');
        if (title) {
          el.setAttribute('data-tip', title);
          if (!el.hasAttribute('aria-label') && !el.textContent?.trim())
            el.setAttribute('aria-label', title);
          el.removeAttribute('title');
        }
        if (textFor(el)) return el;
      }
      return null;
    };
    const show = (el: Element) => {
      current = el;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const text = textFor(el);
        if (!text || current !== el) return;
        const r = el.getBoundingClientRect();
        const below = r.top < 56;
        setTip({
          text,
          x: Math.min(Math.max(r.left + r.width / 2, 120), window.innerWidth - 120),
          y: below ? r.bottom + 8 : r.top - 8,
        });
      }, DELAY_MS);
    };
    const over = (e: Event) => {
      const el = find(e.target);
      if (el && el !== current) {
        setTip(null);
        show(el);
      } else if (!el) hide();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    document.addEventListener('mouseover', over);
    document.addEventListener('focusin', over);
    document.addEventListener('mousedown', hide);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', hide, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mouseover', over);
      document.removeEventListener('focusin', over);
      document.removeEventListener('mousedown', hide);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  if (!tip) return null;
  return (
    <div
      className="tooltip"
      role="tooltip"
      style={{
        left: tip.x,
        top: tip.y,
        transform: `translate(-50%, ${tip.y < 100 ? '0' : '-100%'})`,
      }}
    >
      {tip.text}
    </div>
  );
}
