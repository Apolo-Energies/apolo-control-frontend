import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { Router } from '@angular/router';

import { Icon } from '../../../shared/icons/icon';
import { WikiAcciones } from '../data/wiki-acciones';
import { WikiStore } from '../data/wiki-store';

/** /wiki: abre la primera página raíz; si no hay ninguna, estado vacío. */
@Component({
  selector: 'app-wiki-inicio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    @if (store.cargado() && !store.raices().length) {
      <div class="wiki-vacio">
        <ui-icon name="book-open" [size]="40" [strokeWidth]="1.25" />
        <div>
          <p class="wiki-vacio-titulo">La Wiki está vacía</p>
          <p>{{ store.esAdmin() ? 'Crea la primera página o importa el contenido de Notion desde la barra lateral.' : 'Todavía no hay páginas.' }}</p>
        </div>
        @if (store.esAdmin()) {
          <button type="button" class="wiki-btn wiki-btn-azul" (click)="acciones.crear(null)">
            <ui-icon name="plus" [size]="16" /> Nueva página
          </button>
        }
      </div>
    }
  `,
  styles: [`.wiki-vacio-titulo { color: var(--wiki-texto); font-size: 18px; font-weight: 600; }`],
})
export class WikiInicio {
  protected readonly store = inject(WikiStore);
  protected readonly acciones = inject(WikiAcciones);
  private readonly router = inject(Router);

  constructor() {
    effect(() => {
      if (!this.store.cargado()) return;
      const destino = this.store.recientes().find((r) => this.store.nodo(r.id)) ?? this.store.raices()[0];
      if (destino) void this.router.navigate(['/wiki', destino.id], { replaceUrl: true });
    });
  }
}
