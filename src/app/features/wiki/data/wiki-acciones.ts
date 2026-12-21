import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ConfirmService } from '../../../core/services/confirm.service';
import { NotificationService } from '../../../core/services/notification.service';
import type { ActionsMenuItem } from '../../../shared/components/actions-menu/actions-menu';
import { DIAS_PAPELERA, SIN_TITULO } from './texto';
import { WikiApiService } from './wiki-api.service';
import { WikiStore } from './wiki-store';
import { mensajeError } from '../../../shared/utils/http-error';

/** Acciones sobre páginas compartidas por barra lateral, topbar y editor. */
@Injectable({ providedIn: 'root' })
export class WikiAcciones {
  private readonly api = inject(WikiApiService);
  private readonly store = inject(WikiStore);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly avisos = inject(NotificationService);

  /** Página a mover (abre el diálogo «Mover a…»). */
  readonly moviendo = signal<string | null>(null);
  /** Id de la página recién creada cuyo título debe tomar el foco. */
  readonly enfocarTitulo = signal<string | null>(null);

  async crear(padreId: string | null, titulo = ''): Promise<string | null> {
    try {
      const p = await firstValueFrom(this.api.crearPagina({ padreId, titulo }));
      await this.store.recargarArbol();
      if (padreId) this.store.alternar(padreId, true);
      this.enfocarTitulo.set(p.id);
      await this.router.navigate(['/wiki', p.id]);
      return p.id;
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo crear la página'));
      return null;
    }
  }

  async duplicar(id: string): Promise<void> {
    try {
      const p = await firstValueFrom(this.api.duplicar(id));
      await this.store.recargarArbol();
      await this.router.navigate(['/wiki', p.id]);
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo duplicar la página'));
    }
  }

  async mover(id: string, padreId: string | null, antesDe?: string | null, despuesDe?: string | null): Promise<boolean> {
    try {
      await firstValueFrom(this.api.mover(id, { padreId, antesDe: antesDe ?? null, despuesDe: despuesDe ?? null }));
      await this.store.recargarArbol();
      if (padreId) this.store.alternar(padreId, true);
      return true;
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo mover la página'));
      await this.store.recargarArbol();
      return false;
    }
  }

  async aPapelera(id: string): Promise<void> {
    const titulo = this.store.nodo(id)?.titulo || SIN_TITULO;
    const hijos = this.store.hijosDe(id).length;
    const ok = await this.confirm.ask({
      header: 'Mover a la papelera',
      message: hijos
        ? `«${titulo}» y sus subpáginas irán a la papelera. Podrás restaurarlas durante ${DIAS_PAPELERA} días.`
        : `«${titulo}» irá a la papelera. Podrás restaurarla durante ${DIAS_PAPELERA} días.`,
      acceptLabel: 'Mover a la papelera',
      variant: 'danger',
    });
    if (!ok) return;
    const padre = this.store.nodo(id)?.padreId ?? null;
    try {
      await firstValueFrom(this.api.aPapelera(id));
      this.store.olvidarReciente(id);
      const abierta = this.store.actual();
      const afectada = abierta && this.store.esDescendiente(abierta, id);
      await this.store.recargarArbol();
      if (afectada) await this.router.navigate(padre ? ['/wiki', padre] : ['/wiki']);
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo borrar la página'));
    }
  }

  async copiarEnlace(id: string): Promise<void> {
    const url = new URL(this.router.serializeUrl(this.router.createUrlTree(['/wiki', id])), location.origin).href;
    await navigator.clipboard.writeText(url);
    this.avisos.success('Enlace copiado');
  }

  /** Acciones «⋯» de una página para ActionsMenu. */
  menu(id: string, extra: ActionsMenuItem[] = []): ActionsMenuItem[] {
    const lectura: ActionsMenuItem[] = [{ label: 'Copiar enlace', icon: 'link', action: () => void this.copiarEnlace(id) }];
    if (!this.store.esAdmin()) return [...extra, ...lectura];
    return [
      ...extra,
      ...lectura,
      { label: 'Duplicar', icon: 'copy', action: () => void this.duplicar(id) },
      { label: 'Mover a…', icon: 'corner-up-right', action: () => this.moviendo.set(id) },
      { label: 'Mover a la papelera', icon: 'trash', danger: true, separatorBefore: true, action: () => void this.aPapelera(id) },
    ];
  }
}
