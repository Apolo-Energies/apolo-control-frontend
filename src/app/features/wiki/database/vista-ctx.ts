import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { WikiStore } from '../data/wiki-store';
import { WikiFila, WikiPropiedad, WikiValor, WikiVista, WikiVistaConfig } from '../data/wiki.models';
import { WikiBases } from './wiki-bases';
import { columnasVisibles, filtrar, ordenar, porPosicion, valoresDeFiltros } from './vista-motor';

/** Estado de una base de datos abierta (una instancia por `wiki-database`). */
@Injectable()
export class VistaCtx {
  readonly bases = inject(WikiBases);
  private readonly store = inject(WikiStore);
  private readonly router = inject(Router);

  readonly baseId = signal('');
  readonly vistaElegida = signal<string | null>(null);
  /** Filtros, orden y anchos de quien no es admin: no se guardan (FR-034). */
  private readonly temporal = signal<Readonly<Record<string, WikiVistaConfig>>>({});

  readonly editable = this.store.esAdmin;
  readonly base = computed(() => this.bases.base(this.baseId()) ?? null);
  readonly propiedades = computed(() => porPosicion(this.base()?.propiedades ?? []));
  readonly vistas = computed(() => porPosicion(this.base()?.vistas ?? []));
  readonly vista = computed<WikiVista | null>(() => {
    const vs = this.vistas();
    return vs.find((v) => v.id === this.vistaElegida()) ?? vs[0] ?? null;
  });
  readonly config = computed<WikiVistaConfig>(() => {
    const v = this.vista();
    return v ? (this.temporal()[v.id] ?? v.config ?? {}) : {};
  });
  readonly columnas = computed(() => columnasVisibles(this.propiedades(), this.config().visibles));
  readonly filas = computed(() => {
    const b = this.base();
    if (!b) return [];
    const c = this.config();
    return ordenar(filtrar(b.filas, c.filtros, this.propiedades(), this.store.emailUsuario()), c.orden, this.propiedades());
  });

  /** Fila abierta en el panel lateral. */
  readonly abierta = signal<string | null>(null);
  /** Fila recién creada cuyo título toma el foco. */
  readonly enfocar = signal<string | null>(null);
  /** Pide abrir el popover de filtros (lo atiende la barra). */
  readonly pedirFiltros = signal(0);

  /** Cambia la config de la vista: la guarda si es admin; si no, solo en esta sesión. */
  cambiarConfig(cambios: Partial<WikiVistaConfig>): void {
    const v = this.vista();
    if (!v) return;
    const nueva = { ...this.config(), ...cambios };
    if (this.editable()) this.bases.guardarVista(this.baseId(), v.id, { config: nueva });
    else this.temporal.update((t) => ({ ...t, [v.id]: nueva }));
  }

  guardarValor(fila: WikiFila, p: WikiPropiedad, valor: WikiValor): void {
    if (!this.editable()) return;
    if (p.tipo === 'titulo') void this.bases.guardarFila(this.baseId(), fila.id, { titulo: typeof valor === 'string' ? valor : '' });
    else void this.bases.guardarFila(this.baseId(), fila.id, { propiedades: { [p.id]: valor } });
  }

  /** Nueva fila al final con los valores de los filtros activos; la abre o enfoca su título. */
  async nuevaFila(valores: Record<string, WikiValor> = {}, abrir = false): Promise<void> {
    const b = this.base();
    if (!b || !this.editable()) return;
    const propiedades = { ...valoresDeFiltros(this.config().filtros, this.propiedades()), ...valores };
    const id = await this.bases.crearFila(b.id, { propiedades, despuesDe: b.filas.at(-1)?.id ?? null });
    if (!id) return;
    if (abrir) this.abierta.set(id);
    else this.enfocar.set(id);
  }

  abrirPagina(id: string): void {
    this.abierta.set(null);
    void this.router.navigate(['/wiki', id]);
  }
}
