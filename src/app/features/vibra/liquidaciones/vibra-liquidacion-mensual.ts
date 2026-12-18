import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';

import { ActionsMenu, ActionsMenuItem } from '../../../shared/components/actions-menu/actions-menu';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { FormDialog } from '../../../shared/components/form-dialog/form-dialog';
import { StatusBadge, StatusTone } from '../../../shared/components/status-badge/status-badge';
import { TableSkeleton } from '../../../shared/components/table-skeleton/table-skeleton';
import { Icon } from '../../../shared/icons/icon';

import { AuthService } from '../../../core/auth';
import { VibraColaboradorService } from '../../../core/services/vibra-colaborador.service';
import { VibraLiquidacionService } from '../../../core/services/vibra-liquidacion.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  EstadoLiquidacionMensual, VibraColaborador, VibraLiquidacionLinea, VibraLiquidacionMensual,
  VibraLiquidacionResumenMes,
} from '../../../core/models';
import { formatDate, formatEuro, formatMonthLong, hoyIso } from '../../../shared/utils/format';
import { CellTail } from '../../../shared/components/cell-tail/cell-tail';

/** Liquidación de un colaborador y mes (como Kilowy: persona → mes a mes). */
@Component({
  selector: 'app-vibra-liquidacion-mensual',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ActionsMenu, ConfirmDialog, FormDialog, StatusBadge, TableSkeleton, Icon, CellTail],
  templateUrl: './vibra-liquidacion-mensual.html',
})
export class VibraLiquidacionMensualView {
  private readonly service = inject(VibraLiquidacionService);
  private readonly colaboradorService = inject(VibraColaboradorService);
  private readonly notify = inject(NotificationService);
  private readonly auth = inject(AuthService);

  protected readonly isAdmin = this.auth.hasRole('admin');
  protected readonly colaboradores = signal<VibraColaborador[]>([]);
  protected readonly liq = signal<VibraLiquidacionMensual | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly meses = signal<VibraLiquidacionResumenMes[]>([]);
  /** Nombre del colaborador elegido (no espera a que cargue la liquidación). */
  protected readonly nombreColaborador = signal('');
  protected readonly mesesError = signal<string | null>(null);
  protected readonly mesesLoading = signal(false);

  protected clave = '';
  protected mes = hoyMes();

  protected readonly pagarOpen = signal(false);
  protected fechaPago = hoyIso();
  protected readonly hoy = hoyIso();
  protected readonly borrarOpen = signal(false);
  protected readonly masAcciones: ActionsMenuItem[] = [
    { label: 'Borrar liquidación', icon: 'trash', danger: true, action: () => this.borrarOpen.set(true) },
  ];

  protected readonly puedeGuardar = computed(() => {
    const l = this.liq();
    return !!l && l.estado === 'BORRADOR' && l.comisionAlta != null && l.lineas.length > 0 && l.lineasARevisar === 0;
  });

  constructor() {
    this.colaboradorService.list().subscribe({
      next: (c) => this.colaboradores.set(c),
      error: (err: HttpErrorResponse) => {
        this.colaboradores.set([]);
        this.notify.error(err.error?.message ?? 'No se pudo cargar la lista de colaboradores');
      },
    });
  }

  protected cambiarColaborador(): void {
    this.nombreColaborador.set(this.colaboradores().find((c) => c.clave === this.clave)?.nombre ?? this.clave);
    this.meses.set([]);
    this.recargar();
  }

  /** Detalle del mes y tabla de meses. */
  private recargar(): void {
    this.load();
    this.loadMeses();
  }

  /** Abre un mes de la tabla de meses. */
  protected verMes(mes: string): void {
    this.mes = mes;
    this.load();
  }

  private loadMeses(): void {
    const seq = ++this.mesesSeq;
    this.mesesError.set(null);
    if (!this.clave) { this.meses.set([]); this.mesesLoading.set(false); return; }
    this.mesesLoading.set(true);
    this.service.resumenMensual(this.clave).subscribe({
      next: (m) => { if (seq === this.mesesSeq) { this.meses.set(m); this.mesesLoading.set(false); } },
      error: (err: HttpErrorResponse) => {
        if (seq !== this.mesesSeq) return;
        this.meses.set([]);
        this.mesesLoading.set(false);
        this.mesesError.set(err.error?.message ?? 'No se pudo cargar el resumen de meses');
      },
    });
  }

  /** Descarta respuestas que llegan tarde: solo pinta la última petición. */
  private loadSeq = 0;
  private mesesSeq = 0;

  protected load(): void {
    const seq = ++this.loadSeq;
    if (!this.clave || !this.mes) { this.liq.set(null); return; }
    this.loading.set(true);
    this.error.set(null);
    this.service.mensual(this.clave, this.mes).subscribe({
      next: (l) => { if (seq !== this.loadSeq) return; this.liq.set(l); this.loading.set(false); },
      error: (err: HttpErrorResponse) => {
        if (seq !== this.loadSeq) return;
        this.liq.set(null);
        this.error.set(err.error?.message ?? 'Error al calcular la liquidación');
        this.loading.set(false);
      },
    });
  }

  protected guardar(): void {
    // Lo que se ve, no lo último elegido (la carga puede ir por detrás)
    const l = this.liq();
    if (!l) return;
    this.run(this.service.guardarMensual(l.clave, l.mes), 'Liquidación guardada');
  }

  protected pagar(): void {
    const id = this.liq()?.id;
    if (!id) return;
    this.run(this.service.pagarMensual(id, this.fechaPago), 'Liquidación marcada como pagada', () => this.pagarOpen.set(false));
  }

  protected borrar(): void {
    const id = this.liq()?.id;
    if (!id) return;
    this.busy.set(true);
    this.service.borrarMensual(id).subscribe({
      next: () => { this.busy.set(false); this.borrarOpen.set(false); this.notify.success('Liquidación borrada'); this.recargar(); },
      error: (err: HttpErrorResponse) => { this.busy.set(false); this.borrarOpen.set(false); this.notify.error(err.error?.message ?? 'No se pudo borrar'); this.recargar(); },
    });
  }

  protected exportar(): void {
    this.service.exportMensual(this.clave, this.mes).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        // Mismo nombre que da el servidor (VibraLiquidacionMensualController)
        a.href = url; a.download = `liquidacion_vibra_${this.clave.trim().replace(/[^A-Za-z0-9]+/g, '_')}_${this.mes}.xlsx`;
        document.body.appendChild(a); a.click();
        document.body.removeChild(a); URL.revokeObjectURL(url);
      },
      error: () => this.notify.error('Error al descargar Excel'),
    });
  }

  private run(obs: Observable<VibraLiquidacionMensual>, ok: string, after?: () => void): void {
    this.busy.set(true);
    obs.subscribe({
      next: (l) => { this.busy.set(false); this.liq.set(l); after?.(); this.notify.success(ok); this.loadMeses(); },
      // 409: otro usuario la cambió; se recarga para ver el estado real
      error: (err: HttpErrorResponse) => { this.busy.set(false); this.notify.error(err.error?.message ?? 'Error'); this.recargar(); },
    });
  }

  protected tipo(l: VibraLiquidacionLinea): string {
    return l.tipo === 'ANIVERSARIO' ? `Renovación (${l.aniversario}º año)` : l.tipo === 'ALTA' ? 'Alta' : 'Baja';
  }

  protected estadoTone(estado: EstadoLiquidacionMensual): StatusTone {
    return estado === 'PAGADA' ? 'success' : estado === 'GUARDADA' ? 'info' : 'neutral';
  }

  protected estadoLabel(estado: EstadoLiquidacionMensual): string {
    return estado === 'PAGADA' ? 'Pagada' : estado === 'GUARDADA' ? 'Guardada' : 'Borrador';
  }

  protected pagada(m: VibraLiquidacionResumenMes): boolean {
    return m.estado === 'PAGADA';
  }

  protected readonly eur = formatEuro;
  protected readonly fecha = formatDate;
  protected readonly mesLargo = formatMonthLong;
}

function hoyMes(): string {
  return hoyIso().slice(0, 7);
}
