// Popovers anclados: anchor positioning si hay soporte (CSS con @supports); si no, colocados por script.

/** Soporte de anchor positioning. */
export const CON_ANCLAJE = typeof CSS !== 'undefined' && CSS.supports('position-area', 'block-end');

/** Dónde va el popover respecto al ancla. */
export type ModoAncla = 'abajo' | 'arriba' | 'lado' | 'antes';

const MARGEN = 8;
const HUECO = 4;

let seq = 0;
const cerradoEl = new WeakMap<HTMLElement, number>();

/** true si el popover está abierto (también con el polyfill). */
export function popAbierto(pop: HTMLElement): boolean {
  try {
    return pop.matches(':popover-open');
  } catch {
    return pop.classList.contains(':popover-open');
  }
}

/** Coloca por script un popover abierto junto al rectángulo (sin anchor positioning). */
export function colocarJunto(pop: HTMLElement, r: DOMRect, modo: ModoAncla = 'abajo'): void {
  const { width, height } = pop.getBoundingClientRect();
  let left: number;
  let top: number;
  if (modo === 'lado' || modo === 'antes') {
    const derecha = modo === 'lado' && r.right + width + MARGEN < innerWidth;
    left = derecha ? r.right + HUECO : r.left - width - HUECO;
    top = Math.min(r.top, innerHeight - height - MARGEN);
  } else {
    left = Math.min(r.left, innerWidth - width - MARGEN);
    const debajo = r.bottom + HUECO;
    const encima = r.top - height - HUECO;
    const cabeDebajo = debajo + height <= innerHeight - MARGEN;
    top = encima >= MARGEN && (modo === 'arriba' || !cabeDebajo) ? encima : debajo;
  }
  pop.style.left = `${Math.max(MARGEN, left)}px`;
  pop.style.top = `${Math.max(MARGEN, top)}px`;
}

/** Ancla el popover al elemento (anchor-name único); sin soporte, lo coloca si está abierto. */
export function anclar(pop: HTMLElement, ancla: HTMLElement, modo: ModoAncla = 'abajo'): void {
  pop.setAttribute('data-anclado', '');
  if (CON_ANCLAJE) {
    let nombre = ancla.style.getPropertyValue('anchor-name');
    if (!nombre) {
      nombre = `--wiki-ancla-${++seq}`;
      ancla.style.setProperty('anchor-name', nombre);
    }
    pop.style.setProperty('position-anchor', nombre);
  } else if (popAbierto(pop)) {
    colocarJunto(pop, ancla.getBoundingClientRect(), modo);
  }
}

/** Abre o cierra un popover anclado; no lo reabre si se acaba de cerrar con el mismo clic (light dismiss). */
export function abrirAnclado(pop: HTMLElement, ancla: HTMLElement): void {
  if (!cerradoEl.has(pop)) {
    cerradoEl.set(pop, 0);
    pop.addEventListener('toggle', (e) => {
      if ((e as ToggleEvent).newState === 'closed') cerradoEl.set(pop, performance.now());
    });
  }
  if (popAbierto(pop)) {
    pop.hidePopover();
    return;
  }
  if (performance.now() - (cerradoEl.get(pop) ?? 0) < 250) return;
  anclar(pop, ancla);
  pop.showPopover();
  anclar(pop, ancla);
}

/** showPopover({source}) (ancla implícita); sin soporte, showPopover() a secas. */
export function mostrarPopover(pop: HTMLElement, source: HTMLElement): void {
  if (popAbierto(pop)) return;
  try {
    (pop.showPopover as (o?: { source?: HTMLElement }) => void).call(pop, { source });
  } catch {
    if (!popAbierto(pop)) pop.showPopover();
  }
}

/** Primer elemento enfocable de un contenedor. */
export function enfocarPrimero(cont: HTMLElement): void {
  cont.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea, button:not(:disabled), [tabindex="0"]')?.focus();
}
