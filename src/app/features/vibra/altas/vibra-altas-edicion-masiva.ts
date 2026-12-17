import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { FormDialog } from '../../../shared/components/form-dialog/form-dialog';
import { Icon } from '../../../shared/icons/icon';
import { VibraAltaService } from '../../../core/services/vibra-alta.service';
import { VibraColaboradorService } from '../../../core/services/vibra-colaborador.service';
import { AuthService } from '../../../core/auth/auth.service';
import {
  CAMPO_EDICION_MASIVA_LABEL, COMERCIALIZADORA_VIBRA_VALUES, CambiosAltaMasivos, ESTADO_VIBRA_ALTA_LABEL,
  ESTADO_VIBRA_ALTA_VALUES, EdicionMasivaAlta, EdicionMasivaCambio, EdicionMasivaRevision, EstadoVibraAlta, VibraTarifa,
} from '../../../core/models';
import { formatDate } from '../../../shared/utils/format';
import { mensajeError } from '../../../shared/utils/http-error';

type Campos = Required<{ [K in keyof CambiosAltaMasivos]: string }>;

const VACIO: Campos = {
  comercializadora: '', tarifaId: '', estado: '', colaborador: '', fechaFirma: '', fechaActivacionContrato: '',
  fechaCambioComercializadora: '', fechaRenovacion: '', fechaTramitacion: '', fechaBaja: '',
};

/** Diálogo de edición masiva de altas: formulario → revisión por alta → aplicar (todo o nada). */
@Component({
  selector: 'app-vibra-altas-edicion-masiva',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FormDialog, Icon],
  templateUrl: './vibra-altas-edicion-masiva.html',
})
export class VibraAltasEdicionMasiva {
  private readonly service = inject(VibraAltaService);
  private readonly colaboradorService = inject(VibraColaboradorService);
  private readonly auth = inject(AuthService);

  readonly open = input.required<boolean>();
  readonly ids = input.required<string[]>();
  readonly tarifas = input<VibraTarifa[]>([]);
  readonly cerrar = output<void>();
  readonly aplicado = output<number>();
  /** Ids que el usuario saca de la selección desde la revisión. */
  readonly quitar = output<string[]>();

  protected readonly comercializadoras = COMERCIALIZADORA_VIBRA_VALUES;
  protected readonly estados = ESTADO_VIBRA_ALTA_VALUES;
  protected readonly estadoLabel = ESTADO_VIBRA_ALTA_LABEL;
  protected readonly campoLabel = CAMPO_EDICION_MASIVA_LABEL;
  protected readonly fechas: (keyof CambiosAltaMasivos)[] = [
    'fechaFirma', 'fechaActivacionContrato', 'fechaCambioComercializadora', 'fechaRenovacion', 'fechaTramitacion', 'fechaBaja',
  ];

  protected readonly campos = signal<Campos>({ ...VACIO });
  protected readonly paso = signal<'form' | 'revision'>('form');
  protected readonly revision = signal<EdicionMasivaRevision | null>(null);
  /** Bloqueos primero, luego las que cambian, al final las que se quedan igual. */
  protected readonly filasRevision = computed(() => {
    const peso = (a: EdicionMasivaAlta) => (a.bloqueos.length ? 0 : a.cambios.length ? 1 : 2);
    return [...(this.revision()?.altas ?? [])].sort((a, b) => peso(a) - peso(b));
  });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** La revisión quedó vieja (409): solo se puede volver a revisar. */
  protected readonly caducada = signal(false);
  protected readonly colaboradores = signal<string[]>([]);
  protected readonly tarifasActivas = computed(() => this.tarifas().filter((t) => t.activa));

  protected readonly cambios = computed<CambiosAltaMasivos>(() => {
    const out: CambiosAltaMasivos = {};
    for (const [k, v] of Object.entries(this.campos()) as [keyof CambiosAltaMasivos, string][]) {
      if (v.trim()) out[k] = v.trim();
    }
    return out;
  });
  protected readonly hayCambios = computed(() => Object.keys(this.cambios()).length > 0);

  protected readonly canSave = computed(() => {
    if (this.paso() === 'form') return this.hayCambios();
    const r = this.revision();
    return this.caducada() || (!!r && r.totalConCambios > 0 && r.bloqueos === 0);
  });
  protected readonly saveLabel = computed(() => {
    if (this.paso() === 'form') return 'Revisar cambios';
    if (this.caducada()) return 'Revisar de nuevo';
    const n = this.revision()?.totalConCambios ?? 0;
    return `Aplicar a ${n} ${n === 1 ? 'alta' : 'altas'}`;
  });

  constructor() {
    // Cada apertura empieza de cero; untracked para no reiniciar al llegar la lista de comerciales
    effect(() => {
      if (this.open()) untracked(() => this.reiniciar());
    });
  }

  private reiniciar(): void {
    this.campos.set({ ...VACIO });
    this.paso.set('form');
    this.revision.set(null);
    this.error.set(null);
    this.caducada.set(false);
    // La lista de colaboradores solo la pueden leer admin y contabilidad; el resto escribe el nombre
    if (this.colaboradores().length || !this.auth.hasRole('admin', 'contabilidad')) return;
    this.colaboradorService.list().subscribe({
      next: (c) => this.colaboradores.set(c.map((x) => x.nombre).sort((a, b) => a.localeCompare(b, 'es'))),
      error: () => this.colaboradores.set([]),
    });
  }

  protected set(campo: keyof CambiosAltaMasivos, valor: string): void {
    this.campos.update((c) => ({ ...c, [campo]: valor }));
  }

  protected onCancel(): void {
    if (this.paso() === 'revision' && !this.busy()) {
      this.paso.set('form');
      this.error.set(null);
      this.caducada.set(false);
      return;
    }
    this.cerrar.emit();
  }

  protected onSave(): void {
    if (this.paso() === 'form' || this.caducada()) this.revisar();
    else this.aplicar();
  }

  /** Saca de la selección las altas bloqueadas y revisa el resto. */
  protected quitarBloqueadas(): void {
    const fuera = new Set(this.revision()?.altas.filter((a) => a.bloqueos.length).map((a) => a.id));
    const resto = this.ids().filter((id) => !fuera.has(id));
    this.quitar.emit([...fuera]);
    if (resto.length) this.revisar(resto);
    else this.cerrar.emit();
  }

  private revisar(ids = this.ids()): void {
    this.busy.set(true);
    this.error.set(null);
    this.service.revisarEdicionMasiva({ cambios: this.cambios(), altas: ids.map((id) => ({ id })) }).subscribe({
      next: (r) => {
        this.revision.set(r);
        this.paso.set('revision');
        this.caducada.set(false);
        this.busy.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(mensajeError(err, 'No se pudo revisar la edición'));
        this.busy.set(false);
      },
    });
  }

  private aplicar(): void {
    const r = this.revision();
    if (!r) return;
    this.busy.set(true);
    this.error.set(null);
    this.service.aplicarEdicionMasiva({
      cambios: this.cambios(),
      altas: r.altas.map((a) => ({ id: a.id, updatedAt: a.updatedAt })),
    }).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.aplicado.emit(res.actualizadas);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(mensajeError(err, 'No se pudieron aplicar los cambios'));
        // 409: alguna alta cambió; 422: aparecieron bloqueos. En ambos casos hay que revisar de nuevo
        if (err.status === 409 || err.status === 422) this.caducada.set(true);
      },
    });
  }

  /** Valor legible de un cambio (fechas dd/mm/aaaa, estados con su etiqueta). */
  protected valor(c: EdicionMasivaCambio, v: string | null): string {
    if (v == null || v === '') return 'vacío';
    if (this.fechas.includes(c.campo as keyof CambiosAltaMasivos)) return formatDate(v);
    if (c.campo === 'estado') return this.estadoLabel[v as EstadoVibraAlta] ?? v;
    return v;
  }
}
