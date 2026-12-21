import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';

import { ConfirmService } from '../../../core/services/confirm.service';
import { Icon } from '../../../shared/icons/icon';
import { WikiColor, WikiOpcion, WikiPropiedad, WikiPropiedadConfig, WikiTipoPropiedad } from '../data/wiki.models';
import { abrirAnclado, anclar, enfocarPrimero } from '../popover';
import {
  COLORES, GRUPOS_ESTADO, TIPOS_ELEGIBLES, colorAlAzar, configParaTipo, conOpcion, conOpciones, fondoColor, iconoTipo,
  nombreLibre, nombreTipo, operadoresDe,
} from './propiedad-tipos';
import { VistaCtx } from './vista-ctx';

type Panel = 'principal' | 'tipos' | 'opciones';

/** Menú de cabecera de una propiedad: renombrar, tipo, opciones, ordenar, filtrar, ocultar, insertar, borrar. */
@Component({
  selector: 'wiki-propiedad-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './propiedad-menu.html',
  styleUrl: './propiedad-menu.css',
  host: { class: 'contents' },
})
export class WikiPropiedadMenu {
  protected readonly ctx = inject(VistaCtx);
  private readonly confirm = inject(ConfirmService);

  private readonly pop = viewChild.required<ElementRef<HTMLElement>>('pop');
  private ancla: HTMLElement | null = null;

  protected readonly propId = signal<string | null>(null);
  protected readonly panel = signal<Panel>('principal');
  protected readonly prop = computed(() => this.ctx.propiedades().find((p) => p.id === this.propId()) ?? null);
  protected readonly admin = this.ctx.editable;
  protected readonly tipos = TIPOS_ELEGIBLES;
  protected readonly colores = COLORES;
  protected readonly icono = iconoTipo;
  protected readonly nombreTipo = nombreTipo;
  protected readonly conOpciones = conOpciones;
  protected readonly color = fondoColor;

  /** Índice de la columna (sin el título) para mover e insertar. */
  protected readonly indice = computed(() => this.columnasSinTitulo().indexOf(this.propId() ?? ''));
  protected readonly numColumnas = computed(() => this.columnasSinTitulo().length);
  private readonly columnasSinTitulo = computed(() => this.ctx.columnas().filter((p) => p.tipo !== 'titulo').map((p) => p.id));

  abrir(p: WikiPropiedad, ancla: HTMLElement): void {
    this.propId.set(p.id);
    this.panel.set('principal');
    this.ancla = ancla;
    abrirAnclado(this.pop().nativeElement, ancla);
  }

  protected alCambiar(e: Event): void {
    if ((e as ToggleEvent).newState === 'open') {
      if (this.ancla) anclar(this.pop().nativeElement, this.ancla);
      enfocarPrimero(this.pop().nativeElement);
    } else {
      this.propId.set(null);
      if (document.activeElement === document.body) this.ancla?.focus();
    }
  }

  private cerrar(): void {
    this.pop().nativeElement.hidePopover();
  }

  protected irA(panel: Panel): void {
    this.panel.set(panel);
    queueMicrotask(() => setTimeout(() => enfocarPrimero(this.pop().nativeElement)));
  }

  /** Inicio y Fin en el menú (las flechas las lleva focusgroup). */
  protected teclaMenu(e: KeyboardEvent): void {
    if (e.key !== 'Home' && e.key !== 'End') return;
    const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(':scope > button:not(:disabled)')];
    e.preventDefault();
    (e.key === 'Home' ? items[0] : items.at(-1))?.focus();
  }

  // ── Datos de la propiedad (admin) ──

  protected renombrar(valor: string): void {
    const p = this.prop();
    const nombre = valor.trim();
    if (!p || !nombre || nombre === p.nombre) return;
    void this.ctx.bases.guardarPropiedad(this.ctx.baseId(), p.id, { nombre });
  }

  protected teclaNombre(e: KeyboardEvent, el: HTMLInputElement): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      this.renombrar(el.value);
      this.cerrar();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.pop().nativeElement.querySelector<HTMLElement>('.menu > button')?.focus();
    }
  }

  protected cambiarTipo(tipo: WikiTipoPropiedad): void {
    const p = this.prop();
    if (!p || p.tipo === tipo) {
      this.irA('principal');
      return;
    }
    const config = configParaTipo(tipo, p.config);
    void this.ctx.bases.guardarPropiedad(this.ctx.baseId(), p.id, config ? { tipo, config } : { tipo });
    this.cerrar();
  }

  protected cambiarFormato(formato: string): void {
    const p = this.prop();
    if (p) this.guardarConfig({ ...p.config, formato: formato as WikiPropiedadConfig['formato'] });
  }

  // ── Opciones ──

  protected opciones(): WikiOpcion[] {
    return this.prop()?.config?.opciones ?? [];
  }

  protected renombrarOpcion(o: WikiOpcion, nombre: string): void {
    const n = nombre.trim();
    if (!n || n === o.nombre) return;
    this.ponerOpciones(this.opciones().map((x) => (x.id === o.id ? { ...x, nombre: n } : x)));
  }

  protected colorOpcion(o: WikiOpcion, color: string): void {
    this.ponerOpciones(this.opciones().map((x) => (x.id === o.id ? { ...x, color: color as WikiColor } : x)));
  }

  protected moverOpcion(i: number, delta: number): void {
    const ops = [...this.opciones()];
    const j = i + delta;
    if (j < 0 || j >= ops.length) return;
    [ops[i], ops[j]] = [ops[j], ops[i]];
    this.ponerOpciones(ops);
  }

  protected async borrarOpcion(o: WikiOpcion): Promise<void> {
    const ok = await this.confirm.ask({
      header: 'Borrar opción',
      message: `¿Borrar la opción «${o.nombre}»? Las filas que la tengan se quedarán sin ella.`,
      acceptLabel: 'Borrar',
      variant: 'danger',
    });
    if (ok) this.ponerOpciones(this.opciones().filter((x) => x.id !== o.id));
  }

  protected anadirOpcion(el: HTMLInputElement): void {
    const nombre = el.value.trim();
    if (!nombre) return;
    el.value = '';
    const p = this.prop();
    if (!p) return;
    this.guardarConfig(conOpcion(p, { id: crypto.randomUUID(), nombre, color: colorAlAzar() }));
  }

  private ponerOpciones(opciones: WikiOpcion[]): void {
    const p = this.prop();
    if (!p) return;
    const config: WikiPropiedadConfig = { ...p.config, opciones };
    const g = p.config?.grupos;
    if (g) {
      const ids = new Set(opciones.map((o) => o.id));
      const limpiar = (l?: string[]) => (l ?? []).filter((id) => ids.has(id));
      config.grupos = Object.fromEntries(GRUPOS_ESTADO.map(({ clave }) => [clave, limpiar(g[clave])]));
    }
    this.guardarConfig(config);
  }

  private guardarConfig(config: WikiPropiedadConfig): void {
    const p = this.prop();
    if (p) void this.ctx.bases.guardarPropiedad(this.ctx.baseId(), p.id, { config });
  }

  // ── Vista ──

  protected ordenar(dir: 'asc' | 'desc'): void {
    const p = this.prop();
    if (!p) return;
    this.ctx.cambiarConfig({ orden: [{ propiedadId: p.id, dir }] });
    this.cerrar();
  }

  protected filtrar(): void {
    const p = this.prop();
    if (!p) return;
    const filtros = [...(this.ctx.config().filtros ?? []), { propiedadId: p.id, operador: operadoresDe(p.tipo)[0] }];
    this.ctx.cambiarConfig({ filtros });
    this.cerrar();
    this.ctx.pedirFiltros.update((n) => n + 1);
  }

  protected ocultar(): void {
    const id = this.propId();
    this.ctx.cambiarConfig({ visibles: this.columnasSinTitulo().filter((x) => x !== id) });
    this.cerrar();
  }

  protected mover(delta: number): void {
    const ids = [...this.columnasSinTitulo()];
    const i = this.indice();
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    this.ctx.cambiarConfig({ visibles: ids });
  }

  protected async insertar(lado: 'izquierda' | 'derecha'): Promise<void> {
    const p = this.prop();
    if (!p) return;
    this.cerrar();
    const nombre = nombreLibre(this.ctx.propiedades());
    const nueva = await this.ctx.bases.crearPropiedad(this.ctx.baseId(), {
      nombre,
      tipo: 'texto',
      ...(lado === 'izquierda' && p.tipo !== 'titulo' ? { antesDe: p.id } : { despuesDe: p.id }),
    });
    if (!nueva || this.ctx.config().visibles === undefined) return;
    const ids = [...this.columnasSinTitulo()];
    const i = p.tipo === 'titulo' ? 0 : ids.indexOf(p.id) + (lado === 'derecha' ? 1 : 0);
    ids.splice(Math.max(0, i), 0, nueva.id);
    this.ctx.cambiarConfig({ visibles: ids });
  }

  protected async borrar(): Promise<void> {
    const p = this.prop();
    if (!p) return;
    this.cerrar();
    const ok = await this.confirm.ask({
      header: 'Borrar propiedad',
      message: `¿Borrar la propiedad «${p.nombre}»? Se perderán sus valores en todas las filas.`,
      acceptLabel: 'Borrar',
      variant: 'danger',
    });
    if (ok) await this.ctx.bases.borrarPropiedad(this.ctx.baseId(), p.id);
  }
}
