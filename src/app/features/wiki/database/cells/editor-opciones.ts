import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { Icon } from '../../../../shared/icons/icon';
import { ciclar, normalizar } from '../../data/texto';
import { WikiOpcion, WikiPropiedad, WikiValor } from '../../data/wiki.models';
import { WikiAutofocus } from '../../wiki-autofocus.directive';
import { GRUPOS_ESTADO, colorAlAzar, conOpcion } from '../propiedad-tipos';
import { opcionDe, opcionesOrdenadas } from '../vista-motor';
import { WikiBases } from '../wiki-bases';
import { WikiPastilla } from './pastilla';

interface Item {
  opcion: WikiOpcion | null;
  /** Título de grupo de estado antes de este item. */
  cabecera: string | null;
}

let seq = 0;

/** Editor de select, multiselect y estado: buscador, opciones con color y «Crear …». */
@Component({
  selector: 'wiki-editor-opciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiAutofocus, WikiPastilla],
  template: `
    <div class="caja">
      @for (id of seleccion(); track id) {
        <wiki-pastilla [nombre]="opcion(id)?.nombre ?? id" [color]="opcion(id)?.color ?? 'default'"
          [estado]="propiedad().tipo === 'estado'" [quitable]="true" (quitar)="quitar(id)" />
      }
      <input class="buscar" wikiAutofocus type="text" [placeholder]="seleccion().length ? '' : 'Busca o crea una opción'"
        role="combobox" aria-autocomplete="list" aria-expanded="true" [attr.aria-controls]="id" [attr.aria-label]="'Opciones de ' + propiedad().nombre"
        [attr.aria-activedescendant]="items().length ? id + '-' + activo() : null"
        [value]="q()" (input)="q.set($any($event.target).value); activo.set(0)" (keydown)="tecla($event)" />
    </div>
    <div class="wiki-pop-titulo">{{ multi() ? 'Selecciona opciones o crea una' : 'Selecciona una opción o crea una' }}</div>
    <ul class="lista" role="listbox" [id]="id" [attr.aria-multiselectable]="multi()" [attr.aria-label]="propiedad().nombre">
      @for (it of items(); track it.opcion?.id ?? 'crear'; let i = $index) {
        @if (it.cabecera) { <li role="presentation" class="wiki-pop-titulo">{{ it.cabecera }}</li> }
        <li role="option" class="wiki-opcion" [id]="id + '-' + i" [attr.aria-selected]="i === activo()"
          (click)="elegirItem(it)" (pointermove)="activo.set(i)">
          @if (it.opcion; as o) {
            <wiki-pastilla [nombre]="o.nombre" [color]="o.color" [estado]="propiedad().tipo === 'estado'" />
            @if (seleccion().includes(o.id)) { <ui-icon class="check" name="check" [size]="14" /> }
          } @else {
            <span class="crear">Crear</span> <wiki-pastilla [nombre]="q().trim()" [color]="colorNuevo" />
          }
        </li>
      } @empty {
        <li class="wiki-pop-titulo">Sin opciones</li>
      }
    </ul>
  `,
  styles: [`
    :host { display: block; width: 300px; }
    .caja {
      display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 34px; margin: -6px -6px 4px; padding: 6px 9px;
      border-bottom: 1px solid var(--wiki-borde); background: var(--wiki-hover);
    }
    .buscar { flex: 1; min-width: 80px; border: 0; background: none; color: inherit; font-size: 14px; outline: none; }
    .lista { margin: 0; padding: 0; list-style: none; max-height: 300px; overflow-y: auto; }
    .check { margin-inline-start: auto; color: var(--wiki-suave); }
    .crear { color: var(--wiki-suave); }
  `],
})
export class WikiEditorOpciones {
  private readonly bases = inject(WikiBases);

  readonly propiedad = input.required<WikiPropiedad>();
  readonly valor = input<WikiValor | undefined>(null);
  readonly baseDatosId = input.required<string>();
  readonly cambio = output<WikiValor>();
  /** Se eligió en un select: cerrar. */
  readonly listo = output<void>();

  protected readonly id = `wiki-opciones-${++seq}`;
  protected readonly q = signal('');
  protected readonly activo = signal(0);
  protected readonly colorNuevo = colorAlAzar();

  protected readonly multi = computed(() => this.propiedad().tipo === 'multiselect');
  protected readonly seleccion = computed(() => {
    const v = this.valor();
    const ids = Array.isArray(v) ? (v as string[]) : typeof v === 'string' && v ? [v] : [];
    return ids.map((x) => opcionDe(this.propiedad(), x)?.id ?? x);
  });

  protected readonly items = computed<Item[]>(() => {
    const p = this.propiedad();
    const q = normalizar(this.q());
    const ops = opcionesOrdenadas(p).filter((o) => !q || normalizar(o.nombre).includes(q));
    const grupoDe = new Map<string, string>();
    if (p.tipo === 'estado') for (const { clave, nombre } of GRUPOS_ESTADO) for (const id of p.config?.grupos?.[clave] ?? []) grupoDe.set(id, nombre);
    let previo: string | null = null;
    const out: Item[] = ops.map((o) => {
      const g = grupoDe.get(o.id) ?? null;
      const cabecera = g && g !== previo ? g : null;
      previo = g;
      return { opcion: o, cabecera };
    });
    const exacta = ops.some((o) => normalizar(o.nombre) === q);
    if (q && !exacta) out.push({ opcion: null, cabecera: null });
    return out;
  });

  protected opcion(id: string): WikiOpcion | undefined {
    return opcionDe(this.propiedad(), id);
  }

  protected tecla(e: KeyboardEvent): void {
    const n = this.items().length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (n) this.activo.update((i) => ciclar(i, e.key === 'ArrowDown' ? 1 : -1, n));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = this.items()[this.activo()];
      if (it) void this.elegirItem(it);
    } else if (e.key === 'Backspace' && !this.q() && this.seleccion().length) {
      this.quitar(this.seleccion().at(-1)!);
    }
  }

  protected async elegirItem(it: Item): Promise<void> {
    const o = it.opcion ?? (await this.crear());
    if (!o) return;
    this.q.set('');
    this.activo.set(0);
    if (this.multi()) {
      const sel = this.seleccion();
      this.cambio.emit(sel.includes(o.id) ? sel.filter((x) => x !== o.id) : [...sel, o.id]);
    } else {
      this.cambio.emit(o.id);
      this.listo.emit();
    }
  }

  protected quitar(id: string): void {
    this.cambio.emit(this.multi() ? this.seleccion().filter((x) => x !== id) : null);
  }

  /** Añade una opción con el texto buscado a la propiedad. */
  private async crear(): Promise<WikiOpcion | null> {
    const p = this.propiedad();
    const nombre = this.q().trim();
    if (!nombre) return null;
    const nueva: WikiOpcion = { id: crypto.randomUUID(), nombre, color: this.colorNuevo };
    const ok = await this.bases.guardarPropiedad(this.baseDatosId(), p.id, { config: conOpcion(p, nueva) });
    return ok ? nueva : null;
  }
}
