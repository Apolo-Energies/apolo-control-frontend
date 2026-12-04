import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { StatusBadge } from '../../../shared/components/status-badge/status-badge';
import { TableSkeleton } from '../../../shared/components/table-skeleton/table-skeleton';
import { Icon } from '../../../shared/icons/icon';
import { VibraLoteService } from '../../../core/services/vibra-lote.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/auth/auth.service';
import { VibraLote } from '../../../core/models';
import { formatDateTime } from '../../../shared/utils/format';
import { mensajeError } from '../../../shared/utils/http-error';
import { estadoAltaLabel, estadoAltaTone } from '../altas/vibra-alta-ui';

/** Lote multipunto / multiCIF con sus contratos. */
@Component({
  selector: 'app-vibra-lote',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, StatusBadge, TableSkeleton, Icon, RouterLink],
  templateUrl: './vibra-lote.html',
})
export class VibraLoteView {
  private readonly service = inject(VibraLoteService);
  private readonly notify = inject(NotificationService);
  private readonly auth = inject(AuthService);

  /** :id de la ruta. */
  readonly id = input.required<string>();

  protected readonly lote = signal<VibraLote | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly estadoLabel = estadoAltaLabel;
  protected readonly estadoTone = estadoAltaTone;
  protected readonly fmtDateTime = formatDateTime;
  protected readonly enviando = signal(false);
  protected readonly subtitulo = computed(() => {
    const l = this.lote();
    return l ? (l.tipo === 'MULTICIF' ? 'Firmante: ' : 'Titular: ') + l.titularNombre + (l.titularNif ? ' · ' + l.titularNif : '') : null;
  });
  /** Enviar contratos: administración y operaciones, como en el alta suelta. */
  protected readonly puedeEnviar = computed(() => this.auth.hasRole('admin', 'operaciones'));

  constructor() {
    effect((onCleanup) => {
      this.lote.set(null);
      this.error.set(null);
      const sub = this.service.obtener(this.id()).subscribe({
        next: (l) => this.lote.set(l),
        error: (e: HttpErrorResponse) => this.error.set(mensajeError(e, 'No se pudo cargar el lote')),
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected enviar(l: VibraLote): void {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.service.enviarContratos(l.id).subscribe({
      next: (act) => {
        this.enviando.set(false);
        this.lote.set(act);
        this.notify.success(`Contratos enviados a ${l.email}`);
      },
      error: (e: HttpErrorResponse) => {
        this.enviando.set(false);
        this.notify.error(mensajeError(e, 'No se pudieron enviar los contratos'));
      },
    });
  }
}
