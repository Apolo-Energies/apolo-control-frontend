import {
  ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ActionsMenu } from '../../../shared/components/actions-menu/actions-menu';
import { Icon } from '../../../shared/icons/icon';
import { WikiAcciones } from '../data/wiki-acciones';
import { WikiApiService } from '../data/wiki-api.service';
import { WikiStore } from '../data/wiki-store';
import { WikiNodoArbol } from '../data/wiki.models';
import { WikiImportDialog } from '../import/wiki-import-dialog';
import { WikiIconoVista } from '../page/wiki-icono';
import { WikiMoveDialog } from './move-dialog';
import { WikiTrashPanel } from './trash-panel';
import { TreeDrag } from './tree-drag';
import { WikiAutofocus } from '../wiki-autofocus.directive';
import { SIN_TITULO } from '../data/texto';

const CLAVE_ANCHO = 'wiki.sidebar.ancho';
const CLAVE_PLEGADA = 'wiki.sidebar.plegada';
const ANCHO_MIN = 200;
const ANCHO_MAX = 480;

/** Barra lateral de la Wiki: árbol de páginas, búsqueda, papelera. */
@Component({
  selector: 'app-wiki-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, NgTemplateOutlet, Icon, ActionsMenu, WikiIconoVista, WikiMoveDialog, WikiTrashPanel,
    WikiImportDialog, WikiAutofocus,
  ],
  templateUrl: './wiki-sidebar.html',
  styleUrl: './wiki-sidebar.css',
  host: {
    '[class.plegada]': 'plegada()',
    '[style.--wiki-sidebar-w.px]': 'ancho()',
  },
})
export class WikiSidebar {
  protected readonly sinTitulo = SIN_TITULO;
  protected readonly store = inject(WikiStore);
  protected readonly acciones = inject(WikiAcciones);
  private readonly api = inject(WikiApiService);

  protected readonly ancho = signal(Number(localStorage.getItem(CLAVE_ANCHO)) || 240);
  protected readonly plegada = signal(localStorage.getItem(CLAVE_PLEGADA) === '1');
  protected readonly renombrando = signal<string | null>(null);

  private readonly arbolEl = viewChild<ElementRef<HTMLElement>>('arbol');
  protected readonly drag = new TreeDrag(this.store, this.acciones);

  protected readonly menusPorId = computed(() => {
    const m = new Map<string, ReturnType<WikiAcciones['menu']>>();
    const admin = this.store.esAdmin();
    for (const n of this.store.arbol()) {
      const renombrar = admin
        ? [{ label: 'Renombrar', icon: 'edit' as const, action: () => this.renombrando.set(n.id) }]
        : [];
      m.set(n.id, this.acciones.menu(n.id, renombrar));
    }
    return m;
  });

  protected hijos(id: string | null): WikiNodoArbol[] {
    return this.store.hijosDe(id);
  }

  protected abierto(id: string): boolean {
    return this.store.expandidos().has(id);
  }

  protected alternarPlegada(): void {
    this.plegada.update((v) => !v);
    localStorage.setItem(CLAVE_PLEGADA, this.plegada() ? '1' : '0');
  }

  protected async renombrar(n: WikiNodoArbol, valor: string): Promise<void> {
    this.renombrando.set(null);
    const titulo = valor.trim();
    if (titulo === n.titulo) return;
    // La página trae su versión; se guarda solo el título.
    const p = await firstValueFrom(this.api.pagina(n.id));
    await firstValueFrom(this.api.guardarPagina(n.id, { version: p.version, titulo }));
    this.store.parchearNodo(n.id, { titulo });
    if (this.store.actual() === n.id) {
      this.store.migas.update((m) => m.map((x) => (x.id === n.id ? { ...x, titulo } : x)));
    }
  }

  protected teclaRenombrar(e: KeyboardEvent, n: WikiNodoArbol): void {
    const input = e.target as HTMLInputElement;
    if (e.key === 'Enter') void this.renombrar(n, input.value);
    else if (e.key === 'Escape') this.renombrando.set(null);
  }

  /** Flechas arriba/abajo entre filas; derecha/izquierda despliegan o pliegan. */
  protected teclaFila(e: KeyboardEvent, n: WikiNodoArbol): void {
    const filas = [...(this.arbolEl()?.nativeElement.querySelectorAll<HTMLAnchorElement>('a.wiki-fila-enlace') ?? [])];
    const i = filas.indexOf(e.target as HTMLAnchorElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      filas[Math.min(filas.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
    } else if (e.key === 'ArrowRight' && n.tieneHijos && !this.abierto(n.id)) {
      e.preventDefault();
      this.store.alternar(n.id, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (this.abierto(n.id)) this.store.alternar(n.id, false);
      else if (n.padreId) {
        const padre = this.arbolEl()?.nativeElement.querySelector<HTMLAnchorElement>(`a[data-id="${n.padreId}"]`);
        padre?.focus();
      }
    }
  }

  // ── Redimensionar ──
  protected empezarResize(e: PointerEvent): void {
    if (e.button !== 0) return;
    const sep = e.currentTarget as HTMLElement;
    sep.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const a0 = this.ancho();
    const mover = (ev: PointerEvent) => this.fijarAncho(a0 + ev.clientX - x0);
    const fin = () => {
      sep.removeEventListener('pointermove', mover);
      localStorage.setItem(CLAVE_ANCHO, String(this.ancho()));
    };
    sep.addEventListener('pointermove', mover);
    sep.addEventListener('lostpointercapture', fin, { once: true });
  }

  protected teclaResize(e: KeyboardEvent): void {
    const paso = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0;
    if (!paso) return;
    e.preventDefault();
    this.fijarAncho(this.ancho() + paso);
    localStorage.setItem(CLAVE_ANCHO, String(this.ancho()));
  }

  private fijarAncho(px: number): void {
    this.ancho.set(Math.round(Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, px))));
  }

  protected readonly ANCHO_MIN = ANCHO_MIN;
  protected readonly ANCHO_MAX = ANCHO_MAX;
}
