import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, OnDestroy, afterNextRender, computed, inject, signal, viewChild,
} from '@angular/core';

import { Icon } from '../../../shared/icons/icon';
import { WikiFila, WikiPropiedad, WikiValor } from '../data/wiki.models';
import { WikiIconoVista } from '../page/wiki-icono';
import { WikiCelda } from './cells/celda';
import { WikiPropiedadMenu } from './propiedad-menu';
import { iconoTipo, nombreLibre } from './propiedad-tipos';
import { VistaCtx } from './vista-ctx';
import { valorDe } from './vista-motor';
import { SIN_TITULO } from '../data/texto';

const ANCHO_MIN = 80;
const ANCHO_MAX = 1200;
const ANCHO_TITULO = 280;
const ANCHO_DEFECTO = 200;
const UMBRAL = 4;
const ZONA_SCROLL = 48;
/** A partir de aquí las filas fuera de pantalla no se pintan (content-visibility). */
const MUCHAS_FILAS = 200;

interface ArrastreCol {
  p: WikiPropiedad;
  pointerId: number;
  x0: number;
  x: number;
  el: HTMLElement;
  activo: boolean;
  destino: number;
}

/** Vista Tabla: cabeceras con icono de tipo, anchos redimensionables, columnas reordenables y fila «+ Nueva». */
@Component({
  selector: 'wiki-table-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiCelda, WikiIconoVista, WikiPropiedadMenu],
  templateUrl: './table-view.html',
  styleUrl: './table-view.css',
})
export class WikiTableView implements OnDestroy {
  protected readonly sinTitulo = SIN_TITULO;
  protected readonly ctx = inject(VistaCtx);
  private readonly injector = inject(Injector);

  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>('scroll');
  private readonly tabla = viewChild.required<ElementRef<HTMLElement>>('tabla');
  private readonly menu = viewChild.required(WikiPropiedadMenu);

  /** Anchos mientras se arrastra un borde. */
  private readonly anchosVivos = signal<Record<string, number> | null>(null);
  protected readonly colArrastrada = signal<string | null>(null);
  protected readonly marcadorCol = signal<number | null>(null);
  private col: ArrastreCol | null = null;
  private raf = 0;

  protected readonly icono = iconoTipo;
  protected readonly valor = valorDe;
  protected readonly muchas = computed(() => this.ctx.filas().length > MUCHAS_FILAS);
  private readonly anchos = computed(() => this.anchosVivos() ?? this.ctx.config().anchos ?? {});
  protected readonly anchoTotal = computed(
    () => this.ctx.columnas().reduce((s, p) => s + this.ancho(p), 0) + (this.ctx.editable() ? 36 : 0),
  );
  protected readonly orden = computed(() => new Map((this.ctx.config().orden ?? []).map((o) => [o.propiedadId, o.dir])));

  ancho(p: WikiPropiedad): number {
    return this.anchos()[p.id] ?? (p.tipo === 'titulo' ? ANCHO_TITULO : ANCHO_DEFECTO);
  }

  ngOnDestroy(): void {
    this.terminarCol(false);
  }

  protected guardar(f: WikiFila, p: WikiPropiedad, v: WikiValor): void {
    this.ctx.guardarValor(f, p, v);
  }

  protected alEditar(empieza: boolean, filaId: string): void {
    if (empieza && this.ctx.enfocar() === filaId) this.ctx.enfocar.set(null);
  }

  protected abrirMenu(p: WikiPropiedad, e: MouseEvent): void {
    this.menu().abrir(p, (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-col]')!);
  }

  /** «+» en la cabecera: propiedad de texto al final; abre su menú para nombrarla. */
  protected async nuevaPropiedad(): Promise<void> {
    const ctx = this.ctx;
    const p = await ctx.bases.crearPropiedad(ctx.baseId(), { nombre: nombreLibre(ctx.propiedades()), tipo: 'texto' });
    if (!p) return;
    const visibles = ctx.config().visibles;
    if (visibles) ctx.cambiarConfig({ visibles: [...visibles, p.id] });
    afterNextRender(
      () => {
        const th = this.tabla().nativeElement.querySelector<HTMLElement>(`[data-col="${p.id}"]`);
        if (th) this.menu().abrir(p, th);
      },
      { injector: this.injector },
    );
  }

  // ── Anchos ──

  protected redimensionar(e: PointerEvent, p: WikiPropiedad): void {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const asa = e.currentTarget as HTMLElement;
    const id = e.pointerId;
    const x0 = e.clientX;
    const w0 = this.ancho(p);
    const inicial = { ...(this.ctx.config().anchos ?? {}) };
    asa.setPointerCapture(id);
    const mover = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      this.anchosVivos.set({ ...inicial, [p.id]: Math.round(Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, w0 + ev.clientX - x0))) });
    };
    const fin = (guardar: boolean) => {
      asa.removeEventListener('pointermove', mover);
      asa.removeEventListener('pointerup', soltar);
      asa.removeEventListener('pointercancel', cancelar);
      document.removeEventListener('keydown', tecla, true);
      if (asa.hasPointerCapture(id)) asa.releasePointerCapture(id);
      const vivos = this.anchosVivos();
      if (guardar && vivos && vivos[p.id] !== w0) this.ctx.cambiarConfig({ anchos: vivos });
      this.anchosVivos.set(null);
    };
    const soltar = (ev: PointerEvent) => ev.pointerId === id && fin(true);
    const cancelar = () => fin(false);
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      fin(false);
    };
    asa.addEventListener('pointermove', mover);
    asa.addEventListener('pointerup', soltar);
    asa.addEventListener('pointercancel', cancelar);
    document.addEventListener('keydown', tecla, true);
  }

  /** Alternativa de teclado al arrastre del borde. */
  protected teclaAsa(e: KeyboardEvent, p: WikiPropiedad): void {
    const paso = e.shiftKey ? 50 : 10;
    const delta = e.key === 'ArrowLeft' ? -paso : e.key === 'ArrowRight' ? paso : 0;
    if (!delta) return;
    e.preventDefault();
    const w = Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, this.ancho(p) + delta));
    this.ctx.cambiarConfig({ anchos: { ...(this.ctx.config().anchos ?? {}), [p.id]: w } });
  }

  // ── Reordenar columnas (puntero; con teclado, «Mover a la izquierda/derecha» del menú) ──

  protected empezarCol(e: PointerEvent, p: WikiPropiedad): void {
    if (!this.ctx.editable() || p.tipo === 'titulo' || e.button !== 0 || this.col) return;
    if ((e.target as HTMLElement).closest('.th-asa')) return;
    this.col = { p, pointerId: e.pointerId, x0: e.clientX, x: e.clientX, el: e.currentTarget as HTMLElement, activo: false, destino: -1 };
    document.addEventListener('pointermove', this.moverCol);
    document.addEventListener('pointerup', this.soltarCol);
    document.addEventListener('pointercancel', this.cancelarCol);
    document.addEventListener('keydown', this.teclaCol, true);
  }

  private readonly moverCol = (e: PointerEvent): void => {
    const c = this.col;
    if (!c || e.pointerId !== c.pointerId) return;
    if (!c.activo) {
      if (Math.abs(e.clientX - c.x0) < UMBRAL) return;
      c.activo = true;
      c.el.setPointerCapture(e.pointerId);
      this.colArrastrada.set(c.p.id);
      document.documentElement.classList.add('wiki-arrastrando');
      this.bucleScroll();
    }
    c.x = e.clientX;
    this.calcularCol();
  };

  private readonly soltarCol = (e: PointerEvent): void => {
    const c = this.col;
    if (!c || e.pointerId !== c.pointerId) return;
    if (c.activo) {
      // El clic que sigue al arrastre no abre el menú.
      const parar = (ev: Event) => ev.stopPropagation();
      window.addEventListener('click', parar, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', parar, { capture: true }), 0);
    }
    this.terminarCol(c.activo);
  };

  private readonly cancelarCol = (): void => this.terminarCol(false);

  private readonly teclaCol = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !this.col) return;
    e.stopPropagation();
    this.terminarCol(false);
  };

  private idsSinTitulo(): string[] {
    return this.ctx.columnas().filter((p) => p.tipo !== 'titulo').map((p) => p.id);
  }

  private calcularCol(): void {
    const c = this.col;
    if (!c) return;
    const tabla = this.tabla().nativeElement;
    const ids = this.idsSinTitulo().filter((id) => id !== c.p.id);
    const rects = ids.map((id) => tabla.querySelector<HTMLElement>(`[data-col="${id}"]`)!.getBoundingClientRect());
    let destino = rects.filter((r) => (r.left + r.right) / 2 < c.x).length;
    destino = Math.min(destino, ids.length);
    c.destino = destino;
    const caja = tabla.getBoundingClientRect();
    const titulo = tabla.querySelector<HTMLElement>('[data-titulo]')!.getBoundingClientRect();
    const x = destino < rects.length ? rects[destino].left : (rects.at(-1)?.right ?? titulo.right);
    this.marcadorCol.set(Math.max(titulo.right, x) - caja.left);
  }

  private terminarCol(aplicar: boolean): void {
    const c = this.col;
    cancelAnimationFrame(this.raf);
    document.removeEventListener('pointermove', this.moverCol);
    document.removeEventListener('pointerup', this.soltarCol);
    document.removeEventListener('pointercancel', this.cancelarCol);
    document.removeEventListener('keydown', this.teclaCol, true);
    document.documentElement.classList.remove('wiki-arrastrando');
    this.col = null;
    this.colArrastrada.set(null);
    this.marcadorCol.set(null);
    if (!c) return;
    if (c.el.hasPointerCapture(c.pointerId)) c.el.releasePointerCapture(c.pointerId);
    if (!aplicar || c.destino < 0) return;
    const actuales = this.idsSinTitulo();
    const ids = actuales.filter((id) => id !== c.p.id);
    ids.splice(c.destino, 0, c.p.id);
    if (ids.join() !== actuales.join()) this.ctx.cambiarConfig({ visibles: ids });
  }

  /** Desplaza la tabla en horizontal si el puntero está cerca de un borde. */
  private bucleScroll(): void {
    let previo = performance.now();
    const paso = (t: number) => {
      const c = this.col;
      if (!c?.activo) return;
      const dt = Math.min(50, t - previo);
      previo = t;
      const s = this.scroll().nativeElement;
      const r = s.getBoundingClientRect();
      const izq = r.left + ZONA_SCROLL - c.x;
      const der = c.x - (r.right - ZONA_SCROLL);
      const v = izq > 0 ? -izq : der > 0 ? der : 0;
      if (v) {
        s.scrollLeft += (Math.min(Math.abs(v), 80) * Math.sign(v) * dt) / 40;
        this.calcularCol();
      }
      this.raf = requestAnimationFrame(paso);
    };
    this.raf = requestAnimationFrame(paso);
  }
}
