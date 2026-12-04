import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { FormDialog } from '../../../shared/components/form-dialog/form-dialog';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { StatusBadge } from '../../../shared/components/status-badge/status-badge';
import { TableSkeleton } from '../../../shared/components/table-skeleton/table-skeleton';
import { Icon } from '../../../shared/icons/icon';
import { AuthService } from '../../../core/auth';
import { VibraPuntoService } from '../../../core/services/vibra-punto.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  CONTROL_POTENCIA_LABEL, ControlPotenciaVibra, IMPUESTO_ELECTRICO_LABEL, ImpuestoElectricoVibra, PROCEDENCIA_LECTURA_LABEL,
  PERIODOS, ProcedenciaLecturaVibra, TARIFAS_ACCESO, TIPOS_VIA, TIPO_SUMINISTRO_VIBRA_LABEL, VibraPuntoCondicion,
  VibraPuntoFicha, VibraPuntoLectura, direccionPayload, hayNumerosMal, periodosPotencia,
} from '../../../core/models';
import { formatDate, formatFullDecimal, hoyIso, parseDecimal } from '../../../shared/utils/format';
import { mensajeError } from '../../../shared/utils/http-error';
import { estadoAltaLabel, estadoAltaTone } from '../altas/vibra-alta-ui';

/** Ficha de un punto de suministro (como la de Kilowy). */
@Component({
  selector: 'app-vibra-punto-ficha',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, PageHeader, FormDialog, ConfirmDialog, StatusBadge, TableSkeleton, Icon],
  templateUrl: './vibra-punto-ficha.html',
})
export class VibraPuntoFichaView {
  private readonly service = inject(VibraPuntoService);
  private readonly notify = inject(NotificationService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;

  /** :id de la ruta. */
  readonly id = input.required<string>();

  protected readonly ficha = signal<VibraPuntoFicha | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly guardando = signal(false);
  protected readonly errorDialogo = signal<string | null>(null);
  protected readonly puedeEditar = computed(() => this.auth.hasRole('admin', 'operaciones'));

  protected readonly periodos = PERIODOS;
  protected readonly tiposVia = TIPOS_VIA;
  protected readonly tarifas = TARIFAS_ACCESO;
  protected readonly controlLabel = CONTROL_POTENCIA_LABEL;
  protected readonly ieLabel = IMPUESTO_ELECTRICO_LABEL;
  protected readonly procedenciaLabel = PROCEDENCIA_LECTURA_LABEL;
  protected readonly procedencias = Object.keys(PROCEDENCIA_LECTURA_LABEL) as ProcedenciaLecturaVibra[];
  protected readonly tipoSuministro = TIPO_SUMINISTRO_VIBRA_LABEL;
  protected readonly estadoLabel = estadoAltaLabel;
  protected readonly estadoTone = estadoAltaTone;
  protected readonly fmtDate = formatDate;
  protected readonly hoy = hoyIso();

  /** Columnas de lecturas: las decide el back según la tarifa vigente. */
  protected readonly nLecturas = computed(() => this.ficha()?.periodosLectura ?? 6);

  // Diálogos
  protected readonly dialogo = signal<'direccion' | 'condiciones' | 'lectura' | null>(null);
  protected readonly borrar = signal<VibraPuntoLectura | null>(null);

  protected readonly dirForm = this.fb.group({
    tipoVia: ['Calle'], via: [''], numero: [''], escalera: [''], piso: [''], puerta: [''], cp: [''], poblacion: [''], provincia: [''],
  });
  protected readonly condForm = this.fb.group({
    desde: [hoyIso()], tarifaAcceso: ['2.0TD'], controlPotencia: ['' as ControlPotenciaVibra | ''],
    impuestoElectrico: ['' as ImpuestoElectricoVibra | ''], potencias: this.fb.array(PERIODOS.map(() => '')),
    alquilerContadorDia: [''], consumoAnual: [''],
  });
  protected readonly lecForm = this.fb.group({
    fecha: [hoyIso()], procedencia: ['REAL' as ProcedenciaLecturaVibra], activa: this.fb.array(PERIODOS.map(() => '')),
  });

  private readonly tarifaCond = signal('2.0TD');
  protected readonly nPotencias = computed(() => periodosPotencia(this.tarifaCond()));

  constructor() {
    effect((onCleanup) => {
      this.ficha.set(null);
      this.error.set(null);
      const sub = this.service.ficha(this.id()).subscribe({
        next: (f) => this.ficha.set(f),
        error: (e: HttpErrorResponse) => this.error.set(mensajeError(e, 'No se pudo cargar el punto de suministro')),
      });
      onCleanup(() => sub.unsubscribe());
    });
    this.condForm.controls.tarifaAcceso.valueChanges.subscribe((t) => this.tarifaCond.set(t));
  }

  protected potencias(c: VibraPuntoCondicion | null): string {
    if (!c) return '—';
    const p = c.potencias.map((v, i) => (v == null ? null : `P${i + 1} ${formatFullDecimal(v)}`)).filter(Boolean);
    return p.length ? p.join(' · ') : '—';
  }

  protected readonly num = formatFullDecimal;

  /** «2.0TD · P1 3,45 · P2 3,45 kW · alquiler 0,05 €/día · Ana» */
  protected resumen(h: VibraPuntoCondicion): string {
    return [h.tarifaAcceso, this.potencias(h) + ' kW',
      h.alquilerContadorDia != null ? `alquiler ${formatFullDecimal(h.alquilerContadorDia)} €/día` : null, h.creadoPor]
      .filter(Boolean).join(' · ');
  }

  /** Para un input: número con coma decimal o vacío. */
  private texto(v: number | null | undefined): string {
    return v == null ? '' : String(v).replace('.', ',');
  }

  // ── Dirección ──────────────────────────────────────────────

  protected abrirDireccion(f: VibraPuntoFicha): void {
    const d = f.direccion;
    // Importado de Kilowy sin desglose: el back manda la línea en «vía» y sin tipo de vía
    this.dirForm.reset({
      tipoVia: d.tipoVia ?? '', via: d.via ?? '', numero: d.numero ?? '',
      escalera: d.escalera ?? '', piso: d.piso ?? '', puerta: d.puerta ?? '', cp: d.cp ?? '', poblacion: d.poblacion ?? '',
      provincia: d.provincia ?? '',
    });
    this.abrir('direccion');
  }

  protected guardarDireccion(): void {
    this.enviar(this.service.direccion(this.id(), direccionPayload(this.dirForm.getRawValue())), 'Dirección guardada');
  }

  // ── Condiciones ────────────────────────────────────────────

  protected abrirCondiciones(f: VibraPuntoFicha): void {
    const c = f.vigente;
    const tarifa = c?.tarifaAcceso ?? '2.0TD';
    this.tarifaCond.set(tarifa);
    this.condForm.reset({
      desde: hoyIso(), tarifaAcceso: tarifa, controlPotencia: c?.controlPotencia ?? '', impuestoElectrico: c?.impuestoElectrico ?? '',
      potencias: PERIODOS.map((_, i) => this.texto(c?.potencias[i])),
      alquilerContadorDia: this.texto(c?.alquilerContadorDia), consumoAnual: this.texto(c?.consumoAnual),
    });
    this.abrir('condiciones');
  }

  protected guardarCondiciones(): void {
    const v = this.condForm.getRawValue();
    const potencias = v.potencias.slice(0, this.nPotencias()).map(parseDecimal);
    const alquiler = parseDecimal(v.alquilerContadorDia);
    const consumo = parseDecimal(v.consumoAnual);
    if (hayNumerosMal([...potencias, alquiler, consumo])) {
      this.errorDialogo.set('Revisa los números: alguno no es válido');
      return;
    }
    if (potencias[0] == null) { this.errorDialogo.set('Falta la potencia P1'); return; }
    this.enviar(this.service.condiciones(this.id(), {
      desde: v.desde, tarifaAcceso: v.tarifaAcceso, controlPotencia: v.controlPotencia || null,
      impuestoElectrico: v.impuestoElectrico || null, potencias, alquilerContadorDia: alquiler, consumoAnual: consumo,
    }), 'Condiciones cambiadas');
  }

  // ── Lecturas ───────────────────────────────────────────────

  protected abrirLectura(): void {
    this.lecForm.reset({ fecha: hoyIso(), procedencia: 'REAL', activa: PERIODOS.map(() => '') });
    this.abrir('lectura');
  }

  protected guardarLectura(): void {
    const v = this.lecForm.getRawValue();
    const activa = v.activa.slice(0, this.nLecturas()).map(parseDecimal);
    if (hayNumerosMal(activa)) { this.errorDialogo.set('Revisa los números: alguno no es válido'); return; }
    if (activa[0] == null) { this.errorDialogo.set('Falta la lectura de P1'); return; }
    this.guardando.set(true);
    this.service.anadirLectura(this.id(), { fecha: v.fecha, procedencia: v.procedencia, activa }).subscribe({
      next: (r) => {
        this.guardando.set(false);
        this.dialogo.set(null);
        if (r.aviso) this.notify.warn(r.aviso); else this.notify.success('Lectura guardada');
        this.recargar();
      },
      error: (e: HttpErrorResponse) => { this.guardando.set(false); this.errorDialogo.set(mensajeError(e, 'No se pudo guardar la lectura')); },
    });
  }

  protected confirmarBorrado(): void {
    const l = this.borrar();
    if (!l) return;
    this.guardando.set(true);
    this.service.borrarLectura(this.id(), l.id).subscribe({
      next: () => { this.guardando.set(false); this.borrar.set(null); this.notify.success('Lectura borrada'); this.recargar(); },
      error: (e: HttpErrorResponse) => { this.guardando.set(false); this.borrar.set(null); this.notify.error(mensajeError(e, 'No se pudo borrar')); },
    });
  }

  // ── Comunes ────────────────────────────────────────────────

  private abrir(d: 'direccion' | 'condiciones' | 'lectura'): void {
    this.errorDialogo.set(null);
    this.dialogo.set(d);
  }

  private enviar(obs: Observable<VibraPuntoFicha>, ok: string): void {
    this.guardando.set(true);
    this.errorDialogo.set(null);
    obs.subscribe({
      next: (f) => { this.guardando.set(false); this.dialogo.set(null); this.ficha.set(f); this.notify.success(ok); },
      error: (e: HttpErrorResponse) => { this.guardando.set(false); this.errorDialogo.set(mensajeError(e, 'No se pudo guardar')); },
    });
  }

  private recargar(): void {
    this.service.ficha(this.id()).subscribe({ next: (f) => this.ficha.set(f) });
  }
}
