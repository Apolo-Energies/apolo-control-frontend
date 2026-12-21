import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';

import { Icon } from '../../../shared/icons/icon';
import { WikiFiltro, WikiOperador, WikiOrden, WikiPropiedad, WikiValor } from '../data/wiki.models';
import { abrirAnclado, anclar, enfocarPrimero } from '../popover';
import { OPERADORES, conOpciones, iconoTipo, operadoresDe } from './propiedad-tipos';
import { VistaCtx } from './vista-ctx';
import { operadorSinValor, opcionesOrdenadas, propiedadAgrupacion, tipoAgrupable } from './vista-motor';

type Pop = 'filtro' | 'orden' | 'propiedades' | 'agrupar';

/** Barra de la vista: Filtro, Ordenar, Propiedades, Agrupar (tablero) y «Nueva». */
@Component({
  selector: 'wiki-barra-vista',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './barra-vista.html',
  styleUrl: './barra-vista.css',
  host: { class: 'barra-vista' },
})
export class WikiBarraVista {
  protected readonly ctx = inject(VistaCtx);

  private readonly btnFiltro = viewChild.required<ElementRef<HTMLElement>>('btnFiltro');
  private readonly popFiltro = viewChild.required<ElementRef<HTMLElement>>('popFiltro');

  protected readonly abierto = signal<Pop | null>(null);
  private anclas = new Map<HTMLElement, HTMLElement>();

  protected readonly operadores = OPERADORES;
  protected readonly icono = iconoTipo;
  protected readonly sinValor = operadorSinValor;
  protected readonly conOpciones = conOpciones;
  protected readonly opciones = opcionesOrdenadas;
  protected readonly operadoresDe = operadoresDe;

  protected readonly filtros = computed(() => this.ctx.config().filtros ?? []);
  protected readonly orden = computed(() => this.ctx.config().orden ?? []);
  protected readonly esTablero = computed(() => this.ctx.vista()?.tipo === 'tablero');
  protected readonly agrupables = computed(() => this.ctx.propiedades().filter((p) => tipoAgrupable(p.tipo)));
  protected readonly agrupacion = computed(() => propiedadAgrupacion(this.ctx.propiedades(), this.ctx.config().agruparPor));
  /** Todas las propiedades menos el título: primero las visibles en su orden. */
  protected readonly listaPropiedades = computed(() => {
    const visibles = this.ctx.columnas().filter((p) => p.tipo !== 'titulo');
    const ids = new Set(visibles.map((p) => p.id));
    return [
      ...visibles.map((p) => ({ p, visible: true })),
      ...this.ctx.propiedades().filter((p) => p.tipo !== 'titulo' && !ids.has(p.id)).map((p) => ({ p, visible: false })),
    ];
  });

  constructor() {
    // «Filtrar» desde la cabecera de una propiedad.
    effect(() => {
      if (!this.ctx.pedirFiltros()) return;
      untracked(() => {
        const pop = this.popFiltro().nativeElement;
        this.anclas.set(pop, this.btnFiltro().nativeElement);
        abrirAnclado(pop, this.btnFiltro().nativeElement);
      });
    });
  }

  protected abrir(pop: HTMLElement, e: MouseEvent): void {
    const ancla = e.currentTarget as HTMLElement;
    this.anclas.set(pop, ancla);
    abrirAnclado(pop, ancla);
  }

  protected alCambiar(e: Event, cual: Pop): void {
    const pop = e.target as HTMLElement;
    if ((e as ToggleEvent).newState === 'open') {
      this.abierto.set(cual);
      const ancla = this.anclas.get(pop);
      if (ancla) anclar(pop, ancla);
      // Con filtros, el foco va a la última regla (la recién añadida).
      const reglas = pop.querySelectorAll<HTMLElement>('.regla');
      if (reglas.length) enfocarPrimero(reglas[reglas.length - 1]);
      else enfocarPrimero(pop);
    } else if (this.abierto() === cual) {
      this.abierto.set(null);
      if (document.activeElement === document.body) this.anclas.get(pop)?.focus();
    }
  }

  protected prop(id: string): WikiPropiedad | undefined {
    return this.ctx.propiedades().find((p) => p.id === id);
  }

  // ── Filtros ──

  protected anadirFiltro(): void {
    const p = this.ctx.propiedades()[0];
    if (!p) return;
    this.ctx.cambiarConfig({ filtros: [...this.filtros(), { propiedadId: p.id, operador: operadoresDe(p.tipo)[0] }] });
  }

  protected cambiarPropiedadFiltro(i: number, propiedadId: string): void {
    const p = this.prop(propiedadId);
    if (p) this.ponerFiltro(i, { propiedadId, operador: operadoresDe(p.tipo)[0] });
  }

  protected cambiarOperador(i: number, operador: string): void {
    const f = this.filtros()[i];
    this.ponerFiltro(i, { ...f, operador: operador as WikiOperador, ...(operadorSinValor(operador as WikiOperador) && { valor: undefined }) });
  }

  protected cambiarValor(i: number, valor: WikiValor): void {
    this.ponerFiltro(i, { ...this.filtros()[i], valor });
  }

  protected quitarFiltro(i: number): void {
    this.ctx.cambiarConfig({ filtros: this.filtros().filter((_, j) => j !== i) });
  }

  private ponerFiltro(i: number, f: WikiFiltro): void {
    this.ctx.cambiarConfig({ filtros: this.filtros().map((x, j) => (j === i ? f : x)) });
  }

  protected textoFiltro(f: WikiFiltro): string {
    const v = f.valor;
    return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  }

  // ── Orden ──

  protected anadirOrden(): void {
    const usadas = new Set(this.orden().map((o) => o.propiedadId));
    const p = this.ctx.propiedades().find((x) => !usadas.has(x.id));
    if (p) this.ctx.cambiarConfig({ orden: [...this.orden(), { propiedadId: p.id, dir: 'asc' }] });
  }

  protected ponerOrden(i: number, o: WikiOrden): void {
    this.ctx.cambiarConfig({ orden: this.orden().map((x, j) => (j === i ? o : x)) });
  }

  protected quitarOrden(i: number): void {
    this.ctx.cambiarConfig({ orden: this.orden().filter((_, j) => j !== i) });
  }

  protected moverOrden(i: number, delta: number): void {
    const o = [...this.orden()];
    const j = i + delta;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    this.ctx.cambiarConfig({ orden: o });
  }

  // ── Propiedades visibles ──

  protected alternarVisible(p: WikiPropiedad, visible: boolean): void {
    const ids = this.ctx.columnas().filter((x) => x.tipo !== 'titulo').map((x) => x.id);
    this.ctx.cambiarConfig({ visibles: visible ? [...ids.filter((id) => id !== p.id), p.id] : ids.filter((id) => id !== p.id) });
  }

  protected mostrarTodas(visible: boolean): void {
    this.ctx.cambiarConfig({ visibles: visible ? this.ctx.propiedades().filter((p) => p.tipo !== 'titulo').map((p) => p.id) : [] });
  }

  // ── Agrupar ──

  protected agruparPor(id: string): void {
    this.ctx.cambiarConfig({ agruparPor: id || null });
  }
}
