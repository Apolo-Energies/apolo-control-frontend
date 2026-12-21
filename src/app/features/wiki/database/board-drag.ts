import { signal } from '@angular/core';

export interface DestinoTarjeta {
  /** Clave del grupo ('' = «Sin …»). */
  grupo: string;
  /** Posición entre las tarjetas del grupo, sin contar la arrastrada. */
  indice: number;
}

export interface Fantasma {
  titulo: string;
  x: number;
  y: number;
  ancho: number;
}

const UMBRAL = 4;
const ZONA_SCROLL = 56;

/** Arrastre de tarjetas entre columnas del tablero (puntero; Esc cancela; autoscroll). */
export class BoardDrag {
  readonly arrastrando = signal<string | null>(null);
  readonly destino = signal<DestinoTarjeta | null>(null);
  readonly fantasma = signal<Fantasma | null>(null);

  private filaId: string | null = null;
  private titulo = '';
  private pointerId = -1;
  private x0 = 0;
  private y0 = 0;
  private x = 0;
  private y = 0;
  private dx = 0;
  private dy = 0;
  private ancho = 0;
  private tarjeta: HTMLElement | null = null;
  private tablero: HTMLElement | null = null;
  private vertical: HTMLElement | null = null;
  private raf = 0;

  constructor(private readonly alSoltar: (filaId: string, destino: DestinoTarjeta) => void) {}

  empezar(e: PointerEvent, filaId: string, titulo: string): void {
    if (e.button !== 0 || this.filaId) return;
    if ((e.target as HTMLElement).closest('input, textarea, [popover], .tarjeta-acciones')) return;
    this.filaId = filaId;
    this.titulo = titulo;
    this.pointerId = e.pointerId;
    this.x0 = this.x = e.clientX;
    this.y0 = this.y = e.clientY;
    this.tarjeta = e.currentTarget as HTMLElement;
    this.tablero = this.tarjeta.closest<HTMLElement>('.tablero');
    document.addEventListener('pointermove', this.onMove);
    document.addEventListener('pointerup', this.onUp);
    document.addEventListener('pointercancel', this.cancelar);
    document.addEventListener('keydown', this.onKey, true);
  }

  destruir(): void {
    this.limpiar();
  }

  private readonly onMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId || !this.filaId || !this.tarjeta) return;
    this.x = e.clientX;
    this.y = e.clientY;
    if (!this.arrastrando()) {
      if (Math.hypot(this.x - this.x0, this.y - this.y0) < UMBRAL) return;
      const r = this.tarjeta.getBoundingClientRect();
      this.dx = this.x0 - r.left;
      this.dy = this.y0 - r.top;
      this.ancho = r.width;
      this.vertical = scrollVertical(this.tablero);
      this.tarjeta.setPointerCapture(e.pointerId);
      this.arrastrando.set(this.filaId);
      document.documentElement.classList.add('wiki-arrastrando');
      this.bucleScroll();
    }
    this.fantasma.set({ titulo: this.titulo, x: this.x - this.dx, y: this.y - this.dy, ancho: this.ancho });
    this.calcular();
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    const filaId = this.filaId;
    const destino = this.destino();
    const arrastrado = !!this.arrastrando();
    this.limpiar();
    if (!arrastrado) return;
    // El clic final no abre la tarjeta.
    const parar = (ev: Event) => ev.stopPropagation();
    window.addEventListener('click', parar, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', parar, { capture: true }), 0);
    if (filaId && destino) this.alSoltar(filaId, destino);
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    this.limpiar();
  };

  private readonly cancelar = (): void => this.limpiar();

  /** Columna bajo el puntero (elementFromPoint) y hueco entre sus tarjetas. */
  private calcular(): void {
    const col = document.elementFromPoint(this.x, this.y)?.closest<HTMLElement>('[data-grupo]');
    if (!col || !this.tablero?.contains(col)) {
      this.destino.set(null);
      return;
    }
    const tarjetas = [...col.querySelectorAll<HTMLElement>('[data-tarjeta]')].filter((t) => t.dataset['tarjeta'] !== this.filaId);
    const indice = tarjetas.filter((t) => {
      const r = t.getBoundingClientRect();
      return (r.top + r.bottom) / 2 < this.y;
    }).length;
    const d = { grupo: col.dataset['grupo'] ?? '', indice };
    const previo = this.destino();
    if (previo?.grupo !== d.grupo || previo.indice !== d.indice) this.destino.set(d);
  }

  /** Desplaza el tablero (horizontal) y la página (vertical) cerca de los bordes. */
  private bucleScroll(): void {
    let previo = performance.now();
    const paso = (t: number) => {
      if (!this.arrastrando()) return;
      const dt = Math.min(50, t - previo);
      previo = t;
      let movido = false;
      const h = this.tablero;
      if (h) {
        const r = h.getBoundingClientRect();
        const v = velocidad(this.x, r.left, r.right);
        if (v) {
          h.scrollLeft += (v * dt) / 40;
          movido = true;
        }
      }
      const s = this.vertical;
      if (s) {
        const r = s === document.scrollingElement ? new DOMRect(0, 0, innerWidth, innerHeight) : s.getBoundingClientRect();
        const v = velocidad(this.y, r.top, r.bottom);
        if (v) {
          s.scrollTop += (v * dt) / 40;
          movido = true;
        }
      }
      if (movido) this.calcular();
      this.raf = requestAnimationFrame(paso);
    };
    this.raf = requestAnimationFrame(paso);
  }

  private limpiar(): void {
    cancelAnimationFrame(this.raf);
    document.removeEventListener('pointermove', this.onMove);
    document.removeEventListener('pointerup', this.onUp);
    document.removeEventListener('pointercancel', this.cancelar);
    document.removeEventListener('keydown', this.onKey, true);
    document.documentElement.classList.remove('wiki-arrastrando');
    if (this.tarjeta?.hasPointerCapture(this.pointerId)) this.tarjeta.releasePointerCapture(this.pointerId);
    this.filaId = null;
    this.tarjeta = null;
    this.arrastrando.set(null);
    this.destino.set(null);
    this.fantasma.set(null);
  }
}

function velocidad(p: number, inicio: number, fin: number): number {
  const antes = inicio + ZONA_SCROLL - p;
  const despues = p - (fin - ZONA_SCROLL);
  const v = antes > 0 ? -antes : despues > 0 ? despues : 0;
  return Math.sign(v) * Math.min(Math.abs(v), 80);
}

/** Antecesor con scroll vertical (o el documento). */
function scrollVertical(el: HTMLElement | null): HTMLElement | null {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement as HTMLElement | null;
}
