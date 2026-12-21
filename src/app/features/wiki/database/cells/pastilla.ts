import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { Icon } from '../../../../shared/icons/icon';
import { WikiColor } from '../../data/wiki.models';
import { fondoColor, textoColor } from '../propiedad-tipos';

/** Etiqueta de color de una opción (select, multiselect y estado con punto). */
@Component({
  selector: 'wiki-pastilla',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    @if (estado()) { <span class="punto" [style.background]="punto()"></span> }
    <span class="nombre">{{ nombre() }}</span>
    @if (quitable()) {
      <button type="button" class="quitar" [attr.aria-label]="'Quitar ' + nombre()" (click)="quitar.emit(); $event.stopPropagation()">
        <ui-icon name="x" [size]="12" />
      </button>
    }
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      max-width: 100%;
      height: 20px;
      padding-inline: 6px;
      border-radius: 3px;
      color: var(--wiki-texto);
      font-size: 14px;
      line-height: 20px;
      white-space: nowrap;
      flex: none;
    }
    :host(.estado) { border-radius: 10px; padding-inline: 7px 9px; }
    .nombre { overflow: hidden; text-overflow: ellipsis; }
    .punto { width: 8px; height: 8px; border-radius: 50%; flex: none; }
    .quitar {
      display: grid; place-items: center; width: 16px; height: 16px; margin-inline-end: -3px;
      border: 0; border-radius: 3px; background: none; color: var(--wiki-suave); cursor: pointer;
    }
    .quitar:hover { background: var(--wiki-activo); color: var(--wiki-texto); }
  `],
  host: { '[style.background]': 'fondo()', '[class.estado]': 'estado()' },
})
export class WikiPastilla {
  readonly nombre = input.required<string>();
  readonly color = input<WikiColor | null>('default');
  readonly estado = input(false);
  readonly quitable = input(false);
  readonly quitar = output<void>();

  protected fondo(): string {
    return fondoColor(this.color());
  }
  protected punto(): string {
    return textoColor(this.color());
  }
}
