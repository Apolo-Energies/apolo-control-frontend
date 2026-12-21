import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../../../../shared/icons/icon';
import { WikiFecha, WikiValor } from '../../data/wiki.models';
import { WikiAutofocus } from '../../wiki-autofocus.directive';

const hoy = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Editor de fecha: inicio, «Fecha de fin» e «Incluir hora». */
@Component({
  selector: 'wiki-editor-fecha',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiAutofocus],
  template: `
    @let f = fecha();
    <div class="campos">
      <label class="campo">
        <span class="sr-only">{{ f.fin !== null ? 'Fecha de inicio' : 'Fecha' }}</span>
        <input class="wiki-input" wikiAutofocus [type]="f.conHora ? 'datetime-local' : 'date'" [value]="campo(f.inicio)"
          (change)="poner({ inicio: $any($event.target).value })" />
      </label>
      @if (f.fin !== null) {
        <label class="campo">
          <span class="sr-only">Fecha de fin</span>
          <input class="wiki-input" [type]="f.conHora ? 'datetime-local' : 'date'" [value]="campo(f.fin)"
            (change)="poner({ fin: $any($event.target).value || null })" />
        </label>
      }
    </div>
    <label class="interruptor">
      <span>Fecha de fin</span>
      <input type="checkbox" switch [checked]="f.fin !== null" (change)="alternarFin($any($event.target).checked)" />
    </label>
    <label class="interruptor">
      <span>Incluir hora</span>
      <input type="checkbox" switch [checked]="f.conHora" (change)="alternarHora($any($event.target).checked)" />
    </label>
    <hr />
    <button type="button" class="wiki-opcion" (click)="borrar()"><ui-icon name="trash" [size]="16" /> Borrar</button>
  `,
  styles: [`
    :host { display: block; width: 260px; }
    .campos { display: grid; gap: 6px; padding: 4px 2px 8px; }
    .interruptor { display: flex; align-items: center; justify-content: space-between; min-height: 30px; padding: 0 8px; border-radius: 4px; cursor: pointer; }
    .interruptor:hover { background: var(--wiki-hover); }
    hr { margin: 6px 0; border: 0; border-top: 1px solid var(--wiki-borde); }
  `],
})
export class WikiEditorFecha {
  readonly valor = input<WikiValor | undefined>(null);
  readonly cambio = output<WikiValor>();

  protected readonly fecha = computed<WikiFecha>(() => {
    const v = this.valor();
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as WikiFecha;
    if (typeof v === 'string' && v) return { inicio: v, fin: null, conHora: v.length > 10 };
    return { inicio: '', fin: null, conHora: false };
  });

  /** Valor para el input según tenga hora o no. */
  protected campo(v: string | null): string {
    if (!v) return '';
    return this.fecha().conHora ? (v.length > 10 ? v.slice(0, 16) : `${v}T09:00`) : v.slice(0, 10);
  }

  protected poner(cambios: Partial<WikiFecha>): void {
    const f = { ...this.fecha(), ...cambios };
    if (!f.inicio) {
      this.cambio.emit(null);
      return;
    }
    this.cambio.emit(f);
  }

  protected alternarFin(con: boolean): void {
    const f = this.fecha();
    this.poner({ inicio: f.inicio || this.sinHora(hoy()), fin: con ? f.inicio || this.sinHora(hoy()) : null });
  }

  protected alternarHora(con: boolean): void {
    const f = this.fecha();
    const conv = (v: string | null) => (!v ? v : con ? (v.length > 10 ? v : `${v}T09:00`) : v.slice(0, 10));
    this.cambio.emit({ inicio: conv(f.inicio || hoy())!, fin: conv(f.fin), conHora: con });
  }

  protected borrar(): void {
    this.cambio.emit(null);
  }

  private sinHora(d: string): string {
    return this.fecha().conHora ? `${d}T09:00` : d;
  }
}
