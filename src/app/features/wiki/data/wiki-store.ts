import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { WikiApiService } from './wiki-api.service';
import type { ActionsMenuItem } from '../../../shared/components/actions-menu/actions-menu';
import { WikiIcono, WikiMiga, WikiNodoArbol } from './wiki.models';

const CLAVE_EXPANDIDOS = 'wiki.expandidos';
const CLAVE_RECIENTES = 'wiki.recientes';
const MAX_RECIENTES = 10;

export type EstadoGuardado = 'nada' | 'pendiente' | 'guardando' | 'guardado' | 'error' | 'conflicto';

export interface WikiReciente {
  id: string;
  titulo: string;
  icono: WikiIcono | null;
}

function leer<T>(clave: string, defecto: T): T {
  try {
    const v = localStorage.getItem(clave);
    return v ? (JSON.parse(v) as T) : defecto;
  } catch {
    return defecto;
  }
}

/** Estado compartido de la Wiki: árbol, nodos desplegados, recientes y permisos. */
@Injectable({ providedIn: 'root' })
export class WikiStore {
  private readonly api = inject(WikiApiService);
  private readonly auth = inject(AuthService);

  readonly arbol = signal<WikiNodoArbol[]>([]);
  readonly cargado = signal(false);
  readonly expandidos = signal<ReadonlySet<string>>(new Set(leer<string[]>(CLAVE_EXPANDIDOS, [])));
  readonly recientes = signal<WikiReciente[]>(leer<WikiReciente[]>(CLAVE_RECIENTES, []));
  readonly esAdmin = computed(() => this.auth.hasRole('admin'));
  readonly emailUsuario = computed(() => this.auth.user()?.email ?? null);

  /** Página abierta (para resaltar en la barra lateral). */
  readonly actual = signal<string | null>(null);
  /** Topbar: migas, estado del autoguardado y acciones «⋯» de la página abierta. */
  readonly migas = signal<WikiMiga[]>([]);
  readonly guardado = signal<EstadoGuardado>('nada');
  readonly accionesPagina = signal<ActionsMenuItem[]>([]);
  /** Abre el buscador (lo registra el shell). */
  readonly abrirBuscador = signal<(() => void) | null>(null);

  private readonly porPadre = computed(() => {
    const mapa = new Map<string | null, WikiNodoArbol[]>();
    for (const n of this.arbol()) {
      const lista = mapa.get(n.padreId) ?? [];
      lista.push(n);
      mapa.set(n.padreId, lista);
    }
    for (const lista of mapa.values()) lista.sort((a, b) => (a.posicion < b.posicion ? -1 : a.posicion > b.posicion ? 1 : 0));
    return mapa;
  });

  private readonly porId = computed(() => new Map(this.arbol().map((n) => [n.id, n])));

  readonly raices = computed(() => this.porPadre().get(null) ?? []);

  hijosDe(id: string | null): WikiNodoArbol[] {
    return this.porPadre().get(id) ?? [];
  }

  nodo(id: string): WikiNodoArbol | undefined {
    return this.porId().get(id);
  }

  /** Ids de los antecesores de una página, del más cercano a la raíz. */
  antecesores(id: string): string[] {
    const out: string[] = [];
    let n = this.nodo(id);
    while (n?.padreId) {
      out.push(n.padreId);
      n = this.nodo(n.padreId);
    }
    return out;
  }

  /** true si `posible` es `id` o cuelga de él. */
  esDescendiente(posible: string, id: string): boolean {
    return posible === id || this.antecesores(posible).includes(id);
  }

  async recargarArbol(): Promise<void> {
    this.arbol.set(await firstValueFrom(this.api.arbol()));
    this.cargado.set(true);
  }

  /** Actualiza título o icono en el árbol sin recargarlo. */
  parchearNodo(id: string, cambios: Partial<Pick<WikiNodoArbol, 'titulo' | 'icono'>>): void {
    this.arbol.update((a) => a.map((n) => (n.id === id ? { ...n, ...cambios } : n)));
    this.recientes.update((r) => r.map((x) => (x.id === id ? { ...x, ...cambios } : x)));
  }

  alternar(id: string, abrir?: boolean): void {
    this.expandidos.update((s) => {
      const nuevo = new Set(s);
      const abierto = abrir ?? !nuevo.has(id);
      if (abierto) nuevo.add(id);
      else nuevo.delete(id);
      localStorage.setItem(CLAVE_EXPANDIDOS, JSON.stringify([...nuevo]));
      return nuevo;
    });
  }

  /** Despliega todos los antecesores para que la página se vea en el árbol. */
  revelar(id: string): void {
    const faltan = this.antecesores(id).filter((a) => !this.expandidos().has(a));
    for (const a of faltan) this.alternar(a, true);
  }

  anotarReciente(r: WikiReciente): void {
    this.recientes.update((lista) => {
      const nueva = [r, ...lista.filter((x) => x.id !== r.id)].slice(0, MAX_RECIENTES);
      localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(nueva));
      return nueva;
    });
  }

  olvidarReciente(id: string): void {
    this.recientes.update((lista) => {
      const nueva = lista.filter((x) => x.id !== id);
      localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(nueva));
      return nueva;
    });
  }
}
