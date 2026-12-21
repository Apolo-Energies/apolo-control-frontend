import type { Editor } from '@tiptap/core';

/** Margen (px) a cada lado del hueco que activa el divisor. */
const TOLERANCIA = 4;
/** Mitad del ancho de .wiki-col-divisor (4px en wiki-editor.css). */
const MEDIO_ANCHO = 2;
/** Reparto mínimo y máximo de la columna izquierda. */
const RATIO_MIN = 0.15;
const RATIO_MAX = 0.85;

/**
 * Divisor de columnas como Notion: una raya aparece al pasar por el hueco entre dos columnas
 * y, si se puede editar, se arrastra para repartir el ancho. Vive fuera del DOM de ProseMirror.
 */
export function divisorColumnas(host: HTMLElement, ed: Editor): () => void {
  const raya = document.createElement('div');
  raya.className = 'wiki-col-divisor';
  raya.hidden = true;
  host.append(raya);

  let actual: { izq: HTMLElement; der: HTMLElement } | null = null;
  let arrastrando = false;

  const hueco = (e: PointerEvent): { izq: HTMLElement; der: HTMLElement } | null => {
    const lista = (e.target as HTMLElement).closest?.<HTMLElement>('[data-wiki-columns]');
    if (!lista || !ed.view.dom.contains(lista)) return null;
    const cols = [...lista.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.hasAttribute('data-wiki-column'));
    for (let i = 0; i < cols.length - 1; i++) {
      const a = cols[i].getBoundingClientRect();
      const b = cols[i + 1].getBoundingClientRect();
      if (e.clientX > a.right - TOLERANCIA && e.clientX < b.left + TOLERANCIA && e.clientY >= a.top && e.clientY <= Math.max(a.bottom, b.bottom)) {
        return { izq: cols[i], der: cols[i + 1] };
      }
    }
    return null;
  };

  const colocar = () => {
    if (!actual) return;
    const h = host.getBoundingClientRect();
    const a = actual.izq.getBoundingClientRect();
    const b = actual.der.getBoundingClientRect();
    const lista = actual.izq.parentElement!.getBoundingClientRect();
    raya.style.left = `${(a.right + b.left) / 2 - h.left - MEDIO_ANCHO}px`;
    raya.style.top = `${lista.top - h.top}px`;
    raya.style.height = `${lista.height}px`;
    raya.classList.toggle('editable', ed.isEditable);
    raya.hidden = false;
  };

  const ocultar = () => {
    actual = null;
    raya.hidden = true;
  };

  /** Scroll o cambio de tamaño: se recoloca si se arrastra; si no, se oculta. */
  const recolocar = () => {
    if (arrastrando && actual?.izq.isConnected) colocar();
    else if (!arrastrando) ocultar();
  };

  const mover = (e: PointerEvent) => {
    if (arrastrando) return;
    if (e.target === raya) return;
    actual = hueco(e);
    if (actual) colocar();
    else ocultar();
  };

  const salir = (e: PointerEvent) => {
    if (!arrastrando && e.relatedTarget !== raya) raya.hidden = true;
  };

  /** Reparte el ancho de las dos columnas según la posición del puntero. */
  const arrastrar = (e: PointerEvent) => {
    if (!actual || !ed.isEditable || e.button !== 0) return;
    const { izq, der } = actual;
    const posIzq = ed.view.posAtDOM(izq, 0) - 1;
    const posDer = ed.view.posAtDOM(der, 0) - 1;
    const nIzq = ed.state.doc.nodeAt(posIzq);
    const nDer = ed.state.doc.nodeAt(posDer);
    if (nIzq?.type.name !== 'column' || nDer?.type.name !== 'column') return;
    e.preventDefault();
    arrastrando = true;
    raya.setPointerCapture(e.pointerId);
    const total = (Number(nIzq.attrs['ancho']) || 1) + (Number(nDer.attrs['ancho']) || 1);
    const inicio = izq.getBoundingClientRect().left;
    const fin = der.getBoundingClientRect().right;
    let ratio = 0.5;
    let movido = false;

    const alMover = (ev: PointerEvent) => {
      movido = true;
      ratio = Math.min(RATIO_MAX, Math.max(RATIO_MIN, (ev.clientX - inicio) / (fin - inicio)));
      izq.style.flexGrow = String(total * ratio);
      der.style.flexGrow = String(total * (1 - ratio));
      colocar();
    };
    const arrastre = new AbortController();
    const alSoltar = () => {
      if (!arrastrando) return;
      arrastrando = false;
      arrastre.abort(); // quita todos los listeners del arrastre
      if (!movido || !izq.isConnected) return;
      const tr = ed.state.tr
        .setNodeAttribute(posIzq, 'ancho', +(total * ratio).toFixed(2))
        .setNodeAttribute(posDer, 'ancho', +(total * (1 - ratio)).toFixed(2));
      ed.view.dispatch(tr);
      colocar();
    };
    const { signal } = arrastre;
    raya.addEventListener('pointermove', alMover, { signal });
    for (const tipo of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) raya.addEventListener(tipo, alSoltar, { signal });
  };

  host.addEventListener('pointermove', mover);
  host.addEventListener('pointerleave', salir);
  raya.addEventListener('pointerdown', arrastrar);
  document.addEventListener('scroll', recolocar, { capture: true, passive: true });
  window.addEventListener('resize', recolocar);
  return () => {
    host.removeEventListener('pointermove', mover);
    host.removeEventListener('pointerleave', salir);
    document.removeEventListener('scroll', recolocar, { capture: true });
    window.removeEventListener('resize', recolocar);
    raya.remove();
  };
}
