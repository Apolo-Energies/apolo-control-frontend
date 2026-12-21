import { ChangeDetectionStrategy, Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { NotificationService } from '../../../core/services/notification.service';
import { Icon } from '../../../shared/icons/icon';
import { WikiApiService } from '../data/wiki-api.service';
import { WikiPortada } from '../data/wiki.models';
import { DEGRADADOS, LISOS, fondoGaleria } from './portadas';
import { mensajeError } from '../../../shared/utils/http-error';

const MAX_BYTES = 20 * 1024 * 1024;

/** undefined = cancelado; null = quitar. */
export type ResultadoPortada = WikiPortada | null | undefined;

/** Selector de portada: galería, subir o quitar. */
@Component({
  selector: 'wiki-cover-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <dialog #dialogo class="wiki-dialogo wiki-picker" closedby="any" aria-labelledby="wiki-cover-titulo" (close)="alCerrar()">
      <h2 id="wiki-cover-titulo" class="sr-only">Elegir portada</h2>
      <div class="wiki-picker-cabecera">
        <div class="wiki-pestanas" role="tablist" aria-label="Origen de la portada">
          <button type="button" role="tab" class="wiki-pestana" [attr.aria-selected]="pestana() === 'galeria'" (click)="pestana.set('galeria')">Galería</button>
          <button type="button" role="tab" class="wiki-pestana" [attr.aria-selected]="pestana() === 'subir'" (click)="pestana.set('subir')">Subir</button>
        </div>
        <button type="button" class="wiki-btn" (click)="terminar(null)">Quitar</button>
      </div>
      @if (pestana() === 'galeria') {
        <div class="wiki-portadas">
          <div class="wiki-pop-titulo">Degradados</div>
          <div class="wiki-portadas-rejilla">
            @for (g of degradados; track g; let i = $index) {
              <button type="button" class="wiki-portada-muestra" [style.background]="fondo(g)" [attr.aria-label]="'Degradado ' + (i + 1)"
                [attr.autofocus]="i === 0 ? '' : null" (click)="terminar({ tipo: 'degradado', valor: g })"></button>
            }
          </div>
          <div class="wiki-pop-titulo">Colores y texturas</div>
          <div class="wiki-portadas-rejilla">
            @for (g of lisos; track g) {
              <button type="button" class="wiki-portada-muestra" [style.background]="fondo(g)" [attr.aria-label]="'Color ' + g.slice(6)"
                (click)="terminar({ tipo: 'degradado', valor: g })"></button>
            }
          </div>
        </div>
      } @else {
        <div class="wiki-picker-subir">
          <label class="wiki-btn wiki-btn-azul wiki-subir-label">
            <ui-icon name="upload" [size]="16" /> {{ subiendo() ? 'Subiendo…' : 'Subir un archivo' }}
            <input type="file" accept="image/*" class="sr-only" [disabled]="subiendo()" (change)="subir($any($event.target))" />
          </label>
          <p class="wiki-picker-vacio">Las imágenes de más de 1500 px de ancho quedan mejor. Máximo 20 MB.</p>
        </div>
      }
    </dialog>
  `,
})
export class WikiCoverPicker {
  private readonly api = inject(WikiApiService);
  private readonly avisos = inject(NotificationService);

  readonly paginaId = input<string | null>(null);

  protected readonly degradados = DEGRADADOS;
  protected readonly lisos = LISOS;
  protected readonly fondo = fondoGaleria;
  protected readonly pestana = signal<'galeria' | 'subir'>('galeria');
  protected readonly subiendo = signal(false);

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private resolver: ((r: ResultadoPortada) => void) | null = null;
  private resultado: ResultadoPortada = undefined;

  abrir(): Promise<ResultadoPortada> {
    this.pestana.set('galeria');
    this.resultado = undefined;
    this.dialogo().nativeElement.showModal();
    return new Promise((r) => (this.resolver = r));
  }

  protected alCerrar(): void {
    this.resolver?.(this.resultado);
    this.resolver = null;
  }

  protected terminar(r: ResultadoPortada): void {
    this.resultado = r;
    this.dialogo().nativeElement.close();
  }

  protected async subir(input: HTMLInputElement): Promise<void> {
    const f = input.files?.[0];
    input.value = '';
    const pagina = this.paginaId();
    if (!f || !pagina) return;
    if (!f.type.startsWith('image/')) return this.avisos.error('Elige una imagen');
    if (f.size > MAX_BYTES) return this.avisos.error('La imagen no puede pasar de 20 MB');
    this.subiendo.set(true);
    try {
      const a = await firstValueFrom(this.api.subirArchivo(f, pagina));
      this.terminar({ tipo: 'archivo', archivoId: a.id, posicionY: 0.5 });
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo subir la imagen'));
    } finally {
      this.subiendo.set(false);
    }
  }
}
