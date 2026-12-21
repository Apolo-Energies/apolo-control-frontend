import {
  ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject, OnInit, viewChild,
} from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

import { ActionsMenu } from '../../../shared/components/actions-menu/actions-menu';
import { WikiStore } from '../data/wiki-store';
import { WikiIconoVista } from '../page/wiki-icono';
import { WikiSidebar } from '../sidebar/wiki-sidebar';
import { WikiSearchDialog } from '../search/search-dialog';
import { SIN_TITULO } from '../data/texto';

const ETIQUETAS_GUARDADO: Record<string, string> = {
  pendiente: 'Sin guardar',
  guardando: 'Guardando…',
  guardado: 'Guardado',
  error: 'Error al guardar',
  conflicto: 'Cambiada por otra persona',
};

/** Layout de la Wiki: barra lateral propia + topbar + página. */
@Component({
  selector: 'app-wiki-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [RouterOutlet, RouterLink, WikiSidebar, WikiSearchDialog, ActionsMenu, WikiIconoVista],
  templateUrl: './wiki-shell.html',
  styleUrl: './wiki-shell.css',
  host: { '(document:keydown)': 'onTecla($event)' },
})
export class WikiShell implements OnInit {
  protected readonly sinTitulo = SIN_TITULO;
  protected readonly store = inject(WikiStore);
  private readonly buscador = viewChild.required(WikiSearchDialog);

  /** Migas con elisión: primera, «…» y las dos últimas si hay más de 4. */
  protected readonly migas = computed(() => {
    const m = this.store.migas();
    if (m.length <= 4) return m.map((x) => ({ ...x, elidida: false }));
    return [
      { ...m[0], elidida: false },
      { ...m[1], elidida: true },
      ...m.slice(-2).map((x) => ({ ...x, elidida: false })),
    ];
  });

  protected readonly etiquetaGuardado = computed(() => ETIQUETAS_GUARDADO[this.store.guardado()] ?? '');

  ngOnInit(): void {
    void this.store.recargarArbol();
    this.store.abrirBuscador.set(() => this.buscador().abrir());
  }

  protected onTecla(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      this.buscador().abrir();
    }
  }
}
