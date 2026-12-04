import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { TableSkeleton } from '../../../shared/components/table-skeleton/table-skeleton';
import { Icon } from '../../../shared/icons/icon';
import { AuthService } from '../../../core/auth';
import { VibraPuntoService } from '../../../core/services/vibra-punto.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Page, TIPO_SUMINISTRO_VIBRA_LABEL, TipoSuministroVibra, VibraPuntoListItem } from '../../../core/models';
import { ariaSort } from '../../../shared/utils/sort';
import { mensajeError } from '../../../shared/utils/http-error';

/** Puntos de suministro Vibra (como Contratos → Puntos de suministro de Kilowy). */
@Component({
  selector: 'app-vibra-puntos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, NgTemplateOutlet, PageHeader, Pagination, TableSkeleton, Icon],
  templateUrl: './vibra-puntos.html',
})
export class VibraPuntos {
  private readonly service = inject(VibraPuntoService);
  private readonly notify = inject(NotificationService);
  private readonly auth = inject(AuthService);

  protected readonly puedeEditar = computed(() => this.auth.hasRole('admin', 'operaciones'));
  protected readonly tipoSuministro = TIPO_SUMINISTRO_VIBRA_LABEL;

  protected readonly result = signal<Page<VibraPuntoListItem> | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(0);
  protected readonly size = signal(20);
  protected readonly sortField = signal('cups');
  protected readonly sortDir = signal<'asc' | 'desc'>('asc');
  protected q = '';
  protected tipo: TipoSuministroVibra | '' = '';

  protected readonly rows = computed(() => this.result()?.content ?? []);
  protected readonly total = computed(() => this.result()?.totalElements ?? 0);
  protected readonly totalPages = computed(() => this.result()?.totalPages ?? 0);

  constructor() { this.load(); }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.list(this.filtro(), { page: this.page(), size: this.size(), sort: `${this.sortField()},${this.sortDir()}` }).subscribe({
      next: (r) => { this.result.set(r); this.loading.set(false); },
      error: (err: HttpErrorResponse) => {
        this.error.set(mensajeError(err, 'Error al cargar los puntos de suministro'));
        this.loading.set(false);
      },
    });
  }

  protected buscar(): void { this.page.set(0); this.load(); }
  protected limpiarFiltros(): void { this.q = ''; this.tipo = ''; this.buscar(); }
  protected onPage(p: number): void { this.page.set(p); this.load(); }
  protected onPageSize(s: number): void { this.size.set(s); this.page.set(0); this.load(); }

  protected setSort(campo: string): void {
    if (this.sortField() === campo) this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
    else { this.sortField.set(campo); this.sortDir.set('asc'); }
    this.buscar();
  }

  protected ariaSort(campo: string): 'ascending' | 'descending' | null {
    return ariaSort(this.sortField() === campo, this.sortDir());
  }

  protected exportExcel(): void {
    this.service.exportExcel(this.filtro()).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'vibra-puntos.xlsx';
        document.body.appendChild(a); a.click();
        document.body.removeChild(a); URL.revokeObjectURL(url);
      },
      error: () => this.notify.error('Error al descargar Excel'),
    });
  }

  private filtro() {
    return { q: this.q || undefined, tipo: this.tipo || undefined };
  }
}
