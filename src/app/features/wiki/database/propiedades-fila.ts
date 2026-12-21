import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output } from '@angular/core';

import { Icon } from '../../../shared/icons/icon';
import { WikiStore } from '../data/wiki-store';
import { WikiPropiedad, WikiValor } from '../data/wiki.models';
import { WikiCelda } from './cells/celda';
import { iconoTipo } from './propiedad-tipos';
import { porPosicion } from './vista-motor';
import { WikiBases } from './wiki-bases';

/** Propiedades de una fila (etiqueta + celda), como la cabecera de una página-fila de Notion. Sin el título. */
@Component({
  selector: 'wiki-propiedades-fila',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiCelda],
  template: `
    @if (base()) {
      <dl class="lista">
        @for (p of propiedades(); track p.id) {
          <div class="fila">
            <dt class="etiqueta" [attr.title]="p.nombre">
              <ui-icon [name]="icono(p)" [size]="16" [strokeWidth]="1.6" />
              <span class="nombre">{{ p.nombre }}</span>
            </dt>
            <dd class="valor">
              <wiki-celda [propiedad]="p" [valor]="actuales()[p.id]" [fila]="fila()" [filaId]="filaId()"
                [baseDatosId]="baseDatosId()" [editable]="puedeEditar()" modo="lista" (cambio)="cambiar(p, $event)" />
            </dd>
          </div>
        }
      </dl>
    } @else if (bases.conError(baseDatosId())) {
      <p class="aviso">No se pudieron cargar las propiedades.</p>
    }
  `,
  styles: [`
    :host { display: block; }
    .lista { display: grid; gap: 2px; margin: 0; }
    .fila { display: grid; grid-template-columns: minmax(120px, 160px) minmax(0, 1fr); align-items: start; gap: 4px; }
    .etiqueta {
      display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 34px; padding: 0 6px;
      color: var(--wiki-suave); font-size: 14px;
    }
    .nombre { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .valor { margin: 0; min-width: 0; }
    .aviso { color: var(--wiki-suave); font-size: 14px; }
  `],
})
export class WikiPropiedadesFila {
  protected readonly bases = inject(WikiBases);
  private readonly store = inject(WikiStore);

  readonly baseDatosId = input.required<string>();
  readonly valores = input<Record<string, WikiValor>>({});
  readonly editable = input(false);
  /** Opcional: id de la fila, para fechas de auditoría y subir archivos. */
  readonly filaId = input<string | null>(null);
  /** Mapa completo tras editar; las claves borradas van con null (el backend las quita al mezclar). */
  readonly cambio = output<Record<string, WikiValor>>();

  /** Valores con los cambios aún no devueltos por el padre. */
  protected readonly actuales = linkedSignal(() => this.valores() ?? {});

  protected readonly base = computed(() => this.bases.base(this.baseDatosId()) ?? null);
  protected readonly propiedades = computed(() => porPosicion(this.base()?.propiedades ?? []).filter((p) => p.tipo !== 'titulo'));
  protected readonly fila = computed(() => {
    const id = this.filaId();
    return id ? (this.bases.fila(this.baseDatosId(), id) ?? null) : null;
  });
  protected readonly puedeEditar = computed(() => this.editable() && this.store.esAdmin());

  constructor() {
    effect(() => void this.bases.cargar(this.baseDatosId()));
  }

  protected icono(p: WikiPropiedad) {
    return iconoTipo(p.tipo);
  }

  protected cambiar(p: WikiPropiedad, valor: WikiValor): void {
    const nuevo = { ...this.actuales(), [p.id]: valor };
    this.actuales.set(nuevo);
    this.cambio.emit(nuevo);
  }
}
