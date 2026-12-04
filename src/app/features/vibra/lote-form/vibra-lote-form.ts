import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { debounceTime, map } from 'rxjs';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { Icon } from '../../../shared/icons/icon';
import { VibraLoteService } from '../../../core/services/vibra-lote.service';
import { VibraColaboradorService } from '../../../core/services/vibra-colaborador.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  COMERCIALIZADORA_PTE_TRAMITAR, COMERCIALIZADORA_VIBRA_VALUES, CORRESPONDENCIA_VIBRA_LABEL, CorrespondenciaVibra,
  ESTADO_VIBRA_ALTA_LABEL, ESTADO_VIBRA_ALTA_VALUES, TARIFAS_ACCESO, TIPOS_VIA, TipoLoteVibra, VibraColaborador,
  VibraLoteDireccion, VibraLoteError, VibraLoteErrores, VibraLotePayload,
} from '../../../core/models';
import { mensajeError } from '../../../shared/utils/http-error';
import { parseDecimal } from '../../../shared/utils/format';

const PERIODOS = [1, 2, 3, 4, 5, 6] as const;
/** = VibraLoteService.MAX_FILAS */
const MAX_FILAS = 50;

function texto(v: unknown): string | null {
  const t = v == null ? '' : String(v).trim();
  return t === '' ? null : t;
}

/** «Registrar contrato · multipunto / · multiCIF» de Kilowy: un contrato por fila, todo o nada. */
@Component({
  selector: 'app-vibra-lote-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, PageHeader, Icon, RouterLink, NgTemplateOutlet],
  templateUrl: './vibra-lote-form.html',
})
export class VibraLoteForm {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(VibraLoteService);
  private readonly notify = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly tipo = toSignal(
    this.route.queryParamMap.pipe(map((q): TipoLoteVibra => (q.get('tipo') === 'MULTICIF' ? 'MULTICIF' : 'MULTIPUNTO'))),
    { initialValue: 'MULTIPUNTO' as TipoLoteVibra },
  );
  protected readonly multiCif = computed(() => this.tipo() === 'MULTICIF');

  protected readonly periodos = PERIODOS;
  protected readonly tiposVia = TIPOS_VIA;
  protected readonly tarifasAcceso = TARIFAS_ACCESO;
  protected readonly estados = ESTADO_VIBRA_ALTA_VALUES;
  protected readonly estadoLabel = ESTADO_VIBRA_ALTA_LABEL;
  protected readonly comercializadoras = COMERCIALIZADORA_VIBRA_VALUES;
  protected readonly correspondencias = Object.entries(CORRESPONDENCIA_VIBRA_LABEL) as [CorrespondenciaVibra, string][];
  protected readonly maxFilas = MAX_FILAS;

  protected readonly colaboradores = signal<VibraColaborador[]>([]);
  protected readonly enviando = signal(false);
  protected readonly errores = signal<VibraLoteError[]>([]);
  protected readonly resumen = viewChild<ElementRef<HTMLElement>>('resumen');

  private readonly nn = this.fb.nonNullable;

  protected readonly form = this.nn.group({
    titular: this.nn.group({
      nombre: [''], nif: [''], telefono1: [''], telefono2: [''], telefono3: [''], email: [''], ibanGeneral: [''],
      direccion: this.direccion(),
    }),
    producto: this.nn.group({
      tarifaAcceso: ['2.0TD'], tipoProducto: ['FIJO'], duracionMeses: ['12'],
      energia: this.nn.array(PERIODOS.map(() => '')),
      potencia: this.nn.array(PERIODOS.map(() => '')),
    }),
    comun: this.nn.group({
      fechaFirma: [''], fechaActivacion: [''], estado: ['PENDIENTE_FIRMA'],
      comercializadora: [COMERCIALIZADORA_PTE_TRAMITAR as string], colaborador: [''],
    }),
    filas: this.nn.array([this.fila()]),
  });

  protected get filas() {
    return this.form.controls.filas;
  }

  private readonly tarifaAcceso = toSignal(this.form.controls.producto.controls.tarifaAcceso.valueChanges,
    { initialValue: '2.0TD' });
  private readonly tipoProducto = toSignal(this.form.controls.producto.controls.tipoProducto.valueChanges,
    { initialValue: 'FIJO' });
  /** 2.0TD: energía P1–P3 y potencia P1–P2; el resto, P1–P6 (= VibraLoteService.periodos). */
  protected readonly periodosEnergia = computed(() => ((this.tarifaAcceso() ?? '').startsWith('2.0') ? 3 : 6));
  protected readonly periodosPotencia = computed(() => ((this.tarifaAcceso() ?? '').startsWith('2.0') ? 2 : 6));
  protected readonly indexado = computed(() => this.tipoProducto() === 'INDEXADO');

  constructor() {
    inject(VibraColaboradorService).list().pipe(takeUntilDestroyed()).subscribe({
      next: (c) => this.colaboradores.set(c),
      error: () => this.colaboradores.set([]),
    });
    this.restaurarBorrador();
    this.form.valueChanges.pipe(debounceTime(500), takeUntilDestroyed()).subscribe(() => this.guardarBorrador());
  }

  // ── Filas ────────────────────────────────────────────────────

  private direccion() {
    return this.nn.group({
      tipoVia: ['Calle'], via: [''], numero: [''], escalera: [''], piso: [''], puerta: [''], cp: [''], poblacion: [''], provincia: [''],
    });
  }

  private fila() {
    return this.nn.group({
      nombre: [''], nif: [''], cups: [''], consumoAnual: [''], alquilerDia: [''], iban: [''],
      correspondencia: ['CLIENTE' as CorrespondenciaVibra], correspondenciaOtra: [''],
      potencias: this.nn.array(PERIODOS.map(() => '')),
      direccion: this.direccion(),
    });
  }

  protected anadirFila(): void {
    if (this.filas.length >= MAX_FILAS) return;
    this.filas.push(this.fila());
    // Foco en el CUPS (o la empresa) de la fila nueva
    queueMicrotask(() => document.getElementById(`f${this.filas.length - 1}-${this.multiCif() ? 'nombre' : 'cups'}`)?.focus());
  }

  protected quitarFila(i: number): void {
    if (this.filas.length > 1) this.filas.removeAt(i);
    this.errores.set([]);
  }

  // ── Errores del servidor ─────────────────────────────────────

  /** «fila|campo» → primer mensaje; fila vacía = bloque común. */
  private readonly porCampo = computed(() => {
    const m = new Map<string, string>();
    for (const e of this.errores()) {
      const k = `${e.fila ?? ''}|${e.campo}`;
      if (!m.has(k)) m.set(k, e.mensaje);
    }
    return m;
  });

  /** Mensaje de error de un campo (fila 1..n; null = bloque común). */
  protected error(fila: number | null, campo: string): string | null {
    return this.porCampo().get(`${fila ?? ''}|${campo}`) ?? null;
  }

  protected idError(fila: number | null, campo: string): string {
    return `err-${fila ?? 'c'}-${campo.replace(/\W/g, '-')}`;
  }

  protected erroresDeFila(fila: number): number {
    return this.errores().filter((e) => e.fila === fila).length;
  }

  // ── Crear ────────────────────────────────────────────────────

  protected crear(): void {
    if (this.enviando()) return;
    const payload = this.payload();
    const locales = this.numerosNoValidos(payload);
    if (locales.length) { this.mostrarErrores(locales); return; }
    this.enviando.set(true);
    this.errores.set([]);
    this.service.crear(payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (lote) => {
        this.borrarBorrador();
        this.notify.success(`${lote.contratos.length} contratos creados (${lote.etiqueta})`);
        this.router.navigate(['/vibra/lotes', lote.id]);
      },
      error: (e: HttpErrorResponse) => {
        this.enviando.set(false);
        const cuerpo = e.error as Partial<VibraLoteErrores> | null;
        if (e.status === 422 && Array.isArray(cuerpo?.errores)) {
          this.mostrarErrores(cuerpo.errores);
        } else {
          this.notify.error(mensajeError(e, 'No se pudo crear el lote'));
        }
      },
    });
  }

  private mostrarErrores(errores: VibraLoteError[]): void {
    this.errores.set(errores);
    // Foco al resumen de errores para que se lea y se pueda ir a cada uno
    queueMicrotask(() => this.resumen()?.nativeElement.focus());
  }

  /** Números mal escritos (NaN), con los mismos campos que los errores del servidor. */
  private numerosNoValidos(p: VibraLotePayload): VibraLoteError[] {
    const e: VibraLoteError[] = [];
    const mal = (v: number | null) => v !== null && Number.isNaN(v);
    if (mal(p.producto.duracionMeses) || (p.producto.duracionMeses !== null && !Number.isInteger(p.producto.duracionMeses)))
      e.push({ fila: null, campo: 'producto.duracionMeses', mensaje: 'La duración debe ser un número entero de meses' });
    if (p.producto.precioEnergia.some(mal)) e.push({ fila: null, campo: 'producto.precioEnergia', mensaje: 'Algún precio de energía no es un número' });
    if (p.producto.precioPotencia.some(mal)) e.push({ fila: null, campo: 'producto.precioPotencia', mensaje: 'Algún precio de potencia no es un número' });
    p.filas.forEach((f, i) => {
      if (mal(f.consumoAnual)) e.push({ fila: i + 1, campo: 'consumoAnual', mensaje: 'El consumo no es un número' });
      if (mal(f.alquilerDia)) e.push({ fila: i + 1, campo: 'alquilerDia', mensaje: 'El alquiler no es un número' });
      if (f.potencias.some(mal)) e.push({ fila: i + 1, campo: 'potencias', mensaje: 'Alguna potencia no es un número' });
    });
    return e;
  }

  /** Ids del DOM a partir del campo del backend: «titular.x»/«producto.x» → c-x; fila n → f{n-1}-campo (potencias → pot1). */
  protected irAError(e: VibraLoteError): void {
    const campo = e.campo.replace(/^(titular|producto)\./, '');
    const id = e.fila == null ? `c-${campo}` : `f${e.fila - 1}-${campo === 'potencias' ? 'pot1' : campo}`;
    document.getElementById(id)?.focus();
  }

  private payload(): VibraLotePayload {
    const v = this.form.getRawValue();
    const dir = (d: Record<keyof VibraLoteDireccion, string>): VibraLoteDireccion => ({
      tipoVia: texto(d.tipoVia), via: texto(d.via), numero: texto(d.numero), escalera: texto(d.escalera),
      piso: texto(d.piso), puerta: texto(d.puerta), cp: texto(d.cp), poblacion: texto(d.poblacion),
      provincia: texto(d.provincia),
    });
    const multiCif = this.multiCif();
    const t = v.titular;
    const p = v.producto;
    return {
      tipo: this.tipo(),
      titular: {
        nombre: texto(t.nombre) ?? '', nif: texto(t.nif) ?? '', telefono1: texto(t.telefono1), telefono2: texto(t.telefono2),
        telefono3: texto(t.telefono3), email: texto(t.email), direccion: dir(t.direccion),
        ibanGeneral: multiCif ? null : texto(t.ibanGeneral),
      },
      producto: {
        tarifaAcceso: p.tarifaAcceso, indexado: p.tipoProducto === 'INDEXADO', duracionMeses: parseDecimal(p.duracionMeses),
        precioEnergia: p.tipoProducto === 'INDEXADO' ? [] : p.energia.slice(0, this.periodosEnergia()).map(parseDecimal),
        precioPotencia: p.tipoProducto === 'INDEXADO' ? [] : p.potencia.slice(0, this.periodosPotencia()).map(parseDecimal),
      },
      comun: {
        fechaFirma: texto(v.comun.fechaFirma), fechaActivacion: texto(v.comun.fechaActivacion), estado: texto(v.comun.estado),
        comercializadora: texto(v.comun.comercializadora), colaborador: texto(v.comun.colaborador),
      },
      filas: this.filas.getRawValue().map((f) => ({
        nombre: multiCif ? texto(f.nombre) : null,
        nif: multiCif ? texto(f.nif) : null,
        cups: texto(f.cups) ?? '',
        consumoAnual: parseDecimal(f.consumoAnual),
        alquilerDia: parseDecimal(f.alquilerDia),
        potencias: f.potencias.slice(0, this.periodosPotencia()).map(parseDecimal),
        iban: texto(f.iban),
        correspondencia: multiCif ? null : f.correspondencia,
        correspondenciaOtra: multiCif ? null : texto(f.correspondenciaOtra),
        direccion: dir(f.direccion),
      })),
    };
  }

  // ── Borrador (solo en esta pestaña: lleva DNI e IBAN) ───────

  private claveBorrador(): string {
    return `vibra-lote-borrador-${this.tipo()}`;
  }

  private guardarBorrador(): void {
    try {
      sessionStorage.setItem(this.claveBorrador(), JSON.stringify(this.form.getRawValue()));
    } catch { /* sin almacenamiento: no se guarda el borrador */ }
  }

  private restaurarBorrador(): void {
    let guardado: ReturnType<typeof this.form.getRawValue> | null = null;
    try {
      const raw = sessionStorage.getItem(this.claveBorrador());
      guardado = raw ? JSON.parse(raw) : null;
    } catch { guardado = null; }
    if (!guardado || !Array.isArray(guardado.filas)) return;
    while (this.filas.length < Math.min(guardado.filas.length, MAX_FILAS)) this.filas.push(this.fila());
    this.form.patchValue(guardado);
  }

  private borrarBorrador(): void {
    try { sessionStorage.removeItem(this.claveBorrador()); } catch { /* nada que borrar */ }
  }

  protected descartarBorrador(): void {
    this.borrarBorrador();
    this.errores.set([]);
    this.filas.clear();
    this.filas.push(this.fila());
    this.form.reset();
  }
}
