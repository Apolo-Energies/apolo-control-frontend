import type { Editor } from '@tiptap/core';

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
      if (e.clientX > a.right - 4 && e.clientX < b.left + 4 && e.clientY >= a.top && e.clientY <= Math.max(a.bottom, b.bottom)) {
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
    raya.style.left = `${(a.right + b.left) / 2 - h.left - 2}px`;
    raya.style.top = `${lista.top - h.top}px`;
    raya.style.height = `${lista.height}px`;
    raya.classList.toggle('editable', ed.isEditable);
    raya.hidden = false;
  };

  const mover = (e: PointerEvent) => {
    if (arrastrando) return;
    if (e.target === raya) return;
    actual = hueco(e);
    if (actual) colocar();
    else raya.hidden = true;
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
      ratio = Math.min(0.85, Math.max(0.15, (ev.clientX - inicio) / (fin - inicio)));
      izq.style.flexGrow = String(total * ratio);
      der.style.flexGrow = String(total * (1 - ratio));
      colocar();
    };
    const alSoltar = () => {
      arrastrando = false;
      raya.removeEventListener('pointermove', alMover);
      if (!movido) return;
      const tr = ed.state.tr
        .setNodeAttribute(posIzq, 'ancho', +(total * ratio).toFixed(2))
        .setNodeAttribute(posDer, 'ancho', +(total * (1 - ratio)).toFixed(2));
      ed.view.dispatch(tr);
      colocar();
    };
    raya.addEventListener('pointermove', alMover);
    raya.addEventListener('pointerup', alSoltar, { once: true });
    raya.addEventListener('lostpointercapture', () => arrastrando && alSoltar(), { once: true });
  };

  host.addEventListener('pointermove', mover);
  host.addEventListener('pointerleave', salir);
  raya.addEventListener('pointerdown', arrastrar);
  return () => {
    host.removeEventListener('pointermove', mover);
    host.removeEventListener('pointerleave', salir);
    raya.remove();
  };
}
