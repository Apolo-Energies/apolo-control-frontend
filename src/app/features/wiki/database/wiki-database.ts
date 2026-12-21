import {
  ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';

import { ConfirmService } from '../../../core/services/confirm.service';
import { ActionsMenu, ActionsMenuItem } from '../../../shared/components/actions-menu/actions-menu';
import { Icon } from '../../../shared/icons/icon';
import { WikiVista } from '../data/wiki.models';
import { WikiIconoVista } from '../page/wiki-icono';
import { WikiAutofocus } from '../wiki-autofocus.directive';
import { abrirAnclado, anclar, enfocarPrimero } from '../popover';
import { WikiBarraVista } from './barra-vista';
import { WikiBoardView } from './board-view';
import { WikiRowPeek } from './row-peek';
import { WikiTableView } from './table-view';
import { VistaCtx } from './vista-ctx';
import { propiedadAgrupacion } from './vista-motor';
import { SIN_TITULO } from '../data/texto';

let seq = 0;

/** Base de datos de la Wiki: título, pestañas de vistas, barra y vista tabla o tablero, con panel de fila. */
@Component({
  selector: 'wiki-database',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, Icon, WikiAutofocus, WikiBarraVista, WikiBoardView, WikiIconoVista, WikiRowPeek, WikiTableView],
  providers: [VistaCtx],
  templateUrl: './wiki-database.html',
  styleUrl: './wiki-database.css',
})
export class WikiDatabase {
  protected readonly sinTitulo = SIN_TITULO;
  readonly baseDatosId = input.required<string>();
  /** Vista inicial; null = la primera. */
  readonly vistaId = input<string | null>(null);
  /** true = bloque dentro del editor (título pequeño); false = a página completa. */
  readonly enLinea = input(false);

  protected readonly ctx = inject(VistaCtx);
  private readonly confirm = inject(ConfirmService);

  private readonly popNueva = viewChild<ElementRef<HTMLElement>>('popNueva');
  private btnNueva: HTMLElement | null = null;

  protected readonly panelId = `wiki-bd-panel-${++seq}`;
  protected readonly renombrando = signal<string | null>(null);
  protected readonly cargando = computed(() => !this.ctx.base() && !this.ctx.bases.conError(this.baseDatosId()));
  protected readonly error = computed(() => !this.ctx.base() && this.ctx.bases.conError(this.baseDatosId()));

  protected readonly menuVista = computed<ActionsMenuItem[]>(() => {
    const v = this.ctx.vista();
    if (!v) return [];
    return [
      { label: 'Renombrar', icon: 'edit', action: () => this.renombrando.set(v.id) },
      { label: 'Duplicar', icon: 'copy', action: () => void this.duplicar(v) },
      {
        label: 'Borrar vista', icon: 'trash', danger: true, separatorBefore: true,
        disabled: this.ctx.vistas().length < 2, action: () => void this.borrarVista(v),
      },
    ];
  });

  constructor() {
    effect(() => {
      const id = this.baseDatosId();
      untracked(() => {
        this.ctx.baseId.set(id);
        this.ctx.abierta.set(null);
        void this.ctx.bases.cargar(id);
      });
    });
    effect(() => {
      const v = this.vistaId();
      untracked(() => this.ctx.vistaElegida.set(v));
    });
  }

  protected reintentar(): void {
    void this.ctx.bases.cargar(this.baseDatosId(), true);
  }

  protected elegir(v: WikiVista): void {
    this.ctx.vistaElegida.set(v.id);
  }

  protected guardarTitulo(valor: string): void {
    const b = this.ctx.base();
    const titulo = valor.trim();
    if (!b || !this.ctx.editable() || titulo === b.titulo) return;
    void this.ctx.bases.guardarBase(b.id, { titulo });
  }

  protected teclaTitulo(e: KeyboardEvent, el: HTMLInputElement): void {
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      if (e.key === 'Escape') el.value = this.ctx.base()?.titulo ?? '';
      el.blur();
    }
  }

  protected confirmarNombre(v: WikiVista, valor: string): void {
    if (this.renombrando() !== v.id) return;
    this.renombrando.set(null);
    const nombre = valor.trim();
    if (nombre && nombre !== v.nombre) this.ctx.bases.guardarVista(this.ctx.baseId(), v.id, { nombre });
  }

  protected teclaNombre(e: KeyboardEvent, v: WikiVista, el: HTMLInputElement): void {
    e.stopPropagation();
    if (e.key === 'Enter') this.confirmarNombre(v, el.value);
    else if (e.key === 'Escape') this.renombrando.set(null);
  }

  // ── Vistas ──

  protected abrirNueva(e: MouseEvent): void {
    const pop = this.popNueva()?.nativeElement;
    if (!pop) return;
    this.btnNueva = e.currentTarget as HTMLElement;
    abrirAnclado(pop, this.btnNueva);
  }

  protected alCambiarNueva(e: Event): void {
    const pop = e.target as HTMLElement;
    if ((e as ToggleEvent).newState === 'open') {
      if (this.btnNueva) anclar(pop, this.btnNueva);
      enfocarPrimero(pop);
    } else if (document.activeElement === document.body) {
      this.btnNueva?.focus();
    }
  }

  protected async nuevaVista(tipo: WikiVista['tipo']): Promise<void> {
    this.popNueva()?.nativeElement.hidePopover();
    const agrupar = propiedadAgrupacion(this.ctx.propiedades(), null);
    const v = await this.ctx.bases.crearVista(this.ctx.baseId(), {
      nombre: tipo === 'tablero' ? 'Tablero' : 'Tabla',
      tipo,
      config: tipo === 'tablero' ? { agruparPor: agrupar?.id ?? null } : {},
      despuesDe: this.ctx.vistas().at(-1)?.id ?? null,
    });
    if (v) this.ctx.vistaElegida.set(v.id);
  }

  private async duplicar(v: WikiVista): Promise<void> {
    const copia = await this.ctx.bases.crearVista(this.ctx.baseId(), {
      nombre: `${v.nombre} (copia)`,
      tipo: v.tipo,
      config: structuredClone(this.ctx.config()),
      despuesDe: v.id,
    });
    if (copia) this.ctx.vistaElegida.set(copia.id);
  }

  private async borrarVista(v: WikiVista): Promise<void> {
    const ok = await this.confirm.ask({
      header: 'Borrar vista',
      message: `¿Borrar la vista «${v.nombre}»? Las filas no se borran.`,
      acceptLabel: 'Borrar',
      variant: 'danger',
    });
    if (!ok) return;
    if (await this.ctx.bases.borrarVista(this.ctx.baseId(), v.id)) this.ctx.vistaElegida.set(null);
  }
}
