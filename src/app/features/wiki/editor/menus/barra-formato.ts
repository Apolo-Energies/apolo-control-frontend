import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, input, signal, viewChild,
} from '@angular/core';
import type { Editor } from '@tiptap/core';

import { Icon } from '../../../../shared/icons/icon';
import { WikiAutofocus } from '../../wiki-autofocus.directive';
import { COLORES, NOMBRES_COLOR } from '../schema';
import { TIPOS_BLOQUE, TipoBloque, convertirSeleccion, tipoActual } from './bloques-ops';
import { conEsquema, urlSegura } from '../../data/urls';
import { anclar, mostrarPopover, popAbierto } from '../../popover';
import { CaretAnchor } from './caret-anchor';

type Submenu = 'tipo' | 'color' | 'enlace' | null;

/** Barra flotante sobre la selección de texto (Notion). */
@Component({
  selector: 'wiki-barra-formato',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiAutofocus],
  templateUrl: './barra-formato.html',
})
export class BarraFormato implements OnDestroy {
  readonly editor = input.required<Editor | null>();

  protected readonly colores = COLORES;
  protected readonly nombresColor = NOMBRES_COLOR;
  protected readonly tipos = TIPOS_BLOQUE;
  protected readonly tipo = signal<TipoBloque | null>(null);
  protected readonly activas = signal<Record<string, boolean>>({});
  protected readonly colorActual = signal<string | null>(null);
  protected readonly enlaceActual = signal('');
  protected readonly submenu = signal<Submenu>(null);

  private readonly barra = viewChild.required<ElementRef<HTMLElement>>('barra');
  private readonly popTipo = viewChild.required<ElementRef<HTMLElement>>('popTipo');
  private readonly popColor = viewChild.required<ElementRef<HTMLElement>>('popColor');
  private readonly popEnlace = viewChild.required<ElementRef<HTMLElement>>('popEnlace');
  private readonly bEnlace = viewChild.required<ElementRef<HTMLButtonElement>>('bEnlace');
  private readonly ancla = new CaretAnchor();
  private quitar: (() => void) | null = null;

  constructor() {
    effect((onCleanup) => {
      const ed = this.editor();
      if (!ed) return;
      const alCambiar = () => this.refrescar(ed);
      const alPerderFoco = ({ event }: { event: FocusEvent }) => {
        const destino = event.relatedTarget as Node | null;
        if (destino && this.contiene(destino)) return;
        this.ocultar();
      };
      ed.on('selectionUpdate', alCambiar);
      ed.on('transaction', alCambiar);
      ed.on('blur', alPerderFoco);
      onCleanup(() => {
        ed.off('selectionUpdate', alCambiar);
        ed.off('transaction', alCambiar);
        ed.off('blur', alPerderFoco);
      });
    });
  }

  /** Muestra u oculta según la selección. */
  private refrescar(ed: Editor): void {
    const { selection } = ed.state;
    const conTexto = !selection.empty && ed.state.doc.textBetween(selection.from, selection.to, ' ').trim().length > 0;
    const esNodo = 'node' in selection;
    const enCodigo = ed.isActive('codeBlock');
    if (!ed.isEditable || !conTexto || esNodo || enCodigo || !ed.view.hasFocus() && !this.submenu()) {
      if (!this.submenu()) this.ocultar();
      return;
    }
    this.tipo.set(tipoActual(ed));
    this.activas.set({
      bold: ed.isActive('bold'),
      italic: ed.isActive('italic'),
      underline: ed.isActive('underline'),
      strike: ed.isActive('strike'),
      code: ed.isActive('code'),
      link: ed.isActive('link'),
    });
    this.colorActual.set((ed.getAttributes('colorTexto')['color'] as string | undefined) ?? null);
    this.enlaceActual.set((ed.getAttributes('link')['href'] as string | undefined) ?? '');
    const a = ed.view.coordsAtPos(selection.from);
    const b = ed.view.coordsAtPos(selection.to);
    const top = Math.min(a.top, b.top);
    this.ancla.colocar(new DOMRect(a.left, top, 0, Math.max(a.bottom, b.bottom) - top));
    this.ancla.mostrar(this.barra().nativeElement, true);
  }

  private contiene(n: Node): boolean {
    return [this.barra(), this.popTipo(), this.popColor(), this.popEnlace()].some((r) => r.nativeElement.contains(n));
  }

  private ocultar(): void {
    for (const r of [this.popTipo(), this.popColor(), this.popEnlace(), this.barra()]) {
      if (popAbierto(r.nativeElement)) r.nativeElement.hidePopover();
    }
    this.submenu.set(null);
  }

  protected abrir(sub: Exclude<Submenu, null>, boton: HTMLElement): void {
    const pop = { tipo: this.popTipo, color: this.popColor, enlace: this.popEnlace }[sub]().nativeElement;
    if (popAbierto(pop)) {
      pop.hidePopover();
      return;
    }
    this.submenu.set(sub);
    mostrarPopover(pop, boton);
    anclar(pop, boton);
    if (sub !== 'enlace') pop.querySelector<HTMLElement>('[aria-checked="true"], button')?.focus();
  }

  /** Abre el campo de enlace si la barra está visible. */
  abrirEnlace(): boolean {
    if (!popAbierto(this.barra().nativeElement)) return false;
    this.abrir('enlace', this.bEnlace().nativeElement);
    return true;
  }

  protected alCerrarSub(e: Event): void {
    if ((e as ToggleEvent).newState === 'closed') {
      this.submenu.set(null);
      queueMicrotask(() => {
        const ed = this.editor();
        if (ed && !ed.view.hasFocus() && !this.contiene(document.activeElement as Node)) this.ocultar();
      });
    }
  }

  protected marca(nombre: 'bold' | 'italic' | 'underline' | 'strike' | 'code'): void {
    const c = this.editor()?.chain().focus();
    if (!c) return;
    ({
      bold: () => c.toggleBold(),
      italic: () => c.toggleItalic(),
      underline: () => c.toggleUnderline(),
      strike: () => c.toggleStrike(),
      code: () => c.toggleCode(),
    })[nombre]().run();
  }

  protected convertir(t: TipoBloque): void {
    const ed = this.editor();
    if (!ed) return;
    this.popTipo().nativeElement.hidePopover();
    convertirSeleccion(ed, t);
  }

  protected color(c: string | null): void {
    const ed = this.editor();
    if (!ed) return;
    this.popColor().nativeElement.hidePopover();
    const ch = ed.chain().focus();
    (c ? ch.setMark('colorTexto', { color: c }) : ch.unsetMark('colorTexto')).run();
  }

  protected guardarEnlace(valor: string): void {
    const ed = this.editor();
    if (!ed) return;
    const url = valor.trim() ? urlSegura(conEsquema(valor)) : null;
    this.popEnlace().nativeElement.hidePopover();
    const ch = ed.chain().focus().extendMarkRange('link');
    (url ? ch.setLink({ href: url }) : ch.unsetLink()).run();
  }

  protected etiquetaTipo(): string {
    return this.tipos.find((t) => t.tipo === this.tipo())?.titulo ?? 'Texto';
  }

  ngOnDestroy(): void {
    this.ancla.destruir();
  }
}
