import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';

import { ActionsMenu, ActionsMenuItem } from '../../../shared/components/actions-menu/actions-menu';
import { Icon } from '../../../shared/icons/icon';
import { WikiAcciones } from '../data/wiki-acciones';
import { WikiFila, WikiPropiedad } from '../data/wiki.models';
import { WikiIconoVista } from '../page/wiki-icono';
import { BoardDrag, DestinoTarjeta } from './board-drag';
import { WikiCelda } from './cells/celda';
import { WikiCeldaVista } from './cells/celda-vista';
import { WikiPastilla } from './cells/pastilla';
import { fondoColor } from './propiedad-tipos';
import { VistaCtx } from './vista-ctx';
import { WikiGrupo, agrupar, estaVacio, opcionDe, propiedadAgrupacion, valorDe } from './vista-motor';
import { SIN_TITULO } from '../data/texto';

/** Vista Tablero: columnas por opción de `agruparPor`, tarjetas arrastrables y «+ Nueva» por columna. */
@Component({
  selector: 'wiki-board-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, Icon, WikiCelda, WikiCeldaVista, WikiIconoVista, WikiPastilla],
  templateUrl: './board-view.html',
  styleUrl: './board-view.css',
})
export class WikiBoardView implements OnDestroy {
  protected readonly sinTitulo = SIN_TITULO;
  protected readonly ctx = inject(VistaCtx);
  private readonly acciones = inject(WikiAcciones);

  protected readonly drag = new BoardDrag((filaId, destino) => this.soltar(filaId, destino));
  /** Tarjeta con el título en edición. */
  protected readonly editando = signal<string | null>(null);

  protected readonly agrupacion = computed(() => propiedadAgrupacion(this.ctx.propiedades(), this.ctx.config().agruparPor));

  protected readonly grupos = computed<WikiGrupo[]>(() => {
    const p = this.agrupacion();
    return p ? agrupar(this.ctx.filas(), p, this.ctx.config().ocultarGruposVacios) : [];
  });

  protected readonly propsTarjeta = computed(() => this.ctx.columnas().filter((p) => p.tipo !== 'titulo' && p.id !== this.agrupacion()?.id));
  protected readonly propTitulo = computed(() => this.ctx.propiedades().find((p) => p.tipo === 'titulo') ?? null);

  protected readonly valor = valorDe;
  protected readonly vacio = (f: WikiFila, p: WikiPropiedad) => p.tipo !== 'casilla' && estaVacio(valorDe(f, p));
  protected readonly fondo = fondoColor;

  ngOnDestroy(): void {
    this.drag.destruir();
  }

  protected nombreGrupo(g: WikiGrupo): string {
    return g.opcion?.nombre ?? `Sin ${this.agrupacion()?.nombre ?? ''}`;
  }

  protected clave(g: WikiGrupo): string {
    return g.clave ?? '';
  }

  /** Marca de inserción en ese hueco de ese grupo. */
  protected marca(g: WikiGrupo, i: number): boolean {
    const d = this.drag.destino();
    return !!this.drag.arrastrando() && d?.grupo === this.clave(g) && d.indice === i;
  }

  /** Índice de la tarjeta entre las del grupo sin contar la arrastrada. */
  protected indiceVisible(g: WikiGrupo, i: number): number {
    const arr = this.drag.arrastrando();
    const pos = arr ? g.filas.findIndex((f) => f.id === arr) : -1;
    return pos >= 0 && i > pos ? i - 1 : i;
  }

  /** Tarjetas del grupo sin contar la arrastrada. */
  protected cuantas(g: WikiGrupo): number {
    const arr = this.drag.arrastrando();
    return arr && g.filas.some((f) => f.id === arr) ? g.filas.length - 1 : g.filas.length;
  }

  protected nueva(g: WikiGrupo): void {
    const p = this.agrupacion();
    void this.ctx.nuevaFila(p && g.clave ? { [p.id]: g.clave } : {});
  }

  protected abrir(f: WikiFila): void {
    if (this.editando() !== f.id) this.ctx.abierta.set(f.id);
  }

  protected alEditar(empieza: boolean, f: WikiFila): void {
    if (empieza) {
      this.editando.set(f.id);
      if (this.ctx.enfocar() === f.id) this.ctx.enfocar.set(null);
    } else if (this.editando() === f.id) {
      this.editando.set(null);
    }
  }

  /** Menú «⋯» de la tarjeta: abrir, mover a otro grupo (alternativa al arrastre) y borrar. */
  protected menu(f: WikiFila, actual: WikiGrupo): ActionsMenuItem[] {
    const items: ActionsMenuItem[] = [
      { label: 'Abrir', icon: 'maximize', action: () => this.ctx.abierta.set(f.id) },
      { label: 'Abrir como página', icon: 'arrow-up-right', action: () => this.ctx.abrirPagina(f.id) },
      { label: 'Copiar enlace', icon: 'link', action: () => void this.acciones.copiarEnlace(f.id) },
    ];
    if (!this.ctx.editable()) return items;
    items.push({ label: 'Editar título', icon: 'edit', action: () => this.editando.set(f.id) });
    this.grupos()
      .filter((g) => g !== actual)
      .forEach((g, i) =>
        items.push({
          label: `Mover a «${this.nombreGrupo(g)}»`,
          icon: 'corner-up-right',
          separatorBefore: i === 0,
          action: () => this.cambiarGrupo(f, g.clave),
        }),
      );
    items.push({ label: 'Borrar', icon: 'trash', danger: true, separatorBefore: true, action: () => void this.borrar(f) });
    return items;
  }

  protected empezar(e: PointerEvent, f: WikiFila): void {
    if (!this.ctx.editable() || this.editando() === f.id) return;
    this.drag.empezar(e, f.id, f.titulo || SIN_TITULO);
  }

  private cambiarGrupo(f: WikiFila, clave: string | null): void {
    const p = this.agrupacion();
    if (p) this.ctx.guardarValor(f, p, clave);
  }

  private soltar(filaId: string, d: DestinoTarjeta): void {
    const p = this.agrupacion();
    const fila = this.ctx.base()?.filas.find((f) => f.id === filaId);
    const g = this.grupos().find((x) => this.clave(x) === d.grupo);
    if (!p || !fila || !g) return;
    const valorActual = valorDe(fila, p);
    const claveActual = estaVacio(valorActual) ? null : (opcionDe(p, valorActual)?.id ?? (valorActual as string));
    if (claveActual !== g.clave) this.cambiarGrupo(fila, g.clave);
    // Con orden en la vista no hay orden manual (como Notion).
    if (this.ctx.config().orden?.length) return;
    const resto = g.filas.filter((f) => f.id !== filaId);
    const antes = resto[d.indice]?.id ?? null;
    const despues = antes ? null : (resto[d.indice - 1]?.id ?? null);
    const pos = g.filas.findIndex((f) => f.id === filaId);
    const mismoSitio = claveActual === g.clave && pos === d.indice;
    if (!mismoSitio && (antes || despues)) void this.ctx.bases.moverFila(this.ctx.baseId(), filaId, antes, despues);
  }

  private async borrar(f: WikiFila): Promise<void> {
    await this.ctx.bases.confirmarBorrarFila(this.ctx.baseId(), f);
  }
}
