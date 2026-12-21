import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { FormDialog } from '../form-dialog/form-dialog';

/**
 * Pide el motivo al pasar un impago a «Incidencia». El motivo es obligatorio:
 * queda en el historial de estados y como motivo actual del impago.
 *
 * Uso:
 *   <app-incidencia-dialog [open]="!!incidenciaRow()" [cliente]="incidenciaRow()?.nombreCliente"
 *     (confirm)="confirmIncidencia($event)" (cancel)="cancelIncidencia()" />
 */
@Component({
  selector: 'app-incidencia-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormDialog],
  template: `
    <app-form-dialog
      [open]="open()"
      title="Pasar a Incidencia"
      icon="alert-triangle"
      [saving]="saving()"
      [canSave]="valido()"
      saveLabel="Guardar incidencia"
      (save)="guardar()"
      (cancel)="cancel.emit()">
      <div class="space-y-2 py-1">
        @if (cliente()) {
          <p class="text-sm text-muted-foreground">{{ cliente() }}</p>
        }
        <label for="incidencia-motivo" class="block text-sm font-medium text-foreground">Motivo *</label>
        <textarea id="incidencia-motivo" rows="4" maxlength="2000"
          [value]="motivo()"
          (input)="motivo.set($any($event.target).value)"
          placeholder="Explica qué ocurre con este impago"
          class="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground
                 focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y"></textarea>
        <p class="text-xs text-muted-foreground">Se guarda en el historial de estados del impago.</p>
      </div>
    </app-form-dialog>
  `,
})
export class IncidenciaDialog {
  readonly open = input.required<boolean>();
  readonly cliente = input<string | null | undefined>(null);
  /** Motivo con el que se abre (p. ej. el actual, para cambiarlo). */
  readonly motivoInicial = input<string | null | undefined>(null);
  readonly saving = input<boolean>(false);

  readonly confirm = output<string>();
  readonly cancel = output<void>();

  protected readonly motivo = signal('');
  protected readonly valido = computed(() => this.motivo().trim().length > 0);

  constructor() {
    // Cada vez que se abre, empieza con el motivo inicial (o vacío).
    effect(() => {
      if (this.open()) this.motivo.set(this.motivoInicial() ?? '');
    });
  }

  protected guardar(): void {
    const m = this.motivo().trim();
    if (m) this.confirm.emit(m);
  }
}
