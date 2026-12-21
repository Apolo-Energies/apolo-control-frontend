import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { User } from '../../../core/models';
import { ConfirmService } from '../../../core/services/confirm.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UserService } from '../../../core/services/user.service';
import { mensajeError } from '../../../shared/utils/http-error';
import { esConflicto } from '../data/errores';
import { DIAS_PAPELERA, SIN_TITULO } from '../data/texto';
import { WikiApiService } from '../data/wiki-api.service';
import {
  WikiBaseDatos, WikiFila, WikiIcono, WikiPropiedad, WikiPropiedadConfig, WikiTipoPropiedad, WikiValor, WikiVista,
  WikiVistaConfig,
} from '../data/wiki.models';

/** Orden relativo que acepta el backend en propiedades y vistas. */
interface Posicion {
  antesDe?: string | null;
  despuesDe?: string | null;
}

type CambiosPropiedad = Partial<Pick<WikiPropiedad, 'nombre' | 'tipo' | 'config'>> & Posicion;

const ESPERA_VISTA = 400;

/** Bases de datos abiertas: caché compartida por tablas, tableros, panel de fila y propiedades de página. */
@Injectable({ providedIn: 'root' })
export class WikiBases {
  private readonly api = inject(WikiApiService);
  private readonly avisos = inject(NotificationService);
  private readonly confirm = inject(ConfirmService);
  private readonly usuariosApi = inject(UserService);

  private readonly mapa = signal<ReadonlyMap<string, WikiBaseDatos>>(new Map());
  private readonly fallidas = signal<ReadonlySet<string>>(new Set());
  private readonly cargas = new Map<string, Promise<void>>();
  /** Guardados en serie por fila (cada uno necesita la versión del anterior). */
  private readonly colas = new Map<string, Promise<unknown>>();
  private readonly vistasPendientes = new Map<string, { timer: ReturnType<typeof setTimeout>; config: WikiVistaConfig }>();
  private cargaUsuarios: Promise<void> | null = null;

  /** Usuarios de Control para la propiedad persona. */
  readonly usuarios = signal<User[]>([]);

  base(id: string): WikiBaseDatos | undefined {
    return this.mapa().get(id);
  }

  conError(id: string): boolean {
    return this.fallidas().has(id);
  }

  fila(baseId: string, filaId: string): WikiFila | undefined {
    return this.base(baseId)?.filas.find((f) => f.id === filaId);
  }

  /** Carga la base (una sola petición a la vez); `forzar` la vuelve a pedir. */
  cargar(id: string, forzar = false): Promise<void> {
    if (!forzar && this.mapa().has(id)) return Promise.resolve();
    const enCurso = this.cargas.get(id);
    if (enCurso && !forzar) return enCurso;
    const p = firstValueFrom(this.api.baseDatos(id)).then(
      (b) => {
        this.poner(b);
        this.fallidas.update((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : s));
      },
      () => this.fallidas.update((s) => new Set(s).add(id)),
    );
    this.cargas.set(id, p);
    void p.then(() => {
      if (this.cargas.get(id) === p) this.cargas.delete(id);
    });
    return p;
  }

  cargarUsuarios(): void {
    this.cargaUsuarios ??= firstValueFrom(this.usuariosApi.activos()).then(
      (u) => this.usuarios.set(u),
      () => {
        this.cargaUsuarios = null;
      },
    );
  }

  // ── Base ──

  async guardarBase(id: string, cambios: { titulo?: string; icono?: WikiIcono | null }): Promise<void> {
    const b = this.base(id);
    if (!b) return;
    this.cambiar(id, (x) => ({ ...x, ...cambios }));
    try {
      const r = await firstValueFrom(this.api.guardarBaseDatos(id, { version: b.version, ...cambios }));
      this.cambiar(id, (x) => ({ ...x, version: r.version }));
    } catch (e) {
      this.avisos.error(esConflicto(e) ? 'Otra persona cambió la base de datos; se ha recargado' : 'No se pudo guardar la base de datos');
      await this.cargar(id, true);
    }
  }

  // ── Filas ──

  /** Guarda título o propiedades de una fila (solo las claves cambiadas; null borra). Maneja el 409. */
  guardarFila(baseId: string, filaId: string, cambios: { titulo?: string; propiedades?: Record<string, WikiValor> }): Promise<boolean> {
    this.cambiarFila(baseId, filaId, (f) => ({
      ...f,
      titulo: cambios.titulo ?? f.titulo,
      propiedades: cambios.propiedades ? { ...f.propiedades, ...cambios.propiedades } : f.propiedades,
    }));
    return this.enCola(filaId, async () => {
      try {
        const version = this.fila(baseId, filaId)?.version;
        if (version === undefined) throw new Error('Fila no cargada');
        const r = await firstValueFrom(this.api.guardarPagina(filaId, { version, ...cambios }));
        this.cambiarFila(baseId, filaId, (f) => ({ ...f, version: r.version, editadoEl: r.editadoEl }));
        return true;
      } catch (e) {
        this.avisos.error(
          esConflicto(e) ? 'Otra persona cambió esta fila mientras tanto. Se ha recargado: vuelve a intentarlo.' : 'No se pudo guardar la fila',
        );
        await this.recargarFila(baseId, filaId);
        return false;
      }
    });
  }

  async recargarFila(baseId: string, filaId: string): Promise<void> {
    try {
      const p = await firstValueFrom(this.api.pagina(filaId));
      this.cambiarFila(baseId, filaId, (f) => ({
        ...f, titulo: p.titulo, icono: p.icono, propiedades: p.propiedades ?? {}, version: p.version, editadoEl: p.editadoEl,
      }));
    } catch {
      await this.cargar(baseId, true);
    }
  }

  /** Crea una fila al final (o tras `despuesDe`) y devuelve su id. */
  async crearFila(baseId: string, datos: { propiedades?: Record<string, WikiValor>; despuesDe?: string | null; titulo?: string }): Promise<string | null> {
    try {
      const p = await firstValueFrom(
        this.api.crearPagina({ baseDatosId: baseId, titulo: datos.titulo ?? '', despuesDe: datos.despuesDe ?? null, propiedades: datos.propiedades }),
      );
      await this.cargar(baseId, true);
      return p.id;
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo crear la fila'));
      return null;
    }
  }

  /** Cambia el orden manual de una fila (antes o después de otra). */
  async moverFila(baseId: string, filaId: string, antesDe: string | null, despuesDe: string | null): Promise<void> {
    this.cambiar(baseId, (b) => {
      const fila = b.filas.find((f) => f.id === filaId);
      if (!fila) return b;
      const resto = b.filas.filter((f) => f.id !== filaId);
      const ref = antesDe ?? despuesDe;
      const i = ref ? resto.findIndex((f) => f.id === ref) : -1;
      const pos = i < 0 ? resto.length : antesDe ? i : i + 1;
      return { ...b, filas: [...resto.slice(0, pos), fila, ...resto.slice(pos)] };
    });
    // En la cola de la fila: mover cambia su versión.
    await this.enCola(filaId, () =>
      firstValueFrom(this.api.mover(filaId, { padreId: null, antesDe, despuesDe })).catch((e) => this.avisos.error(mensajeError(e, 'No se pudo mover la fila'))),
    );
    await this.cargar(baseId, true);
  }

  /** Pide confirmación y manda la fila a la papelera; false si se cancela. */
  async confirmarBorrarFila(baseId: string, f: WikiFila): Promise<boolean> {
    const ok = await this.confirm.ask({
      header: 'Borrar fila',
      message: `«${f.titulo || SIN_TITULO}» irá a la papelera. Podrás restaurarla durante ${DIAS_PAPELERA} días.`,
      acceptLabel: 'Borrar',
      variant: 'danger',
    });
    if (ok) await this.borrarFila(baseId, f.id);
    return ok;
  }

  async borrarFila(baseId: string, filaId: string): Promise<boolean> {
    try {
      await firstValueFrom(this.api.aPapelera(filaId));
      this.cambiar(baseId, (b) => ({ ...b, filas: b.filas.filter((f) => f.id !== filaId) }));
      return true;
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo borrar la fila'));
      return false;
    }
  }

  // ── Propiedades ──

  async crearPropiedad(
    baseId: string,
    req: { nombre: string; tipo: WikiTipoPropiedad; config?: WikiPropiedadConfig } & Posicion,
  ): Promise<WikiPropiedad | null> {
    try {
      const p = await firstValueFrom(this.api.crearPropiedad(baseId, req));
      this.cambiar(baseId, (b) => ({ ...b, propiedades: [...b.propiedades, p] }));
      return p;
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo crear la propiedad'));
      return null;
    }
  }

  async guardarPropiedad(baseId: string, propId: string, cambios: CambiosPropiedad): Promise<boolean> {
    const { nombre, config } = cambios;
    if (!cambios.tipo) {
      const datos = { ...(nombre !== undefined && { nombre }), ...(config && { config }) };
      this.cambiar(baseId, (b) => ({ ...b, propiedades: b.propiedades.map((p) => (p.id === propId ? { ...p, ...datos } : p)) }));
    }
    try {
      const r = await firstValueFrom(this.api.guardarPropiedad(propId, cambios));
      this.cambiar(baseId, (b) => ({ ...b, propiedades: b.propiedades.map((p) => (p.id === propId ? r : p)) }));
      // Al cambiar de tipo, el backend convierte los valores de todas las filas.
      if (cambios.tipo) await this.cargar(baseId, true);
      return true;
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo guardar la propiedad'));
      await this.cargar(baseId, true);
      return false;
    }
  }

  async borrarPropiedad(baseId: string, propId: string): Promise<void> {
    try {
      await firstValueFrom(this.api.borrarPropiedad(propId));
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo borrar la propiedad'));
    }
    await this.cargar(baseId, true);
  }

  // ── Vistas ──

  async crearVista(baseId: string, req: { nombre: string; tipo: WikiVista['tipo']; config: WikiVistaConfig } & Posicion): Promise<WikiVista | null> {
    try {
      const v = await firstValueFrom(this.api.crearVista(baseId, req));
      this.cambiar(baseId, (b) => ({ ...b, vistas: [...b.vistas, v] }));
      return v;
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo crear la vista'));
      return null;
    }
  }

  /** Cambia nombre o config de una vista al momento y la guarda (la config, agrupando cambios seguidos). */
  guardarVista(baseId: string, vistaId: string, cambios: { nombre?: string; config?: WikiVistaConfig }): void {
    this.cambiar(baseId, (b) => ({ ...b, vistas: b.vistas.map((v) => (v.id === vistaId ? { ...v, ...cambios } : v)) }));
    if (cambios.nombre !== undefined) {
      firstValueFrom(this.api.guardarVista(vistaId, { nombre: cambios.nombre })).catch((e) => this.avisos.error(mensajeError(e, 'No se pudo renombrar la vista')));
    }
    if (!cambios.config) return;
    const previo = this.vistasPendientes.get(vistaId);
    if (previo) clearTimeout(previo.timer);
    const config = cambios.config;
    const timer = setTimeout(() => {
      this.vistasPendientes.delete(vistaId);
      firstValueFrom(this.api.guardarVista(vistaId, { config })).catch((e) => this.avisos.error(mensajeError(e, 'No se pudo guardar la vista')));
    }, ESPERA_VISTA);
    this.vistasPendientes.set(vistaId, { timer, config });
  }

  async borrarVista(baseId: string, vistaId: string): Promise<boolean> {
    try {
      await firstValueFrom(this.api.borrarVista(vistaId));
      this.cambiar(baseId, (b) => ({ ...b, vistas: b.vistas.filter((v) => v.id !== vistaId) }));
      return true;
    } catch (e) {
      this.avisos.error(esConflicto(e) ? 'Tiene que quedar al menos una vista' : 'No se pudo borrar la vista');
      return false;
    }
  }

  // ── Internos ──

  private poner(b: WikiBaseDatos): void {
    this.mapa.update((m) => new Map(m).set(b.id, b));
  }

  private cambiar(id: string, fn: (b: WikiBaseDatos) => WikiBaseDatos): void {
    const b = this.base(id);
    if (b) this.poner(fn(b));
  }

  private cambiarFila(baseId: string, filaId: string, fn: (f: WikiFila) => WikiFila): void {
    this.cambiar(baseId, (b) => ({ ...b, filas: b.filas.map((f) => (f.id === filaId ? fn(f) : f)) }));
  }

  private enCola<T>(clave: string, tarea: () => Promise<T>): Promise<T> {
    const previa = this.colas.get(clave) ?? Promise.resolve();
    const p = previa.then(tarea, tarea);
    this.colas.set(clave, p);
    const fin = () => {
      if (this.colas.get(clave) === p) this.colas.delete(clave);
    };
    p.then(fin, fin);
    return p;
  }
}
