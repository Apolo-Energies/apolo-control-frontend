import {
  ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild,
} from '@angular/core';

import { Icon } from '../../../shared/icons/icon';
import { WikiAcciones } from '../data/wiki-acciones';
import { WikiStore } from '../data/wiki-store';
import { SIN_TITULO, ciclar, normalizar } from '../data/texto';
import { WikiIconoVista } from '../page/wiki-icono';

/** «Mover a…»: alternativa de teclado al arrastre en el árbol. */
@Component({
  selector: 'app-wiki-move-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiIconoVista],
  template: `
    <dialog #dlg class="wiki-dialogo mover" closedby="any" aria-labelledby="wiki-mover-titulo" (close)="acciones.moviendo.set(null)">
      <h1 id="wiki-mover-titulo" class="sr-only">Mover «{{ tituloOrigen() }}» a…</h1>
      <div class="mover-buscar">
        <ui-icon name="search" [size]="16" />
        <input class="mover-input" type="search" placeholder="Mover la página a…" aria-label="Buscar página de destino"
          [value]="q()" (input)="q.set($any($event.target).value); activo.set(0)" (keydown)="tecla($event)" autofocus
          role="combobox" aria-controls="wiki-mover-lista" aria-expanded="true"
          [attr.aria-activedescendant]="'wiki-mover-' + activo()" />
      </div>
      <ul id="wiki-mover-lista" role="listbox" class="mover-lista" aria-label="Destinos">
        @for (d of destinos(); track d.id ?? 'raiz'; let i = $index) {
          <li role="option" class="wiki-opcion" [id]="'wiki-mover-' + i" [attr.aria-selected]="i === activo()"
            (click)="elegir(d.id)" (pointermove)="activo.set(i)">
            @if (d.id) {
              <wiki-icono [icono]="d.icono" [size]="18" />
            } @else {
              <ui-icon name="book-open" [size]="18" />
            }
            <span class="mover-titulo">{{ d.titulo }}</span>
            @if (d.ruta) { <span class="wiki-opcion-atajo">{{ d.ruta }}</span> }
          </li>
        } @empty {
          <li class="wiki-pop-titulo">Sin resultados</li>
        }
      </ul>
    </dialog>
  `,
  styles: [`
    .mover { width: min(480px, 92vw); }
    .mover-buscar { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--wiki-borde); color: var(--wiki-suave); }
    .mover-input { flex: 1; border: 0; background: none; color: var(--wiki-texto); font-size: 15px; outline: none; }
    .mover-lista { max-height: 50vh; overflow-y: auto; margin: 0; padding: 6px; list-style: none; }
    .mover-titulo { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `],
})
export class WikiMoveDialog {
  protected readonly acciones = inject(WikiAcciones);
  private readonly store = inject(WikiStore);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  protected readonly q = signal('');
  protected readonly activo = signal(0);

  protected readonly tituloOrigen = computed(() => {
    const id = this.acciones.moviendo();
    return (id && this.store.nodo(id)?.titulo) || SIN_TITULO;
  });

  protected readonly destinos = computed(() => {
    const id = this.acciones.moviendo();
    if (!id) return [];
    const q = normalizar(this.q());
    const lista = this.store
      .arbol()
      .filter((n) => !this.store.esDescendiente(n.id, id) && (!q || normalizar(n.titulo).includes(q)))
      .slice(0, 50)
      .map((n) => ({
        id: n.id as string | null,
        titulo: n.titulo || SIN_TITULO,
        icono: n.icono,
        ruta: this.store.antecesores(n.id).reverse().map((a) => this.store.nodo(a)?.titulo ?? '').join(' / '),
      }));
    return q ? lista : [{ id: null, titulo: 'Raíz de la Wiki', icono: null, ruta: '' }, ...lista];
  });

  constructor() {
    effect(() => {
      const d = this.dlg().nativeElement;
      if (this.acciones.moviendo()) {
        this.q.set('');
        this.activo.set(0);
        if (!d.open) d.showModal();
      } else if (d.open) {
        d.close();
      }
    });
  }

  protected tecla(e: KeyboardEvent): void {
    const n = this.destinos().length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.activo.update((i) => ciclar(i, e.key === 'ArrowDown' ? 1 : -1, n));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const d = this.destinos()[this.activo()];
      if (d) void this.elegir(d.id);
    }
  }

  protected async elegir(padreId: string | null): Promise<void> {
    const id = this.acciones.moviendo();
    this.acciones.moviendo.set(null);
    if (!id) return;
    const ultimo = this.store.hijosDe(padreId).filter((h) => h.id !== id).at(-1);
    await this.acciones.mover(id, padreId, null, ultimo?.id ?? null);
  }
}
