import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { VibraLote, VibraLotePayload } from '../models';

@Injectable({ providedIn: 'root' })
export class VibraLoteService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/vibra/lotes`;

  /** 422 con VibraLoteErrores si algún dato no es válido: no se crea nada. */
  crear(payload: VibraLotePayload): Observable<VibraLote> {
    return this.http.post<VibraLote>(this.baseUrl, payload);
  }

  obtener(id: string): Observable<VibraLote> {
    return this.http.get<VibraLote>(`${this.baseUrl}/${id}`);
  }

  /** Un correo al email del lote con un PDF que une sus contratos; devuelve el lote actualizado. */
  enviarContratos(id: string): Observable<VibraLote> {
    return this.http.post<VibraLote>(`${this.baseUrl}/${id}/enviar-contratos`, null);
  }
}
