import {
  ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule, ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, catchError, map, of, skip, tap, throwError } from 'rxjs';
import { PageHeader } from '../../../shared/components/page-header/page-header';
import { TableSkeleton } from '../../../shared/components/table-skeleton/table-skeleton';
import { StatusBadge, StatusTone } from '../../../shared/components/status-badge/status-badge';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { FormDialog } from '../../../shared/components/form-dialog/form-dialog';
import { IncidenciaDialog } from '../../../shared/components/incidencia-dialog/incidencia-dialog';
import { KpiCard } from '../../../shared/components/kpi-card/kpi-card';
import { Icon, IconName } from '../../../shared/icons/icon';

import { GestionImpagoService } from '../../../core/services/gestion-impago.service';
import { NotificationService } from '../../../core/services/notification.service';
import { GlobalLoadingService } from '../../../core/services/global-loading.service';
import { MasterDataService } from '../../../core/services/master-data.service';
import {
  GestionImpago, GestionImpagoPayload, GestionImpagoFilter,
  GestionImpagoCliente,
  GestionImpagoActualizarEstadoPayload,
  GestionImpagoTotales,
  EstadoGestionImpago, PrioridadGestionImpago,
  ESTADO_GESTION_IMPAGO_VALUES, ESTADO_GESTION_IMPAGO_LABEL,
  PRIORIDAD_GESTION_IMPAGO_LABEL, Page,
  Customer,
  Empresa, EMPRESA_VALUES, EMPRESA_LABEL,
} from '../../../core/models';
import { ContactoFormComponent, ContactoFormValue, emptyContactoForm } from '../contacto-form/contacto-form';
import { GestionImpagoClienteService } from '../../../core/services/gestion-impago-cliente.service';
import { ListStateService } from '../../../core/services/list-state.service';
import * as XLSX from 'xlsx';

interface ImportRow {
  idx: number;
  clienteNombre: string;
  clienteId?: string;           // ID en GestionImpagoCliente (ya existe)
  crmClientData?: {             // Datos del cliente CRM (se creará en deudores al confirmar)
    nombre: string;
    nif?: string | null;
    email?: string | null;
    telefono?: string | null;
  };
  numeroFactura?: string;
  importe?: number;
  parcialPagado?: number;
  fechaVencimiento?: string;
  fechaDevolucion?: string;
  estado?: EstadoGestionImpago;
  prioridad?: PrioridadGestionImpago;
  colaborador?: string;
  motivoDevolucion?: string;
  observaciones?: string;
  error?: string;
  ok: boolean;
}

/** Misma regla que Nif.normalizar del backend. */
const normalizarNif = (nif?: string | null) => (nif ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

/** Sin acentos, en minúsculas y con espacios simples. */
const normalizarNombre = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/** Un deudor por cliente: por NIF y, si no hay, por nombre. */
const claveCliente = (c: { nombre: string; nif?: string | null }) => {
  const nif = normalizarNif(c.nif);
  return nif ? `nif:${nif}` : `nombre:${normalizarNombre(c.nombre)}`;
};

interface ImportMapping {
  cliente:          string;
  nif:              string;
  clienteId:        string;
  numeroFactura:    string;
  importe:          string;
  parcialPagado:    string;
  fechaVencimiento: string;
  fechaDevolucion:  string;
  estado:           string;
  prioridad:        string;
  colaborador:      string;
  motivoDevolucion: string;
  observaciones:    string;
}

function extractMessage(err: HttpErrorResponse): string {
  return (err.error as { message?: string })?.message ?? err.message ?? 'Error inesperado';
}

type RangeId = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';
interface RangeOption { id: RangeId; label: string; }

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
function toIsoWeek(date: Date): string {
  const d = new Date(date);
  d.setDate(d.getDate() + 4 - (d.getDay() || 7));
  const year = d.getFullYear();
  const jan1 = new Date(year, 0, 1);
  const week = Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}
function toIsoMonth(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
function weekBounds(isoWeek: string): { start: Date; end: Date } {
  const [yearStr, wStr] = isoWeek.split('-W');
  const year = +yearStr, week = +wStr;
  const jan4 = new Date(year, 0, 4);
  const dow = jan4.getDay() || 7;
  const mondayW1 = new Date(jan4);
  mondayW1.setDate(jan4.getDate() - dow + 1);
  const start = new Date(mondayW1);
  start.setDate(mondayW1.getDate() + (week - 1) * 7);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start, end };
}
function formatDayMonth(d: Date): string {
  const months = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

function estadoToneFn(estado: EstadoGestionImpago): StatusTone {
  switch (estado) {
    case 'pagado':          return 'success';
    case 'va_a_pagar':      return 'info';
    case 'aviso_corte':     return 'warning';
    case 'cortado':         return 'danger';
    case 'ovc':             return 'purple';
    case 'demanda':         return 'danger';
    case 'credit_back':     return 'info';
    case 'perdidos':        return 'danger';
    case 'incidencia':      return 'warning';
    case 'nuevo':           return 'neutral';
    default:                return 'neutral';
  }
}

function prioridadToneFn(prioridad: PrioridadGestionImpago): StatusTone {
  switch (prioridad) {
    case 'urgente': return 'danger';
    case 'alta':    return 'warning';
    case 'media':   return 'info';
    default:        return 'neutral';
  }
}

@Component({
  selector: 'app-unpaid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeader, TableSkeleton, StatusBadge, Pagination, FormDialog,
    KpiCard, Icon, FormsModule, ReactiveFormsModule, RouterLink,
    ContactoFormComponent, IncidenciaDialog,
  ],
  templateUrl: './unpaid.html',
})
export class Unpaid implements OnDestroy {
  private readonly service        = inject(GestionImpagoService);
  private readonly clienteService = inject(GestionImpagoClienteService);
  private readonly notify         = inject(NotificationService);
  private readonly globalLoading  = inject(GlobalLoadingService);
  private readonly fb             = inject(FormBuilder);
  private readonly listState      = inject(ListStateService);
  private readonly route          = inject(ActivatedRoute);
  protected readonly masterData   = inject(MasterDataService);

  // ── List state ────────────────────────────────────────────────────────────
  protected readonly loading       = signal(false);
  protected readonly result        = signal<Page<GestionImpago> | null>(null);
  protected readonly totalesData   = signal<GestionImpagoTotales | null>(null);
  protected readonly error         = signal<string | null>(null);
  protected readonly page          = signal(0);
  protected readonly size          = signal(20);

  // ── Filters ───────────────────────────────────────────────────────────────
  protected q                   = '';
  protected estadoFilter:        EstadoGestionImpago | '' = '';
  protected clienteActivoFilter: 'activo' | 'baja' | 'cortado' | '' = '';
  protected pagadoFilter:        'pagado' | 'no_pagado' | '' = '';
  protected empresaFilter:       Empresa | '' = '';
  protected delegacionFilter                               = '';
  protected readonly delegacionQuery                       = signal('');
  protected readonly delegacionDropdownOpen                = signal(false);
  protected readonly filteredDelegaciones = computed(() => {
    const q = this.delegacionQuery().trim().toLowerCase();
    const all = this.masterData.delegacionesActivas();
    if (!q) return all;
    return all.filter(d => d.nombre.toLowerCase().includes(q));
  });
  protected pagoFraccionadoFilter: boolean | null          = null;
  protected soloVencidosFilter: boolean | null             = null;
  protected asnefFilter: boolean | null                    = null;

  // ── Date range filter ─────────────────────────────────────────────────────
  protected readonly range         = signal<RangeId>('all');
  protected readonly selectedWeek  = signal(toIsoWeek(new Date()));
  protected readonly selectedMonth = signal(toIsoMonth(new Date()));
  protected readonly selectedYear  = signal(new Date().getFullYear());
  protected readonly customStart   = signal<string>('');
  protected readonly customEnd     = signal<string>('');
  protected readonly availableYears = Array.from(
    { length: new Date().getFullYear() - 2020 + 1 },
    (_, i) => new Date().getFullYear() - i,
  );
  protected readonly weekRangeLabel = computed(() => {
    const { start, end } = weekBounds(this.selectedWeek());
    return `${formatDayMonth(start)} – ${formatDayMonth(end)} ${start.getFullYear()}`;
  });
  protected readonly ranges: RangeOption[] = [
    { id: 'today',  label: 'Hoy' },
    { id: 'week',   label: 'Semana' },
    { id: 'month',  label: 'Mes' },
    { id: 'year',   label: 'Año' },
    { id: 'all',    label: 'Histórico' },
    { id: 'custom', label: 'Personalizado' },
  ];

  protected setRange(id: RangeId): void {
    if (this.range() === id) return;
    this.range.set(id);
    const now = new Date();
    if (id === 'week')  this.selectedWeek.set(toIsoWeek(now));
    if (id === 'month') this.selectedMonth.set(toIsoMonth(now));
    if (id === 'year')  this.selectedYear.set(now.getFullYear());
    this.reload(0);
  }

  protected onWeekChange(e: Event): void {
    this.selectedWeek.set((e.target as HTMLInputElement).value);
    this.reload(0);
  }

  protected onMonthChange(e: Event): void {
    this.selectedMonth.set((e.target as HTMLInputElement).value);
    this.reload(0);
  }

  protected onYearChange(e: Event): void {
    this.selectedYear.set(+(e.target as HTMLSelectElement).value);
    this.reload(0);
  }

  protected onCustomStartChange(e: Event): void {
    this.customStart.set((e.target as HTMLInputElement).value);
  }

  protected onCustomEndChange(e: Event): void {
    this.customEnd.set((e.target as HTMLInputElement).value);
  }

  protected applyCustomRange(): void {
    this.reload(0);
  }

  private buildDateFilter(): { startDate?: string; endDate?: string } {
    const r = this.range();
    if (r === 'all') return {};
    const today = new Date();
    switch (r) {
      case 'today': {
        const d = toIsoDate(today);
        return { startDate: d, endDate: d };
      }
      case 'week': {
        const { start, end } = weekBounds(this.selectedWeek());
        return { startDate: toIsoDate(start), endDate: toIsoDate(end) };
      }
      case 'month': {
        const [y, mo] = this.selectedMonth().split('-').map(Number);
        return { startDate: `${this.selectedMonth()}-01`, endDate: toIsoDate(new Date(y, mo, 0)) };
      }
      case 'year': {
        const y = this.selectedYear();
        return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
      }
      case 'custom': {
        const s = this.customStart(), e = this.customEnd();
        return { ...(s ? { startDate: s } : {}), ...(e ? { endDate: e } : {}) };
      }
    }
  }

  // ── Sort ──────────────────────────────────────────────────────────────────
  protected sortField = signal('fechaDevolucion');
  protected sortDir   = signal<'asc' | 'desc'>('desc');

  protected setSort(field: string): void {
    if (this.sortField() === field) {
      this.sortDir.update(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortField.set(field);
      this.sortDir.set('asc');
    }
    this.reload(0);
  }

  // ── Constants ─────────────────────────────────────────────────────────────
  protected readonly estadoValues    = ESTADO_GESTION_IMPAGO_VALUES.filter(s => s !== 'juicio');
  /** La importación masiva no puede pedir motivo: «incidencia» se pone después, impago a impago. */
  protected readonly estadoValuesImport = this.estadoValues.filter(s => s !== 'incidencia');
  protected readonly estadoLabel     = ESTADO_GESTION_IMPAGO_LABEL;
  protected readonly prioridadLabel  = PRIORIDAD_GESTION_IMPAGO_LABEL;
  protected readonly prioridadValues: PrioridadGestionImpago[] = ['baja', 'media', 'alta', 'urgente'];

  protected readonly rows          = computed(() => this.result()?.content ?? []);
  protected readonly totalElements = computed(() => this.result()?.totalElements ?? 0);
  protected readonly totalPages    = computed(() => this.result()?.totalPages ?? 0);

  // ── Dialog state ──────────────────────────────────────────────────────────
  protected readonly dialogOpen  = signal(false);
  protected readonly editing     = signal<GestionImpago | null>(null);
  protected readonly submitting  = signal(false);
  protected readonly formError   = signal<string | null>(null);

  // ── Cliente autocomplete ──────────────────────────────────────────────────
  protected clienteQuery              = '';
  protected readonly clienteResults   = signal<Customer[]>([]);
  protected readonly clienteLoading   = signal(false);
  protected readonly clienteDropdown  = signal(false);
  protected readonly clienteNombre    = signal<string | null>(null);
  protected readonly creandoCliente   = signal(false);
  // Alta de cliente desde el impago (reactivada).
  protected readonly savingCliente    = signal(false);
  protected readonly clienteFormError = signal<string | null>(null);

  protected readonly nuevoClienteForm = this.fb.group({
    nombre:   ['', Validators.required],
    empresa:  [''],
    nif:      [''],
    telefono: [''],
    email:    [''],
  });

  protected readonly empresaValues = EMPRESA_VALUES;
  protected readonly empresaLabel  = EMPRESA_LABEL;

  protected readonly form = this.fb.group({
    clienteId:        ['', Validators.required],
    numeroFactura:    [''],
    importe:          [''],
    parcialPagado:    [''],
    fechaVencimiento: [''],
    fechaDevolucion:  [''],
    estado:           ['nuevo'],
    prioridad:        ['media'],
    empresa:          ['' as Empresa | ''],
    colaborador:      [''],
    motivoDevolucion: [''],
    motivoIncidencia: [''],
    observaciones:    [''],
  });

  constructor() {
    // Leer query params en la carga inicial
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('pagoFraccionado') === 'true') this.pagoFraccionadoFilter = true;
    if (qp.get('soloVencidos')    === 'true') this.soloVencidosFilter    = true;

    // Reaccionar a cambios de query params sin reconstruir el componente
    // (cuando el usuario navega desde la notificación estando ya en esta página)
    this.route.queryParamMap.pipe(skip(1), takeUntilDestroyed()).subscribe(params => {
      this.pagoFraccionadoFilter = params.get('pagoFraccionado') === 'true' ? true : null;
      this.soloVencidosFilter    = params.get('soloVencidos')    === 'true' ? true : null;
      this.reload(0);
    });

    const s = this.listState.get<{
      q: string; estadoFilter: EstadoGestionImpago | ''; clienteActivoFilter: 'activo' | 'baja' | 'cortado' | '';
      pagadoFilter: 'pagado' | 'no_pagado' | ''; delegacionFilter: string; page: number; size: number;
      sortField: string; sortDir: 'asc' | 'desc'; range: 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';
      selectedWeek: string; selectedMonth: string; selectedYear: number;
      customStart: string; customEnd: string;
    }>('unpaid');
    if (s) {
      this.q                   = s.q;
      this.estadoFilter        = s.estadoFilter;
      this.clienteActivoFilter = s.clienteActivoFilter;
      this.pagadoFilter        = s.pagadoFilter;
      this.delegacionFilter    = s.delegacionFilter ?? '';
      if (this.delegacionFilter) {
        const d = this.masterData.delegaciones().find(x => x.id === this.delegacionFilter);
        this.delegacionQuery.set(d?.nombre ?? '');
      }
      this.size.set(s.size);
      this.sortField.set(s.sortField);
      this.sortDir.set(s.sortDir);
      this.range.set(s.range);
      this.selectedWeek.set(s.selectedWeek);
      this.selectedMonth.set(s.selectedMonth);
      this.selectedYear.set(s.selectedYear);
      this.customStart.set(s.customStart);
      this.customEnd.set(s.customEnd);
      this.reload(s.page);
    } else {
      this.reload(0);
    }
  }

  ngOnDestroy(): void {
    this.listState.save('unpaid', {
      q:                   this.q,
      estadoFilter:        this.estadoFilter,
      clienteActivoFilter: this.clienteActivoFilter,
      pagadoFilter:        this.pagadoFilter,
      delegacionFilter:    this.delegacionFilter,
      page:                this.page(),
      size:                this.size(),
      sortField:           this.sortField(),
      sortDir:             this.sortDir(),
      range:               this.range(),
      selectedWeek:        this.selectedWeek(),
      selectedMonth:       this.selectedMonth(),
      selectedYear:        this.selectedYear(),
      customStart:         this.customStart(),
      customEnd:           this.customEnd(),
    });
  }

  // ── List ──────────────────────────────────────────────────────────────────
  protected reload(p: number): void {
    this.page.set(p);
    this.loading.set(true);
    const filter: GestionImpagoFilter = {
      q:               this.q || undefined,
      estado:          this.estadoFilter        || undefined,
      clienteActivo:   this.clienteActivoFilter || undefined,
      pagadoFilter:    this.pagadoFilter        || undefined,
      empresa:         this.empresaFilter       || undefined,
      delegacionId:    this.delegacionFilter    || undefined,
      pagoFraccionado: this.pagoFraccionadoFilter ?? undefined,
      soloVencidos:    this.soloVencidosFilter    ?? undefined,
      asnef:           this.asnefFilter           ?? undefined,
      ...this.buildDateFilter(),
    };
    this.service.list(filter, { page: p, size: this.size(), sort: `${this.sortField()},${this.sortDir()}` }).subscribe({
      next:  (res) => { this.result.set(res); this.loading.set(false); },
      error: (err: HttpErrorResponse) => { this.error.set(extractMessage(err)); this.loading.set(false); },
    });
    this.service.totales(filter).subscribe({
      next:  (t) => { console.log('[totales]', t); this.totalesData.set(t); },
      error: (err) => console.error('[totales] error', err),
    });
  }

  protected onSizeChange(size: number): void { this.size.set(size); this.reload(0); }
  protected applyFilters(): void { this.reload(0); }
  protected clearFilters(): void {
    this.q = ''; this.estadoFilter = ''; this.clienteActivoFilter = ''; this.pagadoFilter = '';
    this.empresaFilter = '';
    this.delegacionFilter = ''; this.delegacionQuery.set('');
    this.pagoFraccionadoFilter = null; this.soloVencidosFilter = null;
    this.asnefFilter = null;
    this.range.set('all');
    this.customStart.set('');
    this.customEnd.set('');
    this.reload(0);
  }

  protected onDelegacionQueryInput(value: string): void {
    this.delegacionQuery.set(value);
    this.delegacionDropdownOpen.set(true);
    if (!value.trim() && this.delegacionFilter) {
      this.delegacionFilter = '';
      this.reload(0);
    }
  }

  protected selectDelegacion(d: { id: string; nombre: string } | null): void {
    if (d) {
      this.delegacionFilter = d.id;
      this.delegacionQuery.set(d.nombre);
    } else {
      this.delegacionFilter = '';
      this.delegacionQuery.set('');
    }
    this.delegacionDropdownOpen.set(false);
    this.reload(0);
  }

  protected onDelegacionBlur(): void {
    setTimeout(() => this.delegacionDropdownOpen.set(false), 150);
  }

  // ── Create / Edit ─────────────────────────────────────────────────────────
  protected openCreate(): void {
    this.editing.set(null);
    this.formError.set(null);
    this.form.reset({ estado: 'nuevo', prioridad: 'media', importe: '', parcialPagado: '' });
    this.clienteNombre.set(null);
    this.clienteQuery = '';
    this.clienteResults.set([]);
    this.clienteDropdown.set(false);
    this.creandoCliente.set(false);
    this.buscarClientes();
    this.dialogOpen.set(true);
  }

  protected openEdit(r: GestionImpago): void {
    this.editing.set(r);
    this.formError.set(null);
    this.form.patchValue({
      clienteId:        r.clienteId,
      numeroFactura:    r.numeroFactura ?? '',
      importe:          r.importe != null ? String(r.importe) : '',
      parcialPagado:    r.parcialPagado != null ? String(r.parcialPagado) : '',
      fechaVencimiento: r.fechaVencimiento ?? '',
      fechaDevolucion:  r.fechaDevolucion ?? '',
      estado:           r.estado,
      prioridad:        r.prioridad,
      colaborador:      r.colaborador ?? '',
      motivoDevolucion: r.motivoDevolucion ?? '',
      motivoIncidencia: r.motivoIncidencia ?? '',
      observaciones:    r.observaciones ?? '',
      empresa:          r.empresa ?? '',
    });
    this.clienteNombre.set(r.clienteNombre ?? r.clienteId);
    this.clienteQuery = '';
    this.clienteDropdown.set(false);
    this.creandoCliente.set(false);
    this.dialogOpen.set(true);
  }

  protected closeDialog(): void { this.dialogOpen.set(false); this.editing.set(null); }

  // ── Cliente autocomplete methods ──────────────────────────────────────────
  // Busca en la caché de clientes en memoria (MasterDataService, respaldada en IndexedDB):
  // cero peticiones al back por tecla. La petición solo ocurre al SELECCIONAR (materializar).
  protected buscarClientes(): void {
    this.clienteDropdown.set(true);
    const q = this.clienteQuery.trim().toLowerCase();
    const all = this.masterData.clientes();
    const matches = (q
      ? all.filter(c =>
          c.nombre.toLowerCase().includes(q) ||
          (c.nif ?? '').toLowerCase().includes(q))
      : all
    ).slice(0, 8);
    this.clienteResults.set(matches);
  }

  // Al seleccionar un cliente (de la caché de control), se materializa como deudor en el back
  // para obtener su id usable en el impago. Idempotente: si ya es deudor, devuelve el existente.
  protected selectCliente(c: Customer): void {
    this.clienteDropdown.set(true);
    this.clienteLoading.set(true);
    this.clienteService.materializarControl(c.id).subscribe({
      next: (deudor) => {
        this.form.patchValue({ clienteId: deudor.id });
        this.clienteNombre.set(deudor.nombre + (deudor.empresa ? ` (${deudor.empresa})` : ''));
        this.clienteLoading.set(false);
        this.clienteDropdown.set(false);
        this.creandoCliente.set(false);
      },
      error: () => {
        this.clienteLoading.set(false);
        this.notify.error('No se pudo seleccionar el cliente');
      },
    });
  }

  protected clearCliente(): void {
    this.form.patchValue({ clienteId: '' });
    this.clienteNombre.set(null);
    this.clienteQuery = '';
    this.clienteDropdown.set(false);
    this.creandoCliente.set(false);
  }

  protected onClienteBlur(): void {
    setTimeout(() => this.clienteDropdown.set(false), 150);
  }

  // Alta de cliente desde el impago (reactivada).
  protected toggleCrearCliente(): void {
    this.creandoCliente.update(v => !v);
    if (this.creandoCliente()) {
      this.nuevoClienteForm.reset();
      this.clienteFormError.set(null);
      this.clienteDropdown.set(false);
    }
  }

  protected crearYSeleccionarCliente(): void {
    if (this.nuevoClienteForm.invalid) { this.nuevoClienteForm.markAllAsTouched(); return; }
    const v = this.nuevoClienteForm.getRawValue();
    this.savingCliente.set(true);
    this.clienteFormError.set(null);
    this.clienteService.create({
      nombre:   v.nombre!,
      empresa:  v.empresa   || null,
      nif:      v.nif       || null,
      telefono: v.telefono  || null,
      email:    v.email     || null,
    }).subscribe({
      next: (c) => {
        this.savingCliente.set(false);
        // c ya es un deudor (GestionImpagoCliente): su id va directo al form, sin materializar.
        this.form.patchValue({ clienteId: c.id });
        this.clienteNombre.set(c.nombre + (c.empresa ? ` (${c.empresa})` : ''));
        this.creandoCliente.set(false);
        this.notify.success('Cliente creado y seleccionado');
      },
      error: (err: HttpErrorResponse) => {
        this.savingCliente.set(false);
        this.clienteFormError.set(extractMessage(err));
      },
    });
  }

  protected submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const esIncidencia = v.estado === 'incidencia';
    if (esIncidencia && !v.motivoIncidencia?.trim()) {
      this.formError.set('Indica el motivo de la incidencia');
      return;
    }
    const payload: GestionImpagoPayload = {
      clienteId:        v.clienteId!,
      numeroFactura:    v.numeroFactura   || null,
      importe:          this.parseAmount(v.importe),
      parcialPagado:    this.parseAmount(v.parcialPagado),
      fechaVencimiento: v.fechaVencimiento || null,
      fechaDevolucion:  v.fechaDevolucion  || null,
      estado:           (v.estado    as EstadoGestionImpago)     || 'nuevo',
      prioridad:        (v.prioridad as PrioridadGestionImpago)  || 'media',
      colaborador:      v.colaborador      || null,
      motivoDevolucion: v.motivoDevolucion || null,
      motivoIncidencia: esIncidencia ? v.motivoIncidencia!.trim() : null,
      observaciones:    v.observaciones    || null,
      empresa:          (v.empresa as Empresa) || null,
    };
    this.submitting.set(true);
    this.formError.set(null);
    this.globalLoading.start('Guardando', 'Procesando impago…');

    const r   = this.editing();
    const obs = r ? this.service.update(r.id, payload) : this.service.create(payload);
    obs.subscribe({
      next: () => {
        this.submitting.set(false);
        this.globalLoading.stop();
        this.closeDialog();
        this.notify.success(r ? 'Actualizado correctamente' : 'Creado correctamente');
        this.reload(this.page());
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.globalLoading.stop();
        this.formError.set(extractMessage(err));
      },
    });
  }

  // ── Contacto form (inline expand) ─────────────────────────────────────────
  protected readonly expandedContactoId  = signal<string | null>(null);
  protected readonly updatingContactoId  = signal<string | null>(null);
  protected contactoForms: Record<string, ContactoFormValue> = {};

  protected toggleContactoForm(r: GestionImpago, step: number): void {
    if (this.expandedContactoId() === r.id && this.contactoForms[r.id]?.targetStep === step) {
      this.expandedContactoId.set(null);
    } else {
      this.expandedContactoId.set(r.id);
      this.contactoForms[r.id] = emptyContactoForm(step);
    }
  }

  protected registrarContacto(r: GestionImpago): void {
    const form = this.contactoForms[r.id];
    if (!form?.actionKey) return;
    if (form.actionKey === 'whatsapp') this.abrirWhatsApp(r);
    this.updatingContactoId.set(r.id);
    this.service.registrarContacto(r.id, {
      actionKey:        form.actionKey,
      notes:            form.notes          || null,
      resultadoLlamada: form.actionKey === 'llamada' ? (form.resultadoLlamada || null) : null,
      promesaFecha:     form.promesaFecha   || null,
      promesaImporte:   form.promesaImporte ? this.parseAmount(form.promesaImporte) : null,
      targetStep:     form.targetStep,
    }).subscribe({
      next: (updated) => {
        const page = this.result();
        if (page) {
          const content = page.content.map(x =>
            x.id === r.id
              ? { ...x, contactoStep: updated.contactoStep, lastActionDate: updated.lastActionDate, promesaFecha: updated.promesaFecha }
              : x
          );
          this.result.set({ ...page, content });
        }
        this.updatingContactoId.set(null);
        this.expandedContactoId.set(null);
        this.notify.success('Contacto registrado');
      },
      error: (err: HttpErrorResponse) => {
        this.updatingContactoId.set(null);
        this.notify.error(extractMessage(err));
      },
    });
  }

  protected fmtShort(v: string | null): string {
    if (!v) return '—';
    const d = new Date(v);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  protected contactoLabel(step: number, lastDate?: string | null): string {
    if (step <= 0) return '';
    const ordinals = ['', '1er', '2do', '3er', '4to', '5to'];
    const ord = ordinals[step] ?? `${step}º`;
    const datePart = lastDate ? ` (${this.fmtShort(lastDate)})` : '';
    return `${ord} Contacto${datePart}`;
  }

  protected lastContactoDate(r: GestionImpago): string | null {
    const contacts = r.contactoHistory?.filter(h => h.step > 0) ?? [];
    return contacts.length ? contacts[contacts.length - 1].date : null;
  }

  protected delegacionNombre(id: string | null): string {
    if (!id) return '—';
    return this.masterData.delegaciones().find(d => d.id === id)?.nombre ?? id;
  }

  // ── Inline estado change ──────────────────────────────────────────────────
  protected readonly savingEstadoId = signal<string | null>(null);

  // Modal pagado / cortado
  protected readonly pagadoModal = signal<{ row: GestionImpago; newEstado: EstadoGestionImpago } | null>(null);
  protected pagadoFecha   = '';
  protected pagadoNotas   = '';
  protected pagadoImporte: number | string = 0;

  private readonly ESTADO_CON_MODAL: ReadonlySet<string> = new Set(['pagado', 'cortado', 'va_a_pagar']);
  protected readonly ESTADO_CON_PAGO_PARCIAL: ReadonlySet<string> = new Set(['va_a_pagar']);

  // ── Demanda dialog ────────────────────────────────────────────────────────
  protected readonly demandaDialogRow = signal<GestionImpago | null>(null);
  protected demandaDialogForm = { abogadoResponsable: '', fechaEnvioDemanda: '' };

  /** Impago que se está pasando a «incidencia» (el diálogo pide el motivo). */
  protected readonly incidenciaRow = signal<GestionImpago | null>(null);

  protected changeEstado(r: GestionImpago, newEstado: string): void {
    if (newEstado === r.estado || this.savingEstadoId()) return;
    if (newEstado === 'incidencia') {
      this.incidenciaRow.set(r);
      return;
    }
    if (newEstado === 'demanda') {
      this.demandaDialogForm = {
        abogadoResponsable: r.abogadoResponsable ?? '',
        fechaEnvioDemanda:  r.fechaEnvioDemanda  ?? '',
      };
      this.demandaDialogRow.set(r);
      return;
    }
    if (this.ESTADO_CON_MODAL.has(newEstado)) {
      this.pagadoFecha   = new Date().toISOString().slice(0, 10);
      this.pagadoNotas   = '';
      this.pagadoImporte = this.ESTADO_CON_PAGO_PARCIAL.has(newEstado)
        ? (r.importePendiente ?? r.importe)
        : 0;
      this.pagadoModal.set({ row: r, newEstado: newEstado as EstadoGestionImpago });
      return;
    }
    this.doActualizarEstado(r, { estado: newEstado as EstadoGestionImpago });
  }

  protected confirmDemanda(): void {
    const r = this.demandaDialogRow();
    if (!r) return;
    const { abogadoResponsable, fechaEnvioDemanda } = this.demandaDialogForm;
    if (!abogadoResponsable.trim() || !fechaEnvioDemanda) {
      this.notify.error('El abogado responsable y la fecha de envío son obligatorios');
      return;
    }
    this.demandaDialogRow.set(null);
    this.doActualizarEstado(r, { estado: 'demanda', abogadoResponsable, fechaEnvioDemanda });
  }

  protected confirmIncidencia(motivo: string): void {
    const r = this.incidenciaRow();
    if (!r) return;
    this.incidenciaRow.set(null);
    this.doActualizarEstado(r, { estado: 'incidencia', motivo });
  }

  protected cancelIncidencia(): void {
    this.incidenciaRow.set(null);
    // Devuelve el <select> a su valor (ver cancelarPago).
    const page = this.result();
    if (page) this.result.set({ ...page, content: [...page.content] });
  }

  protected cancelDemanda(): void {
    this.demandaDialogRow.set(null);
    const page = this.result();
    if (page) this.result.set({ ...page, content: [...page.content] });
  }

  protected confirmarPago(): void {
    const modal = this.pagadoModal();
    if (!modal || !this.pagadoFecha) return;
    this.pagadoModal.set(null);

    const esParcial = this.ESTADO_CON_PAGO_PARCIAL.has(modal.newEstado);

    // Cambiar el estado
    this.doActualizarEstado(modal.row, {
      estado:      modal.newEstado,
      fechaEstado: this.pagadoFecha,
      notas:       this.pagadoNotas || null,
    });

    // Para acuerdos, si pusieron importe, registrar también el pago parcial
    const pagadoImporteParsed = this.parseAmount(String(this.pagadoImporte));
    if (esParcial && pagadoImporteParsed > 0) {
      this.service.registrarPago(modal.row.id, {
        fecha:   this.pagadoFecha,
        importe: pagadoImporteParsed,
        notas:   this.pagadoNotas || null,
      }).subscribe({
        next: (updated) => {
          const page = this.result();
          if (page) {
            const content = page.content.map(x =>
              x.id === modal.row.id
                ? { ...x, parcialPagado: updated.parcialPagado, importePendiente: updated.importePendiente }
                : x
            );
            this.result.set({ ...page, content });
          }
        },
        error: (err: HttpErrorResponse) => this.notify.error(extractMessage(err)),
      });
    }
  }

  protected cancelarPago(): void {
    this.pagadoModal.set(null);
    // El navegador ya mutó el <select> a "pagado" en el DOM antes de que interceptáramos.
    // Forzar un nuevo array en la señal hace que OnPush re-renderice y el [value]="r.estado"
    // vuelva al valor original sin haber llamado a la API.
    const page = this.result();
    if (page) this.result.set({ ...page, content: [...page.content] });
  }

  private doActualizarEstado(r: GestionImpago, payload: GestionImpagoActualizarEstadoPayload): void {
    this.savingEstadoId.set(r.id);
    this.service.actualizarEstado(r.id, payload).subscribe({
      next: (updated) => {
        const page = this.result();
        if (page) {
          const content = page.content.map(x => x.id === r.id
            ? { ...x, estado: updated.estado, motivoIncidencia: updated.motivoIncidencia ?? null }
            : x);
          this.result.set({ ...page, content });
        }
        this.savingEstadoId.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.notify.error(extractMessage(err));
        this.savingEstadoId.set(null);
      },
    });
  }

  protected estadoSelectClass(estado: EstadoGestionImpago): string {
    const base = 'h-7 px-2 rounded-full text-xs font-semibold border-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/40 transition-colors disabled:opacity-60';
    const map: Record<string, string> = {
      pagado:             'bg-green-100 text-green-800 dark:bg-green-700 dark:text-green-50',
      va_a_pagar:         'bg-blue-100 text-blue-800 dark:bg-blue-700 dark:text-blue-50',
      aviso_corte:        'bg-amber-100 text-amber-800 dark:bg-amber-600 dark:text-amber-50',
      cortado:            'bg-red-100 text-red-800 dark:bg-red-700 dark:text-red-50',
      ovc:                'bg-purple-100 text-purple-800 dark:bg-purple-700 dark:text-purple-50',
      predemanda:         'bg-orange-100 text-orange-800 dark:bg-orange-600 dark:text-orange-50',
      demanda:            'bg-red-200 text-red-900 dark:bg-red-800 dark:text-red-50',
      juicio:             'bg-red-300 text-red-900 dark:bg-red-900 dark:text-red-50',
      remesar_nuevamente: 'bg-amber-100 text-amber-900 dark:bg-amber-700 dark:text-amber-50',
      credit_back:        'bg-cyan-100 text-cyan-800 dark:bg-cyan-700 dark:text-cyan-50',
      perdidos:           'bg-rose-200 text-rose-900 dark:bg-rose-800 dark:text-rose-50',
      otros:              'bg-slate-100 text-slate-700 dark:bg-slate-600 dark:text-slate-100',
      incidencia:         'bg-yellow-100 text-yellow-900 dark:bg-yellow-600 dark:text-yellow-50',
      nuevo:              'bg-slate-100 text-slate-600 dark:bg-slate-600 dark:text-slate-100',
    };
    return `${base} ${map[estado] ?? 'bg-slate-100 text-slate-600 dark:bg-slate-600 dark:text-slate-100'}`;
  }

  // ── Toggle cliente activo/baja ────────────────────────────────────────────
  protected readonly togglingClienteActivoId = signal<string | null>(null);

  protected changeClienteActivo(r: GestionImpago, valor: string): void {
    if (valor === r.clienteActivo || this.togglingClienteActivoId()) return;
    this.togglingClienteActivoId.set(r.id);
    this.service.actualizarClienteActivo(r.id, valor as 'activo' | 'baja' | 'cortado').subscribe({
      next: (updated) => {
        const page = this.result();
        if (page) {
          const content = page.content.map(x => x.id === r.id ? { ...x, clienteActivo: updated.clienteActivo } : x);
          this.result.set({ ...page, content });
        }
        this.togglingClienteActivoId.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.notify.error(extractMessage(err));
        this.togglingClienteActivoId.set(null);
        // Forzar re-render para resetear el select al valor original
        const page = this.result();
        if (page) this.result.set({ ...page, content: [...page.content] });
      },
    });
  }

  // ── ASNEF del cliente deudor (condición compartida, con fecha) ─────────────
  protected readonly togglingAsnefClienteId = signal<string | null>(null);
  // Fila pendiente de confirmar el ASNEF en el mini-modal (null = modal cerrado).
  protected readonly asnefModalRow = signal<GestionImpago | null>(null);
  // Fila pendiente de confirmar la RETIRADA del ASNEF.
  protected readonly asnefRemoveRow = signal<GestionImpago | null>(null);
  protected asnefModalFecha = '';
  protected readonly hoyIso = new Date().toISOString().slice(0, 10);

  /** Al (des)marcar el checkbox: marcar abre el modal de fecha; desmarcar pide confirmación. */
  protected onAsnefChange(r: GestionImpago, checked: boolean): void {
    if (this.togglingAsnefClienteId()) return;
    if (checked) {
      this.asnefModalFecha = r.clienteAsnefFecha ?? this.hoyIso;
      this.asnefModalRow.set(r);
    } else {
      this.asnefRemoveRow.set(r);
    }
  }

  protected confirmRemoveAsnef(): void {
    const r = this.asnefRemoveRow();
    if (!r) return;
    this.asnefRemoveRow.set(null);
    this.applyAsnef(r, false);
  }

  protected cancelRemoveAsnef(): void {
    this.asnefRemoveRow.set(null);
    this.repintarFilas(); // revierte el checkbox visual (sigue en ASNEF)
  }

  protected confirmAsnef(): void {
    const r = this.asnefModalRow();
    if (!r) return;
    const fecha = this.asnefModalFecha || this.hoyIso;
    this.asnefModalRow.set(null);
    this.applyAsnef(r, true, fecha);
  }

  protected cancelAsnef(): void {
    this.asnefModalRow.set(null);
    this.repintarFilas(); // revierte el checkbox visual (no se llegó a persistir)
  }

  private applyAsnef(r: GestionImpago, valor: boolean, fecha?: string): void {
    this.togglingAsnefClienteId.set(r.clienteId);
    this.service.actualizarClienteAsnef(r.clienteId, valor, fecha).subscribe({
      next: () => {
        // Condición del cliente: refleja el cambio en TODAS sus filas visibles.
        const page = this.result();
        if (page) {
          const content = page.content.map(x =>
            x.clienteId === r.clienteId
              ? { ...x, clienteAsnef: valor, clienteAsnefFecha: valor ? (fecha ?? this.hoyIso) : null }
              : x);
          this.result.set({ ...page, content });
        }
        this.togglingAsnefClienteId.set(null);
        this.notify.success(valor ? 'Cliente marcado como ASNEF' : 'ASNEF retirado del cliente');
      },
      error: (err: HttpErrorResponse) => {
        this.notify.error(extractMessage(err));
        this.togglingAsnefClienteId.set(null);
        this.repintarFilas();
      },
    });
  }

  private repintarFilas(): void {
    const page = this.result();
    if (page) this.result.set({ ...page, content: [...page.content] });
  }

  protected clienteActivoSelectClass(valor: string): string {
    const base = 'h-7 px-2 rounded-full text-xs font-semibold border-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/40 transition-colors disabled:opacity-60';
    if (valor === 'activo')  return `${base} bg-emerald-100 text-emerald-800 dark:bg-emerald-700 dark:text-emerald-50`;
    if (valor === 'cortado') return `${base} bg-red-100 text-red-800 dark:bg-red-700 dark:text-red-50`;
    return `${base} bg-slate-100 text-slate-600 dark:bg-slate-600 dark:text-slate-100`;
  }

  // ── Import XLSX ───────────────────────────────────────────────────────────
  protected readonly importRows        = signal<ImportRow[]>([]);
  protected readonly importRawData     = signal<Record<string, unknown>[]>([]);
  protected readonly importHeaders     = signal<string[]>([]);
  protected readonly importMapping     = signal<ImportMapping>({} as ImportMapping);
  protected readonly importClients     = signal<GestionImpagoCliente[]>([]);
  protected readonly importStep        = signal<'loading' | 'map' | 'preview' | 'done'>('map');
  protected readonly importOpen        = signal(false);
  protected readonly importing         = signal(false);
  protected readonly importResult      = signal<{ success: number; failed: number } | null>(null);
  protected readonly importProgress    = signal<{ done: number; total: number } | null>(null);
  protected readonly importErrorCount    = computed(() => this.importRows().filter(r => !r.ok).length);
  protected readonly importReadyCount    = computed(() => this.importRows().filter(r => r.ok).length);
  protected readonly importNewClientCount = computed(() => new Set(
    this.importRows().filter(r => r.ok && !!r.crmClientData).map(r => claveCliente(r.crmClientData!)),
  ).size);

  protected openImport(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.xls';
    input.onchange = (e) => this.onFileSelected(e);
    input.click();
  }

  protected onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array', cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        if (!raw.length) { this.notify.error('El archivo está vacío'); return; }
        const headers = Object.keys(raw[0]);
        this.importRawData.set(raw);
        this.importHeaders.set(headers);
        this.importMapping.set(this.autoDetectMapping(headers));
        this.importRows.set([]);
        this.importResult.set(null);
        this.importProgress.set(null);
        this.importStep.set('loading');
        this.importOpen.set(true);
        // Cargar todos los clientes deudores para el matching
        this.clienteService.list({}, { page: 0, size: 2000 }).subscribe({
          next: (page) => {
            this.importClients.set(page.content);
            this.importStep.set('map');
          },
          error: () => {
            this.notify.error('No se pudieron cargar los clientes deudores');
            this.importOpen.set(false);
          },
        });
      } catch {
        this.notify.error('Error al leer el archivo XLSX');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  private normHeader(s: string): string {
    return s.toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[\s\-\.]/g, '_');
  }

  private autoDetectMapping(headers: string[]): ImportMapping {
    const find = (...patterns: string[]): string => {
      for (const p of patterns) {
        const h = headers.find(h => this.normHeader(h) === p || this.normHeader(h).includes(p));
        if (h) return h;
      }
      return '';
    };
    return {
      cliente:          find('cliente', 'nombre_cliente', 'nombre', 'razon_social', 'empresa', 'client_name', 'company', 'titular'),
      nif:              find('nif', 'cif', 'dni', 'tax_id', 'vat'),
      clienteId:        find('cliente_id', 'client_id', 'id_cliente'),
      numeroFactura:    find('numero_factura', 'n_factura', 'num_factura', 'factura', 'invoice_number', 'invoice', 'ref'),
      importe:          find('importe', 'amount', 'total', 'valor', 'deuda', 'importe_total'),
      parcialPagado:    find('parcial_pagado', 'partial_paid', 'pagado', 'pago_parcial'),
      fechaVencimiento: find('fecha_vencimiento', 'vencimiento', 'fecha_vto', 'vto', 'due_date', 'fecha_limite'),
      fechaDevolucion:  find('fecha_devolucion', 'devolucion', 'fecha_dev', 'return_date'),
      estado:           find('estado', 'status', 'situacion'),
      prioridad:        find('prioridad', 'priority', 'urgencia'),
      colaborador:      find('colaborador', 'responsable', 'agente', 'assignee'),
      motivoDevolucion: find('motivo_devolucion', 'motivo_de_devolucion', 'motivo_de_rechazo', 'motivo', 'reason', 'causa'),
      observaciones:    find('observaciones', 'observations', 'notas', 'notes', 'comentarios'),
    };
  }

  protected previewImport(): void {
    const raw     = this.importRawData();
    const mapping = this.importMapping();
    const deudores   = this.importClients();
    const crmClients = this.masterData.clientesActivos();
    this.importRows.set(raw.map((r, i) => this.parseImportRow(r, i + 1, deudores, crmClients, mapping)));
    this.importStep.set('preview');
  }

  protected updateImportField(idx: number, field: keyof ImportRow, value: unknown): void {
    this.importRows.update(rows => rows.map(r => r.idx === idx ? { ...r, [field]: value || undefined } : r));
  }

  protected resolveImportClient(idx: number, nombre: string): void {
    const deudores   = this.importClients();
    const crmClients = this.masterData.clientesActivos();
    const nifNorm = normalizarNif(nombre);

    const foundD = deudores.find(c => normalizarNombre(c.nombre) === normalizarNombre(nombre))
                ?? deudores.find(c => !!nifNorm && normalizarNif(c.nif) === nifNorm);
    if (foundD) {
      this.importRows.update(rows => rows.map(r => r.idx === idx
        ? { ...r, clienteNombre: foundD.nombre, clienteId: foundD.id, crmClientData: undefined, error: undefined, ok: true }
        : r
      ));
      return;
    }

    const foundC = crmClients.find(c => normalizarNombre(c.nombre) === normalizarNombre(nombre))
                ?? crmClients.find(c => !!nifNorm && normalizarNif(c.nif) === nifNorm);
    if (foundC) {
      this.importRows.update(rows => rows.map(r => r.idx === idx
        ? { ...r, clienteNombre: foundC.nombre, clienteId: undefined,
            crmClientData: { nombre: foundC.nombre, nif: foundC.nif, email: foundC.email, telefono: foundC.telefono },
            error: undefined, ok: true }
        : r
      ));
      return;
    }

    const error = `No encontrado en deudores ni en Control: "${nombre || '(vacío)'}"`;
    this.importRows.update(rows => rows.map(r => r.idx === idx
      ? { ...r, clienteNombre: nombre, clienteId: undefined, crmClientData: undefined, error, ok: false }
      : r
    ));
  }

  private parseImportRow(r: Record<string, unknown>, idx: number, deudores: GestionImpagoCliente[], crmClients: Customer[], mapping: ImportMapping): ImportRow {
    const col = (key: keyof ImportMapping): unknown => {
      const colName = mapping[key];
      if (!colName) return undefined;
      const v = r[colName];
      return (v != null && String(v).trim() !== '') ? v : undefined;
    };
    const colStr = (key: keyof ImportMapping): string => {
      const v = col(key);
      return v != null ? String(v).trim() : '';
    };

    const toNum = (v: unknown): number | undefined => {
      if (v == null || v === '') return undefined;
      if (typeof v === 'number') return v;
      return this.parseAmount(String(v)) || undefined;
    };

    const toDate = (v: unknown): string | undefined => {
      if (v == null || v === '') return undefined;
      if (v instanceof Date) return toIsoDate(v);
      const s = String(v).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
      if (m) {
        const yr = m[3].length === 2 ? '20' + m[3] : m[3];
        return `${yr}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      }
      return undefined;
    };

    const clienteIdDirect  = colStr('clienteId');
    const nifRaw           = colStr('nif');
    const clienteNombreRaw = colStr('cliente');

    let clienteId: string | undefined;
    let clienteNombre = clienteNombreRaw;
    let crmClientData: ImportRow['crmClientData'];

    // 1. Buscar por UUID directo en deudores
    if (clienteIdDirect) {
      const found = deudores.find(c => c.id === clienteIdDirect);
      clienteId = found?.id ?? clienteIdDirect;
      clienteNombre = found?.nombre ?? clienteIdDirect;
    } else {
      const nifNorm = normalizarNif(nifRaw);

      // 2. Buscar en deudores por NIF o nombre
      const foundD = (nifNorm ? deudores.find(c => normalizarNif(c.nif) === nifNorm) : undefined)
                  ?? (clienteNombreRaw ? deudores.find(c => normalizarNombre(c.nombre) === normalizarNombre(clienteNombreRaw)) : undefined);

      if (foundD) {
        clienteId     = foundD.id;
        clienteNombre = foundD.nombre;
      } else {
        // 3. Fallback: buscar en clientes CRM
        const foundC = (nifNorm ? crmClients.find(c => normalizarNif(c.nif) === nifNorm) : undefined)
                    ?? (clienteNombreRaw ? crmClients.find(c => normalizarNombre(c.nombre) === normalizarNombre(clienteNombreRaw)) : undefined);

        if (foundC) {
          clienteNombre  = foundC.nombre;
          crmClientData  = { nombre: foundC.nombre, nif: foundC.nif, email: foundC.email, telefono: foundC.telefono };
        }
      }
    }

    const estadoRaw = colStr('estado');
    const estado = (ESTADO_GESTION_IMPAGO_VALUES as readonly string[]).includes(estadoRaw)
      ? estadoRaw as EstadoGestionImpago : undefined;

    const prioridadRaw = colStr('prioridad');
    const prioridad = (['urgente', 'alta', 'media', 'baja'] as string[]).includes(prioridadRaw)
      ? prioridadRaw as PrioridadGestionImpago : undefined;

    const ok    = !!(clienteId || crmClientData);
    const error = ok ? undefined : `No encontrado en deudores ni en Control: "${clienteNombre || '(vacío)'}"`;

    return {
      idx,
      clienteNombre,
      clienteId,
      crmClientData,
      numeroFactura:    colStr('numeroFactura') || undefined,
      importe:          toNum(col('importe')),
      parcialPagado:    toNum(col('parcialPagado')),
      fechaVencimiento: toDate(col('fechaVencimiento')),
      fechaDevolucion:  toDate(col('fechaDevolucion')),
      estado,
      prioridad,
      colaborador:      colStr('colaborador') || undefined,
      motivoDevolucion: colStr('motivoDevolucion') || undefined,
      observaciones:    colStr('observaciones') || undefined,
      error,
      ok,
    };
  }

  protected confirmImport(): void {
    const rows = this.importRows().filter(r => r.ok);
    if (!rows.length) return;
    this.importing.set(true);
    this.importProgress.set({ done: 0, total: rows.length });
    let success = 0, failed = 0;
    const deudorPorCliente = new Map<string, string | null>(); // claveCliente → id del deudor (null si falló)

    const createImpago = (clienteId: string, row: ImportRow, onDone: () => void) => {
      this.service.create({
        clienteId,
        numeroFactura:    row.numeroFactura    ?? null,
        importe:          row.importe,
        parcialPagado:    row.parcialPagado,
        fechaVencimiento: row.fechaVencimiento ?? null,
        fechaDevolucion:  row.fechaDevolucion  ?? null,
        estado:           row.estado,
        prioridad:        row.prioridad,
        colaborador:      row.colaborador      ?? null,
        motivoDevolucion: row.motivoDevolucion ?? null,
        observaciones:    row.observaciones    ?? null,
      }).subscribe({
        next:  () => { success++; this.importProgress.set({ done: success + failed, total: rows.length }); onDone(); },
        error: () => { failed++;  this.importProgress.set({ done: success + failed, total: rows.length }); onDone(); },
      });
    };

    const next = (i: number) => {
      if (i >= rows.length) {
        this.importing.set(false);
        this.importResult.set({ success, failed });
        this.importProgress.set(null);
        this.importStep.set('done');
        if (success > 0) this.reload(0);
        return;
      }
      const row = rows[i];
      if (row.clienteId) {
        createImpago(row.clienteId, row, () => next(i + 1));
      } else if (row.crmClientData) {
        this.obtenerDeudor(row.crmClientData, deudorPorCliente).subscribe({
          next:  (deudorId) => createImpago(deudorId, row, () => next(i + 1)),
          error: () => { failed++; this.importProgress.set({ done: success + failed, total: rows.length }); next(i + 1); },
        });
      } else {
        next(i + 1);
      }
    };
    next(0);
  }

  /**
   * Un deudor por cliente en toda la importación: se crea la primera vez y se reutiliza.
   * Si el NIF ya tiene deudor (409) se usa ese; si falla, las demás filas del cliente fallan sin reintentar.
   */
  private obtenerDeudor(
    datos: NonNullable<ImportRow['crmClientData']>,
    deudorPorCliente: Map<string, string | null>,
  ): Observable<string> {
    const clave = claveCliente(datos);
    if (deudorPorCliente.has(clave)) {
      const id = deudorPorCliente.get(clave);
      return id ? of(id) : throwError(() => new Error('Deudor no disponible'));
    }
    return this.clienteService.create(datos).pipe(
      catchError((err: HttpErrorResponse) =>
        err.status === 409 && datos.nif ? this.clienteService.findByNif(datos.nif) : throwError(() => err)),
      map(deudor => deudor.id),
      tap({ next: id => deudorPorCliente.set(clave, id), error: () => deudorPorCliente.set(clave, null) }),
    );
  }

  protected closeImport(): void {
    this.importOpen.set(false);
    this.importRows.set([]);
    this.importRawData.set([]);
    this.importHeaders.set([]);
    this.importClients.set([]);
    this.importResult.set(null);
    this.importProgress.set(null);
    this.importing.set(false);
    this.importStep.set('map');
  }

  // ── Export CSV ────────────────────────────────────────────────────────────
  protected readonly exporting = signal(false);

  protected exportCsv(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    const filter: GestionImpagoFilter = {
      q:             this.q || undefined,
      estado:        this.estadoFilter        || undefined,
      clienteActivo: this.clienteActivoFilter || undefined,
      pagadoFilter:  this.pagadoFilter        || undefined,
      delegacionId:  this.delegacionFilter    || undefined,
    };
    this.service.exportCsv(filter).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a   = document.createElement('a');
        a.href     = url;
        a.download = `impagos_export_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        this.exporting.set(false);
      },
      error: () => {
        this.notify.error('Error al exportar CSV');
        this.exporting.set(false);
      },
    });
  }

  // ── Delete ────────────────────────────────────────────────────────────────
  protected confirmDelete(r: GestionImpago): void {
    if (!confirm(`¿Eliminar el impago "${r.numeroFactura ?? r.id}"?`)) return;
    this.globalLoading.start('Eliminando', '');
    this.service.delete(r.id).subscribe({
      next:  () => { this.globalLoading.stop(); this.notify.success('Eliminado'); this.reload(this.page()); },
      error: (err: HttpErrorResponse) => { this.globalLoading.stop(); this.notify.error(extractMessage(err)); },
    });
  }

  // ── WhatsApp ──────────────────────────────────────────────────────────────
  private abrirWhatsApp(r: GestionImpago): void {
    this.clienteService.getById(r.clienteId).subscribe({
      next: (cliente) => {
        const tel = (cliente.telefono ?? '').replace(/\D/g, '');
        if (!tel) { this.notify.warn('El cliente no tiene número de teléfono registrado'); return; }
        const numero = tel.length <= 9 ? '34' + tel : tel;
        window.open(`https://wa.me/${numero}?text=${encodeURIComponent(this.buildMensajeWhatsApp(r))}`, '_blank');
      },
      error: () => this.notify.warn('No se pudo obtener el teléfono del cliente'),
    });
  }

  private buildMensajeWhatsApp(r: GestionImpago): string {
    const nombre  = r.clienteNombre ?? 'cliente';
    const factura = r.numeroFactura ?? '—';
    const importe = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(r.importePendiente ?? 0);

    // Gas: marca, IBAN y suministro propios de Apolo Gas. Resto (Apolo / Vibra / históricos) → eléctrico.
    if (r.empresa === 'APOLO_GAS') {
      return `Hola ${nombre}, buen día.\n\nLe escribimos desde Apolo Gas, su compañía de suministro de gas, para informarle de que tenemos constancia de un impago en su cuenta:\nNº de factura: ${factura}\nImporte pendiente: ${importe}\nTransferencia a: ES36 2100 8621 1602 0013 4607\nLe agradeceríamos que regularizara este importe a la mayor brevedad posible, con el fin de evitar cualquier interrupción en su suministro.\n\nUna vez realizado el pago, le rogamos nos facilite el comprobante del mismo.\n\nGracias por su atención. Quedamos a su disposición para cualquier consulta.\n\nEquipo de Apolo Gas`;
    }

    return `Hola ${nombre}, buen día.\n\nLe escribimos desde Apolo Energies, su compañía de suministro eléctrico, para informarle de que tenemos constancia de un impago en su cuenta:\nNº de factura: ${factura}\nImporte pendiente: ${importe}\nTransferencia a: ES96 0049 5332 1822 1000 5857\nLe agradeceríamos que regularizara este importe a la mayor brevedad posible, con el fin de evitar cualquier interrupción en su suministro.\n\nUna vez realizado el pago, le rogamos nos facilite el comprobante del mismo.\n\nGracias por su atención. Quedamos a su disposición para cualquier consulta.\n\nEquipo de Apolo Energies`;
  }

  // ── Icono de empresa (electricidad / gas) para la celda de cliente ───────────
  // Apolo → rayo (luz) · Apolo Gas → llama · Vibra u otras / históricos → nada.
  protected empresaIcon(e: Empresa | null): IconName | null {
    return e === 'APOLO' ? 'bolt' : e === 'APOLO_GAS' ? 'flame' : null;
  }
  protected empresaIconClass(e: Empresa | null): string {
    return e === 'APOLO' ? 'text-amber-500' : e === 'APOLO_GAS' ? 'text-sky-500' : '';
  }
  protected empresaIconTitle(e: Empresa | null): string {
    return e === 'APOLO' ? 'Electricidad (Apolo)' : e === 'APOLO_GAS' ? 'Gas (Apolo Gas)' : '';
  }

  // ── Display helpers ───────────────────────────────────────────────────────
  protected estadoTone(estado: EstadoGestionImpago): StatusTone     { return estadoToneFn(estado); }
  protected prioridadTone(p: PrioridadGestionImpago): StatusTone    { return prioridadToneFn(p); }
  protected parseAmount(value: string | null | undefined): number {
    const s = (value ?? '').toString().trim();
    if (!s) return 0;
    const lastDot   = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    let normalized: string;
    if (lastComma > lastDot) {
      normalized = s.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = s.replace(/,/g, '');
    }
    const n = parseFloat(normalized);
    return isNaN(n) ? 0 : n;
  }

  protected formatEur(v: number): string {
    return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(v);
  }
  protected fmt(v: string | null): string {
    return v ? new Date(v).toLocaleDateString('es-ES') : '—';
  }
}
