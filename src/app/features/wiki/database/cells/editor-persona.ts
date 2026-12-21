import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { ciclar, normalizar } from '../../data/texto';
import { WikiPersona, WikiValor } from '../../data/wiki.models';
import { WikiAutofocus } from '../../wiki-autofocus.directive';
import { WikiBases } from '../wiki-bases';
import { WikiPastilla } from './pastilla';

let seq = 0;

/** Editor de persona: usuarios de Control o un nombre libre. */
@Component({
  selector: 'wiki-editor-persona',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WikiAutofocus, WikiPastilla],
  template: `
    <div class="caja">
      @for (x of actuales(); track $index) {
        <wiki-pastilla [nombre]="x.nombre || x.email || '?'" [quitable]="true" (quitar)="quitar($index)" />
      }
      <input class="buscar" wikiAutofocus type="text" placeholder="Busca una persona o escribe un nombre"
        role="combobox" aria-autocomplete="list" aria-expanded="true" [attr.aria-controls]="id" aria-label="Buscar persona"
        [attr.aria-activedescendant]="opciones().length ? id + '-' + activo() : null"
        [value]="q()" (input)="q.set($any($event.target).value); activo.set(0)" (keydown)="tecla($event)" />
    </div>
    <ul class="lista" role="listbox" [id]="id" aria-label="Personas">
      @for (o of opciones(); track $index; let i = $index) {
        <li role="option" class="wiki-opcion" [id]="id + '-' + i" [attr.aria-selected]="i === activo()"
          (click)="elegir(o)" (pointermove)="activo.set(i)">
          <span class="avatar" aria-hidden="true">{{ (o.nombre || '?').charAt(0).toUpperCase() }}</span>
          <span class="texto">
            {{ o.email ? o.nombre : 'Añadir «' + o.nombre + '»' }}
            @if (o.email) { <span class="wiki-opcion-desc">{{ o.email }}</span> }
          </span>
        </li>
      } @empty {
        <li class="wiki-pop-titulo">Escribe para buscar</li>
      }
    </ul>
  `,
  styles: [`
    :host { display: block; width: 320px; }
    .caja {
      display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 34px; margin: -6px -6px 4px; padding: 6px 9px;
      border-bottom: 1px solid var(--wiki-borde); background: var(--wiki-hover);
    }
    .buscar { flex: 1; min-width: 120px; border: 0; background: none; color: inherit; font-size: 14px; outline: none; }
    .lista { margin: 0; padding: 0; list-style: none; max-height: 280px; overflow-y: auto; }
    .texto { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .avatar {
      display: grid; place-items: center; flex: none; width: 22px; height: 22px; border-radius: 50%;
      background: var(--wiki-bg-gray); color: var(--wiki-color-gray); font-size: 11px; font-weight: 600;
    }
  `],
})
export class WikiEditorPersona {
  private readonly bases = inject(WikiBases);

  readonly valor = input<WikiValor | undefined>(null);
  readonly cambio = output<WikiValor>();

  protected readonly id = `wiki-persona-${++seq}`;
  protected readonly q = signal('');
  protected readonly activo = signal(0);

  protected readonly actuales = computed(() =>
    (Array.isArray(this.valor()) ? (this.valor() as WikiPersona[]) : []).filter((x) => x && typeof x === 'object'),
  );

  protected readonly opciones = computed<WikiPersona[]>(() => {
    const q = normalizar(this.q());
    const ya = new Set(this.actuales().map((x) => x.email?.toLowerCase()).filter(Boolean));
    const usuarios = this.bases
      .usuarios()
      .filter((u) => !ya.has(u.email.toLowerCase()) && (!q || normalizar(u.nombre).includes(q) || normalizar(u.email).includes(q)))
      .slice(0, 30)
      .map((u) => ({ email: u.email, nombre: u.nombre }));
    const libre = this.q().trim();
    return libre ? [...usuarios, { email: null, nombre: libre }] : usuarios;
  });

  constructor() {
    this.bases.cargarUsuarios();
  }

  protected tecla(e: KeyboardEvent): void {
    const n = this.opciones().length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (n) this.activo.update((i) => ciclar(i, e.key === 'ArrowDown' ? 1 : -1, n));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = this.opciones()[this.activo()];
      if (o) this.elegir(o);
    } else if (e.key === 'Backspace' && !this.q() && this.actuales().length) {
      this.quitar(this.actuales().length - 1);
    }
  }

  protected elegir(o: WikiPersona): void {
    this.q.set('');
    this.activo.set(0);
    this.cambio.emit([...this.actuales(), o]);
  }

  protected quitar(i: number): void {
    const lista = this.actuales().filter((_, j) => j !== i);
    this.cambio.emit(lista.length ? lista : null);
  }
}
