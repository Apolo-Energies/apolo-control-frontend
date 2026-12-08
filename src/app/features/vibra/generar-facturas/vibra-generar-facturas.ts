import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { StatusBadge, StatusTone } from '../../../shared/components/status-badge/status-badge';
import { Icon } from '../../../shared/icons/icon';
import { mensajeError } from '../../../shared/utils/http-error';
import { VibraBuzonFacturas } from './vibra-buzon-facturas';

import { VibraFacturaService } from '../../../core/services/vibra-factura.service';
import { AuthService } from '../../../core/auth';
import { MAX_PDF_COMPRA_BYTES, ResultadoCompraVibra } from '../../../core/models';
import { CellTail } from '../../../shared/components/cell-tail/cell-tail';

type EstadoFila = 'cola' | 'leyendo' | 'creado' | 'omitida' | 'error';

/** Un PDF de la tanda y en qué punto está. */
interface Fila {
  id: number;
  file: File;
  estado: EstadoFila;
  resultado: ResultadoCompraVibra | null;
  /** ms desde epoch al empezar a leerlo. */
  inicio: number | null;
}

const ESTADO: Record<EstadoFila, { label: string; tone: StatusTone }> = {
  cola: { label: 'En cola', tone: 'neutral' },
  leyendo: { label: 'Leyendo…', tone: 'info' },
  creado: { label: 'Borrador creado', tone: 'success' },
  omitida: { label: 'Omitida', tone: 'warning' },
  error: { label: 'Error', tone: 'danger' },
};

/**
 * Periodo ya facturado o con borrador: no es un fallo, se omite a propósito.
 * Copia literal de los mensajes de VibraFacturaService.comprobarPeriodoLibre (backend); si cambian allí, cambiar aquí.
 */
const OMITIDA = /^(Ya hay un borrador de ese periodo|Periodo ya facturado)/;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * «Generar facturas» (como Lotes de Kilowy): se suben los PDF de compra de la comercializadora y
 * cada uno se lee con el OCR y crea su borrador. Se mandan de uno en uno y cada fila muestra su estado. Pestaña «Buzón de facturas»: las que llegan por correo.
 */
@Component({
  selector: 'app-vibra-generar-facturas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, PageHeader, StatusBadge, Icon, VibraBuzonFacturas, CellTail],
  templateUrl: './vibra-generar-facturas.html',
})
export class VibraGenerarFacturas {
  private readonly service = inject(VibraFacturaService);
  private readonly auth = inject(AuthService);

  /** Pestaña: subida a mano o buzón (ADMIN, CONTABILIDAD; como el backend). */
  protected readonly tab = signal<'subir' | 'buzon'>('subir');
  protected readonly puedeVerBuzon = computed(() => this.auth.hasRole('admin', 'contabilidad'));

  protected readonly estados = ESTADO;
  protected readonly filas = signal<Fila[]>([]);
  protected readonly procesando = signal(false);
  /** Parar al terminar la que se está leyendo. */
  protected readonly parar = signal(false);
  /** Último aviso para lectores de pantalla (región polite). */
  protected readonly anuncio = signal('');
  /** Reloj para los segundos de la fila que se está leyendo. */
  protected readonly ahora = signal(Date.now());

  protected readonly total = computed(() => this.filas().length);
  protected readonly terminadas = computed(() => this.filas().filter((f) => f.estado !== 'cola' && f.estado !== 'leyendo').length);
  protected readonly creados = computed(() => this.filas().filter((f) => f.estado === 'creado').length);
  protected readonly errores = computed(() => this.filas().filter((f) => f.estado === 'error').length);
  protected readonly omitidas = computed(() => this.filas().filter((f) => f.estado === 'omitida').length);
  protected readonly enCola = computed(() => this.filas().filter((f) => f.estado === 'cola').length);
  /** «N borradores creados · N omitidas · N con error». */
  protected readonly resumen = computed(() => [
    plural(this.creados(), 'borrador creado', 'borradores creados'),
    this.omitidas() ? plural(this.omitidas(), 'omitida', 'omitidas') : '',
    this.errores() ? `${this.errores()} con error` : '',
  ].filter(Boolean).join(' · '));
  protected readonly leyendo = computed(() => this.filas().find((f) => f.estado === 'leyendo') ?? null);
  /** Posición (1..n) de la que se está leyendo. */
  protected readonly posicion = computed(() => {
    const l = this.leyendo();
    return l ? this.filas().indexOf(l) + 1 : 0;
  });

  private siguienteId = 0;
  /** Al salir de la pantalla no se mandan más PDF. */
  private destruido = false;
  private reloj: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.pararReloj();
    });
  }

  protected elegir(input: HTMLInputElement): void {
    const nuevos = Array.from(input.files ?? []).map((file): Fila => ({
      id: this.siguienteId++, file, estado: 'cola', resultado: null, inicio: null,
    }));
    input.value = '';
    if (!nuevos.length) return;
    // Lo creado u omitido de una tanda anterior sale; lo pendiente y lo fallido se conservan
    this.filas.update((fs) => [...fs.filter((f) => f.estado === 'cola' || f.estado === 'error'), ...nuevos]);
  }

  protected quitar(f: Fila): void {
    this.filas.update((fs) => fs.filter((x) => x.id !== f.id));
  }

  protected limpiar(): void {
    this.filas.set([]);
    this.anuncio.set('');
  }

  /** Lee las filas en cola, de una en una. */
  protected async procesar(): Promise<void> {
    if (this.procesando() || !this.enCola()) return;
    this.procesando.set(true);
    this.parar.set(false);
    this.arrancarReloj();
    let fila: Fila | undefined;
    while (!this.parar() && !this.destruido && (fila = this.filas().find((f) => f.estado === 'cola'))) {
      await this.leer(fila);
    }
    this.pararReloj();
    this.procesando.set(false);
    this.anuncio.set(`${this.anuncio()} Terminado: ${this.resumen()}.` + (this.enCola() ? ` ${this.enCola()} sin leer.` : ''));
  }

  /** Vuelve a poner en cola una fila con error (o todas) y sigue con la cola. */
  protected reintentar(f?: Fila): void {
    this.filas.update((fs) => fs.map((x) => (x.estado === 'error' && (!f || x.id === f.id)
      ? { ...x, estado: 'cola' as const, resultado: null, inicio: null } : x)));
    void this.procesar();
  }

  protected segundos(f: Fila): number {
    return f.inicio ? Math.max(0, Math.floor((this.ahora() - f.inicio) / 1000)) : 0;
  }

  private async leer(fila: Fila): Promise<void> {
    const inicio = Date.now();
    this.actualizar(fila.id, { estado: 'leyendo', inicio });
    const r = await this.uno(fila.file);
    const estado: EstadoFila = r.facturaId ? 'creado' : OMITIDA.test(r.error ?? '') ? 'omitida' : 'error';
    this.actualizar(fila.id, { estado, resultado: r });
    this.anuncio.set(`${fila.file.name}: ${ESTADO[estado].label}${r.error ? `, ${r.error}` : ''}.`);
  }

  private actualizar(id: number, cambios: Partial<Fila>): void {
    this.filas.update((fs) => fs.map((f) => (f.id === id ? { ...f, ...cambios } : f)));
  }

  private async uno(file: File): Promise<ResultadoCompraVibra> {
    const fallo = (error: string): ResultadoCompraVibra => ({ archivo: file.name, facturaId: null, titular: null, cups: null, error });
    if (file.size > MAX_PDF_COMPRA_BYTES) return fallo('El PDF pasa de 10 MB');
    try {
      const [r] = await firstValueFrom(this.service.generar(file));
      return r ?? fallo('Sin respuesta del servidor');
    } catch (err) {
      // Sin sesión las demás también fallarían: se para la tanda
      if ((err as HttpErrorResponse).status === 401) this.parar.set(true);
      return fallo(mensajeError(err as HttpErrorResponse, 'No se pudo procesar'));
    }
  }

  private arrancarReloj(): void {
    this.pararReloj();
    this.ahora.set(Date.now());
    this.reloj = setInterval(() => this.ahora.set(Date.now()), 1000);
  }

  private pararReloj(): void {
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = null;
  }
}
