import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  Page, PageRequest, VibraPuntoCondicionPayload, VibraPuntoDireccion, VibraPuntoFicha, VibraPuntoFilter,
  VibraPuntoLectura, VibraPuntoLecturaPayload, VibraPuntoListItem, VibraPuntoPayload,
} from '../models';
import { buildParams } from '../http/http-params.util';

@Injectable({ providedIn: 'root' })
export class VibraPuntoService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/vibra/puntos`;

  list(filter: VibraPuntoFilter = {}, page: PageRequest = {}): Observable<Page<VibraPuntoListItem>> {
    return this.http.get<Page<VibraPuntoListItem>>(this.baseUrl, { params: buildParams({ ...filter, ...page }) });
  }

  exportExcel(filter: VibraPuntoFilter = {}): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/export.xlsx`, { params: buildParams(filter), responseType: 'blob' });
  }

  ficha(id: string): Observable<VibraPuntoFicha> {
    return this.http.get<VibraPuntoFicha>(`${this.baseUrl}/${id}`);
  }

  /** 409 si el CUPS ya existe (el mensaje dice de qué cliente). */
  crear(payload: VibraPuntoPayload): Observable<VibraPuntoFicha> {
    return this.http.post<VibraPuntoFicha>(this.baseUrl, payload);
  }

  direccion(id: string, d: VibraPuntoDireccion): Observable<VibraPuntoFicha> {
    return this.http.put<VibraPuntoFicha>(`${this.baseUrl}/${id}/direccion`, d);
  }

  /** 422 si la fecha es futura o no es posterior a las condiciones vigentes. */
  condiciones(id: string, c: VibraPuntoCondicionPayload): Observable<VibraPuntoFicha> {
    return this.http.post<VibraPuntoFicha>(`${this.baseUrl}/${id}/condiciones`, c);
  }

  /** 409 si ya hay una del mismo día y procedencia; aviso si baja respecto a la anterior. */
  anadirLectura(id: string, l: VibraPuntoLecturaPayload): Observable<{ lectura: VibraPuntoLectura; aviso: string | null }> {
    return this.http.post<{ lectura: VibraPuntoLectura; aviso: string | null }>(`${this.baseUrl}/${id}/lecturas`, l);
  }

  borrarLectura(id: string, lecturaId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/lecturas/${lecturaId}`);
  }
}
