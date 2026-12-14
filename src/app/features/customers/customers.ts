import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';

import { PageHeader } from '../../shared/components/page-header/page-header';
import { StatusBadge } from '../../shared/components/status-badge/status-badge';
import { Pagination } from '../../shared/components/pagination/pagination';
import { TableSkeleton } from '../../shared/components/table-skeleton/table-skeleton';
import { LoadingOverlay } from '../../shared/components/loading-overlay/loading-overlay';
import { FormDialog } from '../../shared/components/form-dialog/form-dialog';
import { Icon } from '../../shared/icons/icon';
import { CustomerService } from '../../core/services/customer.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { GlobalLoadingService } from '../../core/services/global-loading.service';
import { NotificationService } from '../../core/services/notification.service';
import { ScoringService } from '../../core/services/scoring.service';
import { MasterDataService } from '../../core/services/master-data.service';
import { ApiErrorResponse, Customer, Page, PortalBlock } from '../../core/models';
import { formatDate, safeText } from '../../shared/utils/format';

@Component({
  selector: 'app-customers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    PageHeader,
    StatusBadge,
    Pagination,
    TableSkeleton,
    LoadingOverlay,
    FormDialog,
    Icon,
  ],
  templateUrl: './customers.html',
})
export class Customers {
  private readonly service = inject(CustomerService);
  private readonly confirm = inject(ConfirmService);
  private readonly globalLoading = inject(GlobalLoadingService);
  private readonly notify = inject(NotificationService);
  private readonly scoringService = inject(ScoringService);
  private readonly masterData = inject(MasterDataService);
  private readonly fb = inject(FormBuilder);

  protected search = '';
  protected activeOnly = false;

  protected readonly loading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly result = signal<Page<Customer> | null>(null);
  protected readonly page = signal(0);
  protected readonly size = signal(20);

  protected readonly modalOpen = signal(false);
  /** Customer being edited; null when the dialog creates a new one. */
  protected readonly editing = signal<Customer | null>(null);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  // Full cached lists: a paged request (first 100) left some customers' branch out of the select.
  protected readonly branches = computed(() => [...this.masterData.delegaciones()].sort(byName));
  protected readonly groups = computed(() => [...this.masterData.grupos()].sort(byName));

  protected readonly scoringModalOpen = signal(false);
  protected readonly scoringSubmitting = signal(false);
  protected readonly scoringFormError = signal<string | null>(null);
  private _scoringTarget: Customer | null = null;

  protected readonly scoringForm = this.fb.nonNullable.group({
    puntuacion: [1, [Validators.required, Validators.min(1), Validators.max(10)]],
    comentarios: [''],
    vigilancia: [false],
    fechaActivacionVigilancia: [''],
  });

  protected readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required]],
    nif: [''],
    delegacionId: [''],
    grupoId: [''],
    contacto: [''],
    telefono: [''],
    email: ['', [Validators.email]],
    comercial: [''],
    activo: [true],
  });

  protected readonly rows = computed(() => this.result()?.content ?? []);
  protected readonly totalElements = computed(() => this.result()?.totalElements ?? 0);
  protected readonly totalPages = computed(() => this.result()?.totalPages ?? 0);

  private debounce: ReturnType<typeof setTimeout> | null = null;

  /** App sign-in blocks (too many codes in an hour). They lift on their own at `hasta`. */
  private readonly portalBlocks = signal<PortalBlock[]>([]);
  private readonly now = signal(Date.now());
  protected readonly activeBlocks = computed(() =>
    this.portalBlocks().filter((b) => Date.parse(b.hasta) > this.now()),
  );
  private readonly blockByEmail = computed(
    () => new Map(this.activeBlocks().map((b) => [b.email.trim().toLowerCase(), b])),
  );
  protected readonly unblocking = signal<ReadonlySet<string>>(new Set());

  constructor() {
    this.reload(0);
    // Hides blocks as they expire without reloading the page.
    const tick = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
  }

  protected blockFor(email: string | null): PortalBlock | undefined {
    return email ? this.blockByEmail().get(email.trim().toLowerCase()) : undefined;
  }

  protected blockUntil(block: PortalBlock): string {
    return new Date(block.hasta).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  private loadPortalBlocks(): void {
    // Optional information: the list still works if this fails.
    this.service.portalBlocks().subscribe({
      next: (blocks) => {
        this.now.set(Date.now());
        this.portalBlocks.set(blocks);
      },
      error: () => this.portalBlocks.set([]),
    });
  }

  protected showCustomersOf(email: string): void {
    this.search = email;
    this.reload(0);
  }

  protected async unblockPortal(block: PortalBlock): Promise<void> {
    const ok = await this.confirm.ask({
      header: 'Desbloquear acceso a la app',
      message:
        `<b>${escapeHtml(block.email)}</b> ha pedido ${block.envios} códigos en la última hora y no puede pedir más ` +
        `hasta las ${this.blockUntil(block)}. Si lo desbloqueas, podrá pedir un código nuevo ahora mismo. ¿Continuar?`,
      acceptLabel: 'Sí, desbloquear',
      rejectLabel: 'Cancelar',
    });
    if (!ok) {
      return;
    }
    const key = block.email.trim().toLowerCase();
    this.unblocking.update((s) => new Set(s).add(key));
    const done = () =>
      this.unblocking.update((s) => {
        const next = new Set(s);
        next.delete(key);
        return next;
      });
    this.service.unblockPortal(block.email).subscribe({
      next: () => {
        done();
        this.portalBlocks.update((list) => list.filter((b) => b.email.trim().toLowerCase() !== key));
        this.notify.success(`${block.email} ya puede pedir un código nuevo`);
      },
      error: (err: HttpErrorResponse) => {
        done();
        // 404: it was no longer blocked (expired meanwhile); refresh to show the real state.
        this.notify.error(extractMessage(err));
        this.loadPortalBlocks();
      },
    });
  }

  protected reload(page: number): void {
    this.loadPortalBlocks();
    this.page.set(page);
    this.loading.set(true);
    this.errorMessage.set(null);
    this.service
      .list(
        {
          q: this.search.trim() || undefined,
          activeOnly: this.activeOnly || undefined,
        },
        { page, size: this.size(), sort: 'nombre,asc' },
      )
      .subscribe({
        next: (response) => {
          this.result.set(response);
          this.loading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorMessage.set(extractMessage(err));
          this.loading.set(false);
        },
      });
  }

  protected onSearchChange(): void {
    if (this.debounce) {
      clearTimeout(this.debounce);
    }
    this.debounce = setTimeout(() => this.reload(0), 300);
  }

  protected onSizeChange(size: number): void {
    this.size.set(size);
    this.reload(0);
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.formError.set(null);
    this.form.reset({
      nombre: '',
      nif: '',
      delegacionId: '',
      grupoId: '',
      contacto: '',
      telefono: '',
      email: '',
      comercial: '',
      activo: true,
    });
    this.loadSelectsIfNeeded();
    this.modalOpen.set(true);
  }

  protected openEdit(customer: Customer): void {
    this.editing.set(customer);
    this.formError.set(null);
    this.form.reset({
      nombre: customer.nombre ?? '',
      nif: customer.nif ?? '',
      delegacionId: customer.delegacionId ?? '',
      grupoId: customer.grupoId ?? '',
      contacto: customer.contacto ?? '',
      telefono: customer.telefono ?? '',
      email: customer.email ?? '',
      comercial: customer.comercial ?? '',
      activo: customer.activo,
    });
    this.loadSelectsIfNeeded();
    this.modalOpen.set(true);
  }

  /** Editing requires a change. */
  protected canSaveCliente(): boolean {
    return !this.submitting() && this.form.valid && (!this.editing() || this.form.dirty);
  }

  /** Error id only while the field shows it, plus the optional help id. */
  protected describedBy(field: 'nombre' | 'email', help?: string): string | null {
    const c = this.form.controls[field];
    const ids = [c.invalid && (c.touched || c.dirty) ? `cli-${field}-error` : '', help ?? ''].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  }

  protected closeModal(): void {
    this.modalOpen.set(false);
  }

  protected submit(): void {
    if (this.submitting()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const editing = this.editing();
    if (editing) {
      this.submitEdit(editing);
      return;
    }
    const value = this.form.getRawValue();
    this.submitting.set(true);
    this.formError.set(null);
    this.globalLoading.start('Guardando cliente', 'Registrando el nuevo cliente.');

    this.service
      .create({
        nombre: value.nombre,
        nif: value.nif || null,
        delegacionId: value.delegacionId || null,
        grupoId: value.grupoId || null,
        contacto: value.contacto || null,
        telefono: value.telefono || null,
        email: value.email || null,
        comercial: value.comercial || null,
        activo: value.activo,
      })
      .subscribe({
        next: (created: Customer) => {
          this.submitting.set(false);
          this.globalLoading.stop();
          this.masterData.upsertCliente(created);
          this.closeModal();
          this.notify.success('Cliente creado');
          this.reload(0);
        },
        error: (err: HttpErrorResponse) => {
          this.submitting.set(false);
          this.globalLoading.stop();
          this.formError.set(extractMessage(err));
        },
      });
  }

  /** Sends only the fields that changed, so the rest are not marked as pending verification. */
  private submitEdit(customer: Customer): void {
    const value = this.form.getRawValue();
    const changes: Record<string, string | boolean | null> = {};
    const texts = ['nombre', 'nif', 'delegacionId', 'grupoId', 'contacto', 'telefono', 'email', 'comercial'] as const;
    for (const field of texts) {
      const next = value[field].trim();
      if (next !== (customer[field] ?? '').trim()) {
        changes[field] = next;
      }
    }
    if (value.activo !== customer.activo) {
      changes['activo'] = value.activo;
    }
    if (Object.keys(changes).length === 0) {
      this.closeModal();
      return;
    }
    this.submitting.set(true);
    this.formError.set(null);
    this.globalLoading.start('Guardando cliente', 'Actualizando los datos del cliente.');
    this.service.patch(customer.id, changes).subscribe({
      next: (updated: Customer) => {
        this.submitting.set(false);
        this.globalLoading.stop();
        this.masterData.upsertCliente(updated);
        this.closeModal();
        this.notify.success(`Cliente "${updated.nombre}" actualizado`);
        const current = this.result();
        if (current) {
          this.result.set({
            ...current,
            content: current.content.map((c) => (c.id === updated.id ? { ...updated, scoring: c.scoring } : c)),
          });
        }
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.globalLoading.stop();
        this.formError.set(extractMessage(err));
      },
    });
  }

  protected async confirmDelete(customer: Customer): Promise<void> {
    const ok = await this.confirm.ask({
      header: 'Dar de baja cliente',
      message: `Se dará de baja a <b>${escapeHtml(customer.nombre)}</b> (pasará a inactivo). ¿Continuar?`,
      acceptLabel: 'Sí, dar de baja',
      rejectLabel: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) {
      return;
    }
    this.globalLoading.start('Dando de baja', 'Actualizando el estado del cliente.');
    this.service.delete(customer.id).subscribe({
      next: () => {
        this.globalLoading.stop();
        this.masterData.removeCliente(customer.id);
        this.notify.success(`Cliente "${customer.nombre}" dado de baja`);
        this.reload(this.page());
      },
      error: (err: HttpErrorResponse) => {
        this.globalLoading.stop();
        const msg = extractMessage(err);
        this.errorMessage.set(msg);
        this.notify.error(msg);
      },
    });
  }

  private loadSelectsIfNeeded(): void {
    if (this.branches().length === 0 || this.groups().length === 0) {
      void this.masterData.refresh();
    }
  }

  protected get isEditingScoring(): boolean {
    return !!this._scoringTarget?.scoring;
  }

  protected get scoringCustomerName(): string {
    return this._scoringTarget?.nombre ?? '';
  }

  protected openScoringCreate(customer: Customer): void {
    this._scoringTarget = customer;
    this.scoringFormError.set(null);
    this.scoringForm.reset({ puntuacion: 1, comentarios: '', vigilancia: false, fechaActivacionVigilancia: '' });
    this.scoringModalOpen.set(true);
  }

  protected openScoringEdit(customer: Customer): void {
    const s = customer.scoring!;
    this._scoringTarget = customer;
    this.scoringFormError.set(null);
    this.scoringForm.reset({
      puntuacion: s.puntuacion,
      comentarios: s.comentarios ?? '',
      vigilancia: s.vigilancia,
      fechaActivacionVigilancia: s.fechaActivacionVigilancia ?? '',
    });
    this.scoringModalOpen.set(true);
  }

  protected closeScoringModal(): void {
    this.scoringModalOpen.set(false);
  }

  protected submitScoring(): void {
    if (this.scoringForm.invalid) {
      this.scoringForm.markAllAsTouched();
      return;
    }
    const customer = this._scoringTarget!;
    const value = this.scoringForm.getRawValue();
    const payload = {
      clienteId: customer.id,
      puntuacion: value.puntuacion,
      comentarios: value.comentarios || null,
      vigilancia: value.vigilancia,
      fechaActivacionVigilancia: value.fechaActivacionVigilancia || null,
    };

    this.scoringSubmitting.set(true);
    this.scoringFormError.set(null);

    const obs$ = customer.scoring
      ? this.scoringService.update(customer.scoring.id, payload)
      : this.scoringService.create(payload);

    obs$.subscribe({
      next: (scoring) => {
        this.scoringSubmitting.set(false);
        this.closeScoringModal();
        this.notify.success(customer.scoring ? 'Scoring actualizado' : 'Scoring creado');
        const current = this.result();
        if (current) {
          const updatedContent = current.content.map((c) =>
            c.id === customer.id ? { ...c, scoring } : c,
          );
          this.result.set({ ...current, content: updatedContent });
        }
      },
      error: (err: HttpErrorResponse) => {
        this.scoringSubmitting.set(false);
        this.scoringFormError.set(extractMessage(err));
      },
    });
  }

  protected scoringTone(score: number): 'success' | 'warning' | 'danger' {
    if (score <= 3) return 'success';
    if (score <= 6) return 'warning';
    return 'danger';
  }

  protected text(value: string | null): string {
    return safeText(value);
  }

  protected date(value: string | null): string {
    return formatDate(value);
  }

  protected downloadCsv(): void {
    this.service.exportCsv({ q: this.search || undefined }).subscribe(blob => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'clientes.csv'; a.click();
      URL.revokeObjectURL(url);
    });
  }
}

function extractMessage(error: HttpErrorResponse): string {
  const body = error.error as ApiErrorResponse | undefined;
  if (body?.message) {
    return body.message;
  }
  if (error.status === 0) {
    return 'No se puede conectar con el servidor';
  }
  return error.message || 'Error al cargar los clientes';
}

function byName(a: { nombre: string }, b: { nombre: string }): number {
  return (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es', { sensitivity: 'base' });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
