import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { ConfirmService } from '../../../core/services/confirm.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Icon } from '../../../shared/icons/icon';
import { formatDate } from '../../../shared/utils/format';
import { WikiApiService } from '../data/wiki-api.service';
import { WikiStore } from '../data/wiki-store';
import { WikiPapeleraItem } from '../data/wiki.models';
import { DIAS_PAPELERA, SIN_TITULO, normalizar } from '../data/texto';
import { WikiIconoVista } from '../page/wiki-icono';

let seq = 0;

/** Papelera: restaurar o borrar definitivamente (solo admin). */
@Component({
  selector: 'app-wiki-trash-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiIconoVista],
  template: `
    <button type="button" class="wiki-lateral-accion" [attr.popovertarget]="id" (click)="cargar()">
      <ui-icon name="trash" [size]="16" /> Papelera
    </button>
    <dialog [id]="id" popover="auto" class="wiki-pop papelera" aria-label="Papelera">
      <input class="wiki-input" type="search" placeholder="Filtrar páginas en la papelera" aria-label="Filtrar"
        [value]="q()" (input)="q.set($any($event.target).value)" />
      <ul class="papelera-lista">
        @for (p of filtradas(); track p.id) {
          <li class="papelera-item">
            <wiki-icono [icono]="p.icono" [size]="18" />
            <span class="papelera-texto">
              <span class="papelera-titulo">{{ p.titulo || sinTitulo }}</span>
              <span class="wiki-opcion-desc">{{ ruta(p) }} · {{ fecha(p.enPapeleraEl) }}</span>
            </span>
            <button type="button" class="wiki-btn wiki-btn-icono" [attr.aria-label]="'Restaurar ' + (p.titulo || sinTitulo)"
              title="Restaurar" (click)="restaurar(p)"><ui-icon name="rotate-ccw" [size]="16" /></button>
            <button type="button" class="wiki-btn wiki-btn-icono" [attr.aria-label]="'Borrar definitivamente ' + (p.titulo || sinTitulo)"
              title="Borrar definitivamente" (click)="borrar(p)"><ui-icon name="trash" [size]="16" /></button>
          </li>
        } @empty {
          <li class="wiki-pop-titulo">{{ cargando() ? 'Cargando…' : 'La papelera está vacía' }}</li>
        }
      </ul>
      <p class="wiki-opcion-desc papelera-nota">Lo que lleva más de {{ dias }} días en la papelera se borra solo.</p>
    </dialog>
  `,
  styles: [`
    :host { display: contents; }
    .papelera { width: 400px; inset: auto auto 12px calc(var(--wiki-sidebar-w, 240px) + 8px); }
    .papelera-lista { margin: 6px 0 0; padding: 0; list-style: none; max-height: 50vh; overflow-y: auto; }
    .papelera-item { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 4px; }
    .papelera-item:hover { background: var(--wiki-hover); }
    .papelera-texto { display: flex; flex-direction: column; flex: 1; min-width: 0; }
    .papelera-titulo { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--wiki-texto); }
    .papelera-nota { padding: 8px 6px 2px; }
  `],
})
export class WikiTrashPanel {
  private readonly api = inject(WikiApiService);
  private readonly store = inject(WikiStore);
  private readonly confirm = inject(ConfirmService);
  private readonly avisos = inject(NotificationService);

  protected readonly id = `wiki-papelera-${++seq}`;
  protected readonly items = signal<WikiPapeleraItem[]>([]);
  protected readonly cargando = signal(false);
  protected readonly q = signal('');
  protected readonly filtradas = computed(() => {
    const q = normalizar(this.q());
    return q ? this.items().filter((p) => normalizar(p.titulo).includes(q)) : this.items();
  });

  protected readonly fecha = formatDate;
  protected readonly sinTitulo = SIN_TITULO;
  protected readonly dias = DIAS_PAPELERA;

  protected ruta(p: WikiPapeleraItem): string {
    return p.rutaOriginal.map((m) => m.titulo).join(' / ') || 'Raíz';
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.items.set(await firstValueFrom(this.api.papelera()));
    } finally {
      this.cargando.set(false);
    }
  }

  protected async restaurar(p: WikiPapeleraItem): Promise<void> {
    await firstValueFrom(this.api.restaurar(p.id));
    this.items.update((l) => l.filter((x) => x.id !== p.id));
    await this.store.recargarArbol();
    this.avisos.success(`«${p.titulo || SIN_TITULO}» restaurada`);
  }

  protected async borrar(p: WikiPapeleraItem): Promise<void> {
    const ok = await this.confirm.ask({
      header: 'Borrar definitivamente',
      message: `«${p.titulo || SIN_TITULO}» y sus subpáginas se borrarán para siempre. No se puede deshacer.`,
      acceptLabel: 'Borrar definitivamente',
      variant: 'danger',
    });
    if (!ok) return;
    await firstValueFrom(this.api.borrarDefinitivo(p.id));
    this.items.update((l) => l.filter((x) => x.id !== p.id));
  }
}
