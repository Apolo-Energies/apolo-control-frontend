import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import {
  WikiArchivo, WikiBaseDatos, WikiCrearPagina, WikiGuardado, WikiGuardarPagina, WikiImportacion,
  WikiMover, WikiNodoArbol, WikiPagina, WikiPapeleraItem, WikiPropiedad, WikiPropiedadConfig,
  WikiResultadoBusqueda, WikiTipoPropiedad, WikiVista, WikiVistaConfig, WikiIcono,
} from './wiki.models';

/** Cliente de /api/wiki. */
@Injectable({ providedIn: 'root' })
export class WikiApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/wiki`;

  // ── Árbol y páginas ──
  arbol(): Observable<WikiNodoArbol[]> {
    return this.http.get<WikiNodoArbol[]>(`${this.base}/arbol`);
  }
  pagina(id: string): Observable<WikiPagina> {
    return this.http.get<WikiPagina>(`${this.base}/paginas/${id}`);
  }
  crearPagina(req: WikiCrearPagina): Observable<WikiPagina> {
    return this.http.post<WikiPagina>(`${this.base}/paginas`, req);
  }
  guardarPagina(id: string, req: WikiGuardarPagina): Observable<WikiGuardado> {
    return this.http.patch<WikiGuardado>(`${this.base}/paginas/${id}`, req);
  }
  mover(id: string, req: WikiMover): Observable<void> {
    return this.http.post<void>(`${this.base}/paginas/${id}/mover`, req);
  }
  duplicar(id: string): Observable<WikiPagina> {
    return this.http.post<WikiPagina>(`${this.base}/paginas/${id}/duplicar`, {});
  }
  aPapelera(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/paginas/${id}`);
  }

  // ── Papelera ──
  papelera(): Observable<WikiPapeleraItem[]> {
    return this.http.get<WikiPapeleraItem[]>(`${this.base}/papelera`);
  }
  restaurar(id: string): Observable<void> {
    return this.http.post<void>(`${this.base}/papelera/${id}/restaurar`, {});
  }
  borrarDefinitivo(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/papelera/${id}`);
  }

  // ── Bases de datos ──
  baseDatos(id: string): Observable<WikiBaseDatos> {
    return this.http.get<WikiBaseDatos>(`${this.base}/bases-datos/${id}`);
  }
  crearBaseDatos(req: { paginaId: string; enLinea: boolean; titulo: string }): Observable<WikiBaseDatos> {
    return this.http.post<WikiBaseDatos>(`${this.base}/bases-datos`, req);
  }
  guardarBaseDatos(
    id: string,
    req: { version: number; titulo?: string; icono?: WikiIcono | null; descripcion?: string | null },
  ): Observable<WikiGuardado> {
    return this.http.patch<WikiGuardado>(`${this.base}/bases-datos/${id}`, req);
  }
  crearPropiedad(
    baseId: string,
    req: { nombre: string; tipo: WikiTipoPropiedad; config?: WikiPropiedadConfig },
  ): Observable<WikiPropiedad> {
    return this.http.post<WikiPropiedad>(`${this.base}/bases-datos/${baseId}/propiedades`, req);
  }
  guardarPropiedad(
    id: string,
    req: Partial<Pick<WikiPropiedad, 'nombre' | 'tipo' | 'config' | 'posicion'>>,
  ): Observable<WikiPropiedad> {
    return this.http.patch<WikiPropiedad>(`${this.base}/propiedades/${id}`, req);
  }
  borrarPropiedad(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/propiedades/${id}`);
  }
  crearVista(baseId: string, req: { nombre: string; tipo: WikiVista['tipo']; config: WikiVistaConfig }): Observable<WikiVista> {
    return this.http.post<WikiVista>(`${this.base}/bases-datos/${baseId}/vistas`, req);
  }
  guardarVista(id: string, req: Partial<Pick<WikiVista, 'nombre' | 'config' | 'posicion'>>): Observable<WikiVista> {
    return this.http.patch<WikiVista>(`${this.base}/vistas/${id}`, req);
  }
  borrarVista(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/vistas/${id}`);
  }

  // ── Búsqueda ──
  buscar(q: string, limite = 20): Observable<WikiResultadoBusqueda[]> {
    const params = new HttpParams().set('q', q).set('limite', limite);
    return this.http.get<WikiResultadoBusqueda[]>(`${this.base}/buscar`, { params });
  }

  // ── Archivos ──
  subirArchivo(archivo: File, paginaId: string): Observable<WikiArchivo> {
    const form = new FormData();
    form.append('archivo', archivo);
    form.append('paginaId', paginaId);
    return this.http.post<WikiArchivo>(`${this.base}/archivos`, form);
  }
  archivo(id: string): Observable<Blob> {
    return this.http.get(`${this.base}/archivos/${id}`, { responseType: 'blob' });
  }

  // ── Importación ──
  importar(paquete: File): Observable<HttpEvent<WikiImportacion>> {
    const form = new FormData();
    form.append('paquete', paquete);
    return this.http.post<WikiImportacion>(`${this.base}/importaciones`, form, {
      reportProgress: true,
      observe: 'events',
    });
  }
  importacion(id: string): Observable<WikiImportacion> {
    return this.http.get<WikiImportacion>(`${this.base}/importaciones/${id}`);
  }
}
