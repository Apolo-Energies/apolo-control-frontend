import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Icon } from '../../../shared/icons/icon';
import { WikiIcono } from '../data/wiki.models';
import { WikiSrc } from '../wiki-src.directive';

/** Icono de página: emoji, imagen subida o el genérico de documento. */
@Component({
  selector: 'wiki-icono',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiSrc],
  template: `
    @switch (icono()?.tipo) {
      @case ('emoji') {
        <span class="wiki-icono-emoji" [style.font-size.px]="size() * 0.9" aria-hidden="true">{{ emoji() }}</span>
      }
      @case ('archivo') {
        <img [wikiSrc]="archivoId()" alt="" [width]="size()" [height]="size()" />
      }
      @default {
        <ui-icon [name]="baseDatos() ? 'database' : 'file-text'" [size]="size() * 0.9" [strokeWidth]="1.5" />
      }
    }
  `,
  styles: [`
    :host { display: inline-grid; place-items: center; flex: none; color: var(--wiki-suave); }
    img { object-fit: cover; border-radius: 3px; }
  `],
  host: { '[style.width.px]': 'size()', '[style.height.px]': 'size()' },
})
export class WikiIconoVista {
  readonly icono = input<WikiIcono | null | undefined>(null);
  readonly size = input(20);
  readonly baseDatos = input(false);

  protected emoji(): string {
    const i = this.icono();
    return i?.tipo === 'emoji' ? i.valor : '';
  }

  protected archivoId(): string | null {
    const i = this.icono();
    return i?.tipo === 'archivo' ? i.archivoId : null;
  }
}
