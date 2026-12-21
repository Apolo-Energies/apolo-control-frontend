import { firstValueFrom } from 'rxjs';

import { esConflicto } from '../data/errores';
import type { EstadoGuardado } from '../data/wiki-store';
import type { WikiApiService } from '../data/wiki-api.service';
import type { WikiGuardarPagina } from '../data/wiki.models';

type Cambios = Omit<WikiGuardarPagina, 'version'>;

const ESPERA_MS = 1000;
const REINTENTO_MS = 5000;

/** Guarda una página 1 s después del último cambio, con control de versión. */
export class WikiAutosave {
  private pendiente: Cambios = {};
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private enVuelo: Promise<void> | null = null;
  private cerrado = false;
  private conflicto = false;
  /** El contenido cambió; se lee de `leerContenido` al enviar. */
  private contenidoSucio = false;
  leerContenido: (() => WikiGuardarPagina['contenido']) | null = null;

  constructor(
    private readonly api: WikiApiService,
    private readonly id: string,
    private version: number,
    private readonly estado: (e: EstadoGuardado) => void,
    private readonly alGuardar?: (version: number) => void,
  ) {
    addEventListener('beforeunload', this.avisarSalida);
  }

  get hayCambios(): boolean {
    return this.contenidoSucio || Object.keys(this.pendiente).length > 0;
  }

  /** Marca el contenido del editor como cambiado. */
  contenidoCambiado(): void {
    if (this.cerrado) return;
    this.contenidoSucio = true;
    this.estado('pendiente');
    this.reprogramar(ESPERA_MS);
  }

  /** Acumula cambios y reprograma el guardado. */
  programar(cambios: Cambios): void {
    if (this.cerrado) return;
    this.pendiente = { ...this.pendiente, ...cambios };
    this.estado('pendiente');
    this.reprogramar(ESPERA_MS);
  }

  /** Guarda ya lo pendiente (al salir de la página). */
  async vaciar(): Promise<void> {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    await this.enVuelo;
    if (this.hayCambios) await this.enviar();
  }

  /** Vacía y deja de aceptar cambios. */
  async cerrar(): Promise<void> {
    removeEventListener('beforeunload', this.avisarSalida);
    await this.vaciar();
    this.cerrado = true;
  }

  private reprogramar(ms: number): void {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      void this.enviar();
    }, ms);
  }

  private async enviar(): Promise<void> {
    if (this.conflicto) return;
    if (this.enVuelo) {
      await this.enVuelo;
      if (!this.hayCambios) return;
    }
    const cambios: Cambios = { ...this.pendiente };
    if (this.contenidoSucio && this.leerContenido) cambios.contenido = this.leerContenido();
    if (!Object.keys(cambios).length) return;
    this.pendiente = {};
    this.contenidoSucio = false;
    this.estado('guardando');
    this.enVuelo = (async () => {
      try {
        const r = await firstValueFrom(this.api.guardarPagina(this.id, { ...cambios, version: this.version }));
        this.version = r.version;
        this.alGuardar?.(r.version);
        this.estado(this.hayCambios ? 'pendiente' : 'guardado');
      } catch (e) {
        // Los cambios no enviados vuelven a la cola sin pisar los más nuevos
        const { contenido, ...resto } = cambios;
        this.pendiente = { ...resto, ...this.pendiente };
        if (contenido) this.contenidoSucio = true;
        if (esConflicto(e)) {
          this.conflicto = this.cerrado = true;
          this.estado('conflicto');
        } else {
          this.estado('error');
          this.reprogramar(REINTENTO_MS);
        }
      } finally {
        this.enVuelo = null;
      }
    })();
    await this.enVuelo;
  }

  private readonly avisarSalida = (e: BeforeUnloadEvent) => {
    if (this.hayCambios || this.enVuelo) e.preventDefault();
  };
}
