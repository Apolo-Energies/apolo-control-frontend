// Ancla invisible en una posición de pantalla (caret o selección) para popovers anclados.
import { anclar, mostrarPopover, popAbierto } from '../../popover';

export class CaretAnchor {
  readonly el: HTMLElement;

  constructor() {
    this.el = document.createElement('span');
    this.el.setAttribute('aria-hidden', 'true');
    this.el.className = 'wiki-ancla';
    this.el.style.cssText = 'position:fixed;width:0;pointer-events:none;';
    document.body.append(this.el);
  }

  /** Coloca el ancla sobre el rectángulo (caret o selección). */
  colocar(rect: DOMRect): void {
    this.el.style.left = `${rect.left}px`;
    this.el.style.top = `${rect.top}px`;
    this.el.style.height = `${rect.height}px`;
    this.el.style.width = `${Math.max(0, rect.width)}px`;
  }

  /** Abre el popover anclado (encima o debajo). */
  mostrar(pop: HTMLElement, arriba = false): void {
    pop.toggleAttribute('data-arriba', arriba);
    mostrarPopover(pop, this.el);
    anclar(pop, this.el, arriba ? 'arriba' : 'abajo');
  }

  /** Recoloca un popover ya abierto. */
  recolocar(pop: HTMLElement, arriba = false): void {
    if (popAbierto(pop)) anclar(pop, this.el, arriba ? 'arriba' : 'abajo');
  }

  destruir(): void {
    this.el.remove();
  }
}
