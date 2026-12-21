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
  EstadoLiquidacionMensual, LIQUIDACION_RANGO_MAX_MESES, VibraColaborador, VibraLiquidacionLinea, VibraLiquidacionMensual,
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
  /** Con mesHasta igual es un solo mes (guardar y pagar van por mes). */
  protected mesDesde = hoyMes();
  protected mesHasta = this.mesDesde;
  /** «desde» antes del último cambio. */
  private mesPrevio = this.mesDesde;
  protected readonly rangoError = signal<string | null>(null);
  protected readonly maxMeses = LIQUIDACION_RANGO_MAX_MESES;

  /** Tabla de líneas de un mes: columnas y ancho mínimo (rem). Un rango añade la columna Mes. */
  private static readonly COLUMNAS_LINEAS = 9;
  private static readonly ANCHO_LINEAS = 70;
  private static readonly ANCHO_COL_MES = 9.5;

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
    this.mesDesde = mes;
    this.mesHasta = mes;
    this.mesPrevio = mes;
    this.load();
  }

  /** Con un solo mes elegido, mover «desde» mueve también «hasta». */
  protected cambiarDesde(): void {
    if (this.mesHasta === this.mesPrevio || !this.mesHasta) this.mesHasta = this.mesDesde;
    this.mesPrevio = this.mesDesde;
    this.load();
  }

  /** null si el rango vale; si no, el motivo. */
  private validarRango(): string | null {
    if (this.mesDesde > this.mesHasta) return 'El mes «hasta» no puede ir antes del mes «desde».';
    if (mesesEntre(this.mesDesde, this.mesHasta) > LIQUIDACION_RANGO_MAX_MESES)
      return `Como máximo ${LIQUIDACION_RANGO_MAX_MESES} meses a la vez.`;
    return null;
  }

  /** Mes del resumen dentro del rango elegido. */
  protected enRango(mes: string): boolean {
    return mes >= this.mesDesde && mes <= this.mesHasta;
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
    if (!this.clave || !this.mesDesde || !this.mesHasta) { this.liq.set(null); return; }
    const invalido = this.validarRango();
    this.rangoError.set(invalido);
    if (invalido) { this.liq.set(null); this.loading.set(false); return; }
    this.loading.set(true);
    this.error.set(null);
    this.service.mensual(this.clave, this.mesDesde, this.mesHasta).subscribe({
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
    if (!l?.mes) return;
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
    // Lo que se ve, no lo último elegido
    const l = this.liq();
    if (!l) return;
    this.service.exportMensual(l.clave, l.desde, l.hasta).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        // Mismo nombre que da el servidor (VibraLiquidacionMensualController)
        const periodo = l.desde === l.hasta ? l.desde : `${l.desde}_${l.hasta}`;
        a.href = url; a.download = `liquidacion_vibra_${l.clave.trim().replace(/[^A-Za-z0-9]+/g, '_')}_${periodo}.xlsx`;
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

  /** «Noviembre de 2026» o «Enero de 2026 – Marzo de 2026». */
  protected periodo(l: VibraLiquidacionMensual): string {
    return l.mes ? formatMonthLong(l.mes) : `${formatMonthLong(l.desde)} – ${formatMonthLong(l.hasta)}`;
  }

  /** Meses del rango con algo por estado: una insignia por estado, p. ej. «Pagada: 2» y «Borrador: 1». */
  protected estadosRango(l: VibraLiquidacionMensual): { estado: EstadoLiquidacionMensual; n: number }[] {
    return (['PAGADA', 'GUARDADA', 'BORRADOR'] as const)
      .map((estado) => ({ estado, n: l.meses.filter((m) => m.estado === estado && (m.lineas > 0 || m.id)).length }))
      .filter((e) => e.n > 0);
  }

  protected columnasLineas(l: VibraLiquidacionMensual): number {
    return VibraLiquidacionMensualView.COLUMNAS_LINEAS + (l.mes ? 0 : 1);
  }

  protected anchoLineas(l: VibraLiquidacionMensual): string {
    return `${VibraLiquidacionMensualView.ANCHO_LINEAS + (l.mes ? 0 : VibraLiquidacionMensualView.ANCHO_COL_MES)}rem`;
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

/** Meses de desde a hasta, ambos incluidos (AAAA-MM). */
function mesesEntre(desde: string, hasta: string): number {
  const [ad, md] = desde.split('-').map(Number), [ah, mh] = hasta.split('-').map(Number);
  return (ah - ad) * 12 + (mh - md) + 1;
}
