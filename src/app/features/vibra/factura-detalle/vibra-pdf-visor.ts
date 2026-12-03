import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Observable, Subscription } from 'rxjs';

import { Icon } from '../../../shared/icons/icon';

/** PDF embebido en una tarjeta con «Abrir en otra pestaña» y «Descargar» (como el de la compra en Kilowy). */
@Component({
  selector: 'app-vibra-pdf-visor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <section class="flex h-full min-w-0 flex-col rounded-2xl border border-border bg-card p-4 sm:p-5" [attr.aria-labelledby]="idTitulo">
      <div class="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div class="min-w-0">
          <h2 [id]="idTitulo" class="font-semibold text-balance">{{ titulo() }}</h2>
          @if (subtitulo()) { <p class="mt-0.5 text-xs text-muted-foreground break-words tabular-nums">{{ subtitulo() }}</p> }
        </div>
        @if (url(); as u) {
          <div class="flex shrink-0 gap-2">
            <a [href]="u" target="_blank" rel="noopener" class="btn btn-secondary">
              <ui-icon name="arrow-up-right" [size]="16" /> Abrir en otra pestaña
            </a>
            <a [href]="u" [attr.download]="descarga()" class="btn btn-ghost" [attr.aria-label]="'Descargar ' + descarga()">
              <ui-icon name="download" [size]="16" /> Descargar
            </a>
          </div>
        }
      </div>
      @if (error()) {
        <div class="flex flex-wrap items-center gap-3 rounded-lg border border-border px-4 py-3 text-sm" role="alert">
          <ui-icon name="alert-circle" [size]="16" class="text-destructive" />
          <span>No se pudo cargar el PDF.</span>
          <button type="button" class="btn btn-secondary ms-auto" (click)="pedir()">
            <ui-icon name="refresh-cw" [size]="16" /> Reintentar
          </button>
        </div>
      } @else {
        <!-- En móvil los visores embebidos no funcionan bien: quedan los botones -->
        <div class="hidden sm:block h-[900px]">
          @if (recurso(); as r) {
            <iframe [src]="r" [title]="etiquetaIframe()" class="size-full rounded-lg border border-border bg-muted"></iframe>
          } @else {
            <div class="size-full rounded-lg bg-neutral-soft animate-pulse motion-reduce:animate-none" aria-hidden="true"></div>
          }
        </div>
        @if (!recurso()) { <p role="status" class="text-sm text-muted-foreground sm:sr-only">Cargando PDF…</p> }
      }
    </section>
  `,
})
export class VibraPdfVisor {
  private static siguiente = 0;
  private readonly sanitizer = inject(DomSanitizer);

  /** Carga del PDF; un valor nuevo lo vuelve a cargar. */
  readonly cargar = input.required<() => Observable<Blob>>();
  readonly titulo = input.required<string>();
  readonly subtitulo = input<string | null>(null);
  readonly nombreFichero = input.required<string>();
  readonly etiquetaIframe = input.required<string>();

  /** El nombre viene del correo o del portal: siempre como .pdf. */
  protected readonly descarga = computed(() => this.nombreFichero().replace(/\.[^.]*$/, '') + '.pdf');
  protected readonly idTitulo = 'pdf-visor-' + VibraPdfVisor.siguiente++;
  protected readonly url = signal<string | null>(null);
  protected readonly recurso = signal<SafeResourceUrl | null>(null);
  protected readonly error = signal(false);
  private sub?: Subscription;

  constructor() {
    effect(() => { this.cargar(); untracked(() => this.pedir()); });
    inject(DestroyRef).onDestroy(() => { this.sub?.unsubscribe(); this.soltar(); });
  }

  protected pedir(): void {
    this.sub?.unsubscribe();
    this.error.set(false);
    this.sub = this.cargar()().subscribe({
      next: (blob) => {
        this.soltar();
        // Tipo forzado para el visor; solo object URLs creadas aquí, de confianza para el iframe
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        this.url.set(url);
        // Visor sin barra ni miniaturas, a lo ancho
        this.recurso.set(this.sanitizer.bypassSecurityTrustResourceUrl(url + '#toolbar=0&navpanes=0&view=FitH'));
      },
      error: () => { this.soltar(); this.error.set(true); },
    });
  }

  private soltar(): void {
    const url = this.url();
    if (url) URL.revokeObjectURL(url);
    this.url.set(null);
    this.recurso.set(null);
  }
}
