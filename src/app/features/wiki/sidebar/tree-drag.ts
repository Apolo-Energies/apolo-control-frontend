import { signal } from '@angular/core';

import { WikiAcciones } from '../data/wiki-acciones';
import { WikiStore } from '../data/wiki-store';
import { WikiNodoArbol } from '../data/wiki.models';

type Zona = 'antes' | 'despues' | 'dentro';

interface Destino {
  nodo: WikiNodoArbol;
  zona: Zona;
}

const UMBRAL = 4;
const ZONA_SCROLL = 40;

/** Arrastre de páginas en el árbol (patrón drag-and-drop de modern-web-guidance). */
export class TreeDrag {
  readonly arrastrando = signal<string | null>(null);
  readonly dentroDe = signal<string | null>(null);
  readonly marcador = signal<{ x: number; y: number; w: number } | null>(null);

  private origen: WikiNodoArbol | null = null;
  private pointerId = -1;
  private x0 = 0;
  private y0 = 0;
  private ultimoY = 0;
  private destino: Destino | null = null;
  private contenedor: HTMLElement | null = null;
  private fila: HTMLElement | null = null;
  private raf = 0;

  constructor(
    private readonly store: WikiStore,
    private readonly acciones: WikiAcciones,
  ) {}

  empezar(e: PointerEvent, n: WikiNodoArbol): void {
    if (!this.store.esAdmin() || e.button !== 0 || this.origen) return;
    if ((e.target as HTMLElement).closest('button, input, [popover]')) return;
    this.origen = n;
    this.pointerId = e.pointerId;
    this.x0 = e.clientX;
    this.y0 = e.clientY;
    this.fila = e.currentTarget as HTMLElement;
    this.contenedor = this.fila.closest('nav');
    document.addEventListener('pointermove', this.onMove);
    document.addEventListener('pointerup', this.onUp);
    document.addEventListener('pointercancel', this.cancelar);
    document.addEventListener('keydown', this.onKey);
  }

  private readonly onMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId || !this.origen) return;
    if (!this.arrastrando()) {
      if (Math.hypot(e.clientX - this.x0, e.clientY - this.y0) < UMBRAL) return;
      this.arrastrando.set(this.origen.id);
      this.fila?.setPointerCapture(e.pointerId);
      document.documentElement.classList.add('wiki-arrastrando');
      this.bucleScroll();
    }
    this.ultimoY = e.clientY;
    this.calcularDestino();
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    const origen = this.origen;
    const destino = this.destino;
    const arrastrado = !!this.arrastrando();
    this.limpiar();
    if (!arrastrado || !origen || !destino) return;
    // Evita que el clic final navegue.
    window.addEventListener('click', (ev) => ev.preventDefault(), { capture: true, once: true });
    void this.soltar(origen, destino);
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.cancelar();
  };

  private readonly cancelar = (): void => this.limpiar();

  private calcularDestino(): void {
    const origen = this.origen;
    const cont = this.contenedor;
    if (!origen || !cont) return;
    const filas = [...cont.querySelectorAll<HTMLElement>('.wiki-fila[data-fila-id]')];
    const caja = cont.getBoundingClientRect();
    const y = Math.min(Math.max(this.ultimoY, caja.top + 1), caja.bottom - 1);
    let destino: Destino | null = null;
    let rect: DOMRect | null = null;
    for (const f of filas) {
      const r = f.getBoundingClientRect();
      if (y < r.top || y > r.bottom) continue;
      const nodo = this.store.nodo(f.dataset['filaId']!);
      if (!nodo) break;
      const rel = (y - r.top) / r.height;
      destino = { nodo, zona: rel < 0.25 ? 'antes' : rel > 0.75 ? 'despues' : 'dentro' };
      rect = r;
      break;
    }
    // Ni sobre sí misma ni dentro de sus descendientes.
    if (destino && this.store.esDescendiente(destino.nodo.id, origen.id)) destino = null;
    if (destino && this.esNoOp(origen, destino)) destino = null;
    this.destino = destino;
    this.dentroDe.set(destino?.zona === 'dentro' ? destino.nodo.id : null);
    if (destino && rect && destino.zona !== 'dentro') {
      const pad = parseFloat(getComputedStyle(cont.querySelector(`[data-fila-id="${destino.nodo.id}"]`)!).paddingInlineStart) || 8;
      this.marcador.set({
        x: rect.left - caja.left + pad + 22,
        y: (destino.zona === 'antes' ? rect.top : rect.bottom) - caja.top + cont.scrollTop,
        w: rect.width - pad - 22,
      });
    } else {
      this.marcador.set(null);
    }
  }

  private esNoOp(origen: WikiNodoArbol, d: Destino): boolean {
    if (d.zona === 'dentro') return d.nodo.id === origen.padreId && this.store.hijosDe(d.nodo.id).at(-1)?.id === origen.id;
    const hermanos = this.store.hijosDe(d.nodo.padreId);
    const i = hermanos.findIndex((h) => h.id === d.nodo.id);
    const vecino = d.zona === 'antes' ? hermanos[i - 1] : hermanos[i + 1];
    return vecino?.id === origen.id;
  }

  private async soltar(origen: WikiNodoArbol, d: Destino): Promise<void> {
    if (d.zona === 'dentro') {
      const ultimo = this.store.hijosDe(d.nodo.id).filter((h) => h.id !== origen.id).at(-1);
      await this.acciones.mover(origen.id, d.nodo.id, null, ultimo?.id ?? null);
    } else if (d.zona === 'antes') {
      await this.acciones.mover(origen.id, d.nodo.padreId, d.nodo.id, null);
    } else {
      await this.acciones.mover(origen.id, d.nodo.padreId, null, d.nodo.id);
    }
  }

  /** Desplaza el árbol si el puntero está cerca de un borde. */
  private bucleScroll(): void {
    let previo = performance.now();
    const paso = (t: number) => {
      if (!this.arrastrando() || !this.contenedor) return;
      const dt = Math.min(50, t - previo);
      previo = t;
      const r = this.contenedor.getBoundingClientRect();
      const arriba = r.top + ZONA_SCROLL - this.ultimoY;
      const abajo = this.ultimoY - (r.bottom - ZONA_SCROLL);
      const v = arriba > 0 ? -arriba : abajo > 0 ? abajo : 0;
      if (v) {
        this.contenedor.scrollTop += (Math.min(Math.abs(v), 80) * Math.sign(v) * dt) / 40;
        this.calcularDestino();
      }
      this.raf = requestAnimationFrame(paso);
    };
    this.raf = requestAnimationFrame(paso);
  }

  private limpiar(): void {
    cancelAnimationFrame(this.raf);
    document.removeEventListener('pointermove', this.onMove);
    document.removeEventListener('pointerup', this.onUp);
    document.removeEventListener('pointercancel', this.cancelar);
    document.removeEventListener('keydown', this.onKey);
    document.documentElement.classList.remove('wiki-arrastrando');
    if (this.fila?.hasPointerCapture(this.pointerId)) this.fila.releasePointerCapture(this.pointerId);
    this.origen = null;
    this.destino = null;
    this.fila = null;
    this.arrastrando.set(null);
    this.dentroDe.set(null);
    this.marcador.set(null);
  }
}
