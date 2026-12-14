import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Customer, CustomerFilter, CustomerPayload, Page, PageRequest, PortalBlock } from '../models';
import { buildParams } from '../http/http-params.util';

@Injectable({ providedIn: 'root' })
export class CustomerService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/clientes`;

  list(filter: CustomerFilter = {}, page: PageRequest = {}): Observable<Page<Customer>> {
    return this.http.get<Page<Customer>>(this.baseUrl, {
      params: buildParams({
        q: filter.q,
        soloActivos: filter.activeOnly,
        ...page,
      }),
    });
  }

  getById(id: string): Observable<Customer> {
    return this.http.get<Customer>(`${this.baseUrl}/${id}`);
  }

  getByNif(nif: string): Observable<Customer> {
    return this.http.get<Customer>(`${this.baseUrl}/nif/${nif}`);
  }

  create(body: CustomerPayload): Observable<Customer> {
    return this.http.post<Customer>(this.baseUrl, body);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  listByBranch(branchId: string, page: PageRequest = {}): Observable<Page<Customer>> {
    return this.http.get<Page<Customer>>(`${this.baseUrl}/por-delegacion/${branchId}`, {
      params: buildParams(page),
    });
  }

  listByGroup(groupId: string, page: PageRequest = {}): Observable<Page<Customer>> {
    return this.http.get<Page<Customer>>(`${this.baseUrl}/por-grupo/${groupId}`, {
      params: buildParams(page),
    });
  }

  /** Partial update: omitted fields are kept, an empty string clears a text field or the branch/group. */
  patch(id: string, body: Record<string, string | boolean | null>): Observable<Customer> {
    return this.http.patch<Customer>(`${this.baseUrl}/${id}`, body);
  }

  /** Emails blocked from asking for app access codes (hourly limit). */
  portalBlocks(): Observable<PortalBlock[]> {
    return this.http.get<PortalBlock[]>(`${this.baseUrl}/acceso-app/bloqueos`);
  }

  /** Lifts the block: the customer can ask for a new code right away. */
  unblockPortal(email: string): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/acceso-app/desbloquear`, { email });
  }

  exportCsv(filter: CustomerFilter = {}): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/export/csv`, {
      params: buildParams({ q: filter.q }),
      responseType: 'blob',
    });
  }
}
