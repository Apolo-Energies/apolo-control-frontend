import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, viewChild } from '@angular/core';

import { ActionsMenu, ActionsMenuItem } from '../../../shared/components/actions-menu/actions-menu';
import { Icon } from '../../../shared/icons/icon';
import { WikiAcciones } from '../data/wiki-acciones';
import { WikiValor } from '../data/wiki.models';
import { WikiIconoVista } from '../page/wiki-icono';
import { WikiPropiedadesFila } from './propiedades-fila';
import { VistaCtx } from './vista-ctx';
import { SIN_TITULO } from '../data/texto';

/** Panel lateral de una fila: icono, título, propiedades y «Abrir como página». */
@Component({
  selector: 'wiki-row-peek',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, Icon, WikiIconoVista, WikiPropiedadesFila],
  templateUrl: './row-peek.html',
  styles: [`
    .peek {
      width: max(480px, 50vw);
      max-width: 100vw;
      height: 100dvh;
      max-height: 100dvh;
      margin: 0 0 0 auto;
      border-radius: 0;
      overflow: hidden;
    }
    .peek[open] { display: flex; flex-direction: column; }
    .barra { display: flex; align-items: center; gap: 2px; height: 44px; padding: 0 10px; flex: none; }
    .espacio { flex: 1; }
    .cuerpo { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 24px clamp(20px, 6vw, 72px) 48px; }
    .icono { display: block; margin-bottom: 8px; }
    .titulo {
      width: 100%; margin: 0 0 16px; padding: 0; border: 0; background: none; color: var(--wiki-texto);
      font-size: 32px; font-weight: 700; line-height: 1.2; field-sizing: content; resize: none; outline: none;
    }
    .titulo::placeholder { color: var(--wiki-suave); opacity: 0.5; }
    .nota {
      margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--wiki-borde);
      color: var(--wiki-suave); font-size: 14px;
    }
    .nota button { margin-top: 8px; }
    @media (prefers-reduced-motion: no-preference) {
      .peek[open] { animation: entrar 0.18s ease-out; }
      @keyframes entrar { from { translate: 24px 0; opacity: 0.6; } }
    }
  `],
})
export class WikiRowPeek {
  protected readonly sinTitulo = SIN_TITULO;
  protected readonly ctx = inject(VistaCtx);
  private readonly acciones = inject(WikiAcciones);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  protected readonly fila = computed(() => {
    const id = this.ctx.abierta();
    return id ? (this.ctx.base()?.filas.find((f) => f.id === id) ?? null) : null;
  });
  /** Posición en la vista, para ↑/↓. */
  private readonly indice = computed(() => this.ctx.filas().findIndex((f) => f.id === this.ctx.abierta()));
  protected readonly hayAnterior = computed(() => this.indice() > 0);
  protected readonly haySiguiente = computed(() => this.indice() >= 0 && this.indice() < this.ctx.filas().length - 1);

  protected readonly menu = computed<ActionsMenuItem[]>(() => {
    const f = this.fila();
    if (!f) return [];
    const items: ActionsMenuItem[] = [{ label: 'Copiar enlace', icon: 'link', action: () => void this.acciones.copiarEnlace(f.id) }];
    if (this.ctx.editable()) items.push({ label: 'Borrar', icon: 'trash', danger: true, separatorBefore: true, action: () => void this.borrar() });
    return items;
  });

  constructor() {
    effect(() => {
      const d = this.dlg().nativeElement;
      if (this.fila()) {
        if (!d.open) d.showModal();
      } else if (d.open) {
        d.close();
      }
    });
  }

  protected cerrar(): void {
    this.ctx.abierta.set(null);
  }

  protected ir(delta: number): void {
    const f = this.ctx.filas()[this.indice() + delta];
    if (f) this.ctx.abierta.set(f.id);
  }

  protected tecla(e: KeyboardEvent): void {
    // ↑/↓ con Ctrl (o Cmd) para no chocar con los campos.
    if (!(e.ctrlKey || e.metaKey) || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    this.ir(e.key === 'ArrowUp' ? -1 : 1);
  }

  protected guardarTitulo(valor: string): void {
    const f = this.fila();
    if (!f || !this.ctx.editable() || valor.trim() === f.titulo) return;
    void this.ctx.bases.guardarFila(this.ctx.baseId(), f.id, { titulo: valor.trim() });
  }

  protected teclaTitulo(e: KeyboardEvent, el: HTMLTextAreaElement): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.blur();
    }
  }

  /** Guarda solo las propiedades que cambian respecto a la fila. */
  protected guardarPropiedades(valores: Record<string, WikiValor>): void {
    const f = this.fila();
    if (!f) return;
    const cambios: Record<string, WikiValor> = {};
    for (const [k, v] of Object.entries(valores)) {
      if (JSON.stringify(v ?? null) !== JSON.stringify(f.propiedades?.[k] ?? null)) cambios[k] = v ?? null;
    }
    if (Object.keys(cambios).length) void this.ctx.bases.guardarFila(this.ctx.baseId(), f.id, { propiedades: cambios });
  }

  private async borrar(): Promise<void> {
    const f = this.fila();
    if (!f) return;
    // El diálogo de confirmación queda fuera del modal: se cierra el panel antes.
    this.cerrar();
    if (!(await this.ctx.bases.confirmarBorrarFila(this.ctx.baseId(), f))) this.ctx.abierta.set(f.id);
  }
}
