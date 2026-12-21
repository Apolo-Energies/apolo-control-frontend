import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, signal, viewChild,
} from '@angular/core';

import { Icon, IconName } from '../../../../shared/icons/icon';
import { WikiIcono } from '../../data/wiki.models';
import { WikiIconoVista } from '../../page/wiki-icono';
import { CaretAnchor } from './caret-anchor';
import { SIN_TITULO, ciclar } from '../../data/texto';

/** Opción de los menús «/» y «@». */
export interface Sugerencia {
  id: string;
  titulo: string;
  desc?: string;
  grupo?: string;
  icono?: IconName;
  /** Texto corto en el cuadro del icono (H1, «"»…). */
  marca?: string;
  pagina?: { icono: WikiIcono | null; ruta?: string };
  atajo?: string;
  accion: () => void;
}

let seq = 0;

/** Lista anclada al cursor; el foco sigue en el editor (aria-activedescendant). */
@Component({
  selector: 'wiki-menu-sugerencias',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiIconoVista],
  template: `
    <div #pop popover="manual" class="wiki-pop wiki-sugerencias" [class.grande]="grande()" [id]="id"
      role="listbox" [attr.aria-label]="etiqueta()" (pointerdown)="$event.preventDefault()">
      @for (it of items(); track it.id; let i = $index) {
        @if (it.grupo && it.grupo !== items()[i - 1]?.grupo) {
          <div class="wiki-pop-titulo" role="presentation">{{ it.grupo }}</div>
        }
        <div class="wiki-opcion" role="option" [id]="id + '-' + i" [attr.aria-selected]="i === activo()"
          (pointermove)="activo.set(i)" (click)="elegir(i)">
          <span class="wiki-opcion-icono" [class.grande]="grande()">
            @if (it.pagina) {
              <wiki-icono [icono]="it.pagina.icono" [size]="18" />
            } @else if (it.icono) {
              <ui-icon [name]="it.icono" [size]="grande() ? 22 : 16" [strokeWidth]="1.5" />
            } @else {
              <span class="wiki-marca">{{ it.marca }}</span>
            }
          </span>
          <span class="wiki-sug-texto">
            <span>{{ it.titulo || sinTitulo }}</span>
            @if (it.desc || it.pagina?.ruta) {
              <span class="wiki-opcion-desc">{{ it.desc || it.pagina?.ruta }}</span>
            }
          </span>
          @if (it.atajo) { <span class="wiki-opcion-atajo">{{ it.atajo }}</span> }
        </div>
      } @empty {
        <div class="wiki-sug-vacio">Sin resultados</div>
      }
    </div>
  `,
  styles: [`
    .wiki-sugerencias { width: 324px; max-height: min(380px, 50vh); }
    .wiki-sugerencias:not(.grande) { width: 300px; }
    .wiki-sug-texto { display: flex; flex-direction: column; min-width: 0; }
    .wiki-sug-texto > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wiki-marca { font-size: 13px; font-weight: 600; }
    .wiki-sug-vacio { padding: 6px 8px; color: var(--wiki-suave); }
  `],
})
export class MenuSugerencias implements OnDestroy {
  protected readonly sinTitulo = SIN_TITULO;
  readonly id = `wiki-sug-${++seq}`;
  readonly items = signal<Sugerencia[]>([]);
  readonly activo = signal(0);
  readonly grande = signal(true);
  protected readonly etiqueta = signal('Sugerencias');
  readonly abierto = signal(false);
  readonly idActivo = computed(() => (this.abierto() && this.items().length ? `${this.id}-${this.activo()}` : null));

  private readonly pop = viewChild.required<ElementRef<HTMLElement>>('pop');
  private ancla: CaretAnchor | null = null;

  abrir(rect: DOMRect, items: Sugerencia[], opciones: { grande?: boolean; etiqueta?: string } = {}): void {
    this.grande.set(opciones.grande ?? true);
    this.etiqueta.set(opciones.etiqueta ?? 'Sugerencias');
    this.ancla ??= new CaretAnchor();
    this.actualizar(rect, items);
    this.ancla.mostrar(this.pop().nativeElement);
    this.abierto.set(true);
  }

  actualizar(rect: DOMRect, items: Sugerencia[]): void {
    this.items.set(items);
    this.activo.set(0);
    this.ancla?.colocar(rect);
    this.ancla?.recolocar(this.pop().nativeElement);
    this.desplazarActivo();
  }

  cerrar(): void {
    const p = this.pop().nativeElement;
    if (p.matches(':popover-open')) p.hidePopover();
    this.abierto.set(false);
  }

  /** Teclas mientras está abierto; true si se consumen. */
  tecla(e: KeyboardEvent): boolean {
    const n = this.items().length;
    switch (e.key) {
      case 'ArrowDown':
        if (n) this.activo.update((i) => ciclar(i, 1, n));
        this.desplazarActivo();
        return true;
      case 'ArrowUp':
        if (n) this.activo.update((i) => ciclar(i, -1, n));
        this.desplazarActivo();
        return true;
      case 'Enter':
      case 'Tab':
        if (!n) return false;
        this.elegir(this.activo());
        return true;
      case 'Escape':
        this.cerrar();
        return true;
      default:
        return false;
    }
  }

  protected elegir(i: number): void {
    const it = this.items()[i];
    if (!it) return;
    this.cerrar();
    it.accion();
  }

  private desplazarActivo(): void {
    queueMicrotask(() => document.getElementById(`${this.id}-${this.activo()}`)?.scrollIntoView({ block: 'nearest' }));
  }

  ngOnDestroy(): void {
    this.ancla?.destruir();
  }
}
