import { ChangeDetectionStrategy, Component, ElementRef, input, signal, viewChild } from '@angular/core';
import type { Editor } from '@tiptap/core';

import { Icon } from '../../../../shared/icons/icon';
import { COLORES, NOMBRES_COLOR } from '../schema';
import {
  TIPOS_BLOQUE, TipoBloque, borrarBloque, colorBloque, convertirBloque, duplicarBloque, tipoDe,
} from './bloques-ops';
import { anclar, mostrarPopover, popAbierto } from '../../popover';

/** Menú del asa de bloque: borrar, duplicar, convertir en y color. */
@Component({
  selector: 'wiki-menu-bloque',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div #pop popover="auto" class="wiki-pop wiki-menu-bloque" (toggle)="alAlternar($event)">
      <div role="menu" aria-label="Acciones del bloque" focusgroup="menu nomemory" (keydown)="tecla($event)">
        <button type="button" role="menuitem" class="wiki-opcion" (click)="borrar()">
          <span class="wiki-opcion-icono"><ui-icon name="trash" [size]="16" /></span> Eliminar
          <span class="wiki-opcion-atajo">Supr</span>
        </button>
        <button type="button" role="menuitem" class="wiki-opcion" (click)="duplicar()">
          <span class="wiki-opcion-icono"><ui-icon name="copy" [size]="16" /></span> Duplicar
          <span class="wiki-opcion-atajo">Ctrl+D</span>
        </button>
        @if (tipo()) {
          <button #bTipo type="button" role="menuitem" class="wiki-opcion" aria-haspopup="menu" (click)="sub(popTipo, bTipo)">
            <span class="wiki-opcion-icono"><ui-icon name="refresh-cw" [size]="16" /></span> Convertir en
            <ui-icon class="ms-auto" name="chevron-right" [size]="14" />
          </button>
        }
        @if (conColor()) {
          <button #bColor type="button" role="menuitem" class="wiki-opcion" aria-haspopup="menu" (click)="sub(popColor, bColor)">
            <span class="wiki-opcion-icono"><ui-icon name="palette" [size]="16" /></span> Color
            <ui-icon class="ms-auto" name="chevron-right" [size]="14" />
          </button>
        }
      </div>
    </div>

    <div #popTipo popover="auto" class="wiki-pop wiki-submenu" data-lado>
      <div role="menu" aria-label="Convertir en" focusgroup="menu nomemory" (keydown)="tecla($event)">
        @for (t of tipos; track t.tipo) {
          <button type="button" role="menuitemradio" class="wiki-opcion" [attr.aria-checked]="t.tipo === tipo()" (click)="convertir(t.tipo)">
            <span class="wiki-opcion-icono">
              @if (t.icono) { <ui-icon [name]="t.icono" [size]="16" /> } @else { <span class="wiki-marca">{{ t.marca }}</span> }
            </span>
            {{ t.titulo }}
          </button>
        }
      </div>
    </div>

    <div #popColor popover="auto" class="wiki-pop wiki-submenu" data-lado>
      <div role="menu" aria-label="Color" focusgroup="menu nomemory" (keydown)="tecla($event)">
        <div class="wiki-pop-titulo" role="presentation">Color del texto</div>
        <button type="button" role="menuitemradio" class="wiki-opcion" [attr.aria-checked]="!color()" (click)="pintar(null)">
          <span class="wiki-color-muestra">A</span> Predeterminado
        </button>
        @for (c of colores; track c) {
          <button type="button" role="menuitemradio" class="wiki-opcion" [attr.aria-checked]="color() === c" (click)="pintar(c)">
            <span class="wiki-color-muestra" [attr.data-color]="c">A</span> {{ nombres[c] }}
          </button>
        }
        <div class="wiki-pop-titulo" role="presentation">Color de fondo</div>
        @for (c of colores; track c) {
          <button type="button" role="menuitemradio" class="wiki-opcion" [attr.aria-checked]="color() === c + '_bg'" (click)="pintar(c + '_bg')">
            <span class="wiki-color-muestra" [attr.data-color]="c + '_bg'">A</span> Fondo {{ nombres[c].toLowerCase() }}
          </button>
        }
      </div>
    </div>
  `,
})
export class MenuBloque {
  readonly editor = input.required<Editor | null>();

  protected readonly tipos = TIPOS_BLOQUE;
  protected readonly colores = COLORES;
  protected readonly nombres = NOMBRES_COLOR;
  protected readonly tipo = signal<TipoBloque | null>(null);
  protected readonly color = signal<string | null>(null);
  protected readonly conColor = signal(false);

  private readonly pop = viewChild.required<ElementRef<HTMLElement>>('pop');
  private pos = -1;
  private origen: HTMLElement | null = null;

  /** Abre el menú del bloque en `pos` junto al asa. */
  abrir(pos: number, asa: HTMLElement): void {
    const ed = this.editor();
    const n = ed?.state.doc.nodeAt(pos);
    if (!ed || !n) return;
    this.pos = pos;
    this.origen = asa;
    this.tipo.set(tipoDe(n));
    this.conColor.set('color' in n.attrs);
    this.color.set((n.attrs['color'] as string | null) ?? null);
    ed.commands.setNodeSelection(pos);
    const p = this.pop().nativeElement;
    mostrarPopover(p, asa);
    anclar(p, asa, 'antes');
    p.querySelector<HTMLButtonElement>('button')?.focus();
  }

  protected alAlternar(e: Event): void {
    if ((e as ToggleEvent).newState === 'closed' && !document.activeElement?.closest('.wiki-pop')) {
      this.editor()?.commands.focus();
    }
  }

  protected sub(pop: HTMLElement, boton: HTMLElement): void {
    mostrarPopover(pop, boton);
    anclar(pop, boton, 'lado');
    pop.querySelector<HTMLButtonElement>('[aria-checked="true"], button')?.focus();
  }

  private conEditor(f: (ed: Editor) => void): void {
    const ed = this.editor();
    for (const el of document.querySelectorAll<HTMLElement>('.wiki-menu-bloque, .wiki-submenu[data-lado]')) {
      if (popAbierto(el)) el.hidePopover();
    }
    if (ed && this.pos >= 0) f(ed);
  }

  protected borrar(): void {
    this.conEditor((ed) => borrarBloque(ed, this.pos));
  }

  protected duplicar(): void {
    this.conEditor((ed) => duplicarBloque(ed, this.pos));
  }

  protected convertir(t: TipoBloque): void {
    this.conEditor((ed) => convertirBloque(ed, this.pos, t));
  }

  protected pintar(c: string | null): void {
    this.conEditor((ed) => colorBloque(ed, this.pos, c));
  }

  /** Flecha derecha abre el submenú; izquierda vuelve (arriba/abajo, focusgroup). */
  protected tecla(e: KeyboardEvent): void {
    const actual = document.activeElement as HTMLElement | null;
    if (e.key === 'ArrowRight' && actual?.getAttribute('aria-haspopup')) {
      e.preventDefault();
      actual.click();
    } else if (e.key === 'ArrowLeft' && (e.currentTarget as HTMLElement).closest('[data-lado]')) {
      e.preventDefault();
      (e.currentTarget as HTMLElement).closest<HTMLElement>('[popover]')?.hidePopover();
      this.pop().nativeElement.querySelector<HTMLButtonElement>('[aria-haspopup]')?.focus();
    }
  }
}
