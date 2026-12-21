import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild,
} from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { Icon } from '../../../shared/icons/icon';
import { WikiApiService } from '../data/wiki-api.service';
import { WikiStore } from '../data/wiki-store';
import { WikiImportacion } from '../data/wiki.models';

const SONDEO_MS = 2000;

/** Importación del paquete de Notion (ZIP) e informe del resultado. */
@Component({
  selector: 'app-wiki-import-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './wiki-import-dialog.html',
  styles: [`
    :host { display: contents; }
    .imp { width: min(560px, 94vw); }
    .imp-cuerpo { display: flex; flex-direction: column; gap: 12px; padding: 20px 24px; }
    .imp-cuerpo h1 { font-size: 18px; font-weight: 600; }
    .imp-archivo { padding: 14px; border: 1px dashed var(--wiki-borde); border-radius: 8px; font-size: 14px; color: var(--wiki-suave); }
    .imp-archivo::file-selector-button {
      margin-inline-end: 12px; padding: 6px 12px; border: 0; border-radius: 6px;
      background: var(--wiki-azul); color: #fff; font: inherit; font-weight: 500; cursor: pointer;
    }
    .imp-pie { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 24px 18px; }
    .imp-barra { height: 6px; border-radius: 3px; background: var(--wiki-hover); overflow: hidden; }
    .imp-barra > div { height: 100%; background: var(--wiki-azul); transition: width 0.2s; }
    .imp-cifras { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
    .imp-cifra { padding: 8px 10px; border: 1px solid var(--wiki-borde); border-radius: 6px; }
    .imp-cifra b { display: block; font-size: 20px; font-variant-numeric: tabular-nums; }
    .imp-lista { max-height: 180px; overflow-y: auto; margin: 6px 0 0; padding-inline-start: 18px; font-size: 13px; }
    details summary { cursor: pointer; font-size: 14px; }
    .imp-error { color: var(--color-danger-fg); }
  `],
})
export class WikiImportDialog {
  private readonly api = inject(WikiApiService);
  private readonly store = inject(WikiStore);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  protected readonly archivo = signal<File | null>(null);
  protected readonly subiendo = signal(false);
  protected readonly progreso = signal(0);
  protected readonly resultado = signal<WikiImportacion | null>(null);
  protected readonly error = signal<string | null>(null);
  private sondeo: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pararSondeo());
  }

  protected abrir(): void {
    this.archivo.set(null);
    this.progreso.set(0);
    this.resultado.set(null);
    this.error.set(null);
    this.dlg().nativeElement.showModal();
  }

  protected cerrar(): void {
    if (this.subiendo()) return;
    this.dlg().nativeElement.close();
  }

  /** Esc no cierra mientras se sube. */
  protected onCancel(e: Event): void {
    if (this.subiendo()) e.preventDefault();
  }

  protected elegir(e: Event): void {
    this.archivo.set((e.target as HTMLInputElement).files?.[0] ?? null);
  }

  protected async importar(): Promise<void> {
    const f = this.archivo();
    if (!f) return;
    this.subiendo.set(true);
    this.error.set(null);
    this.api.importar(f).subscribe({
      next: (ev) => {
        if (ev.type === HttpEventType.UploadProgress && ev.total) this.progreso.set(Math.round((ev.loaded / ev.total) * 100));
        if (ev.type === HttpEventType.Response && ev.body) {
          this.resultado.set(ev.body);
          this.sondear(ev.body.id);
        }
      },
      error: () => {
        this.subiendo.set(false);
        this.error.set('No se pudo subir el paquete.');
      },
    });
  }

  private sondear(id: string): void {
    this.sondeo = setTimeout(async () => {
      try {
        const r = await firstValueFrom(this.api.importacion(id));
        this.resultado.set(r);
        if (r.estado === 'en_curso') return this.sondear(id);
        this.subiendo.set(false);
        if (r.estado === 'completada') await this.store.recargarArbol();
      } catch {
        this.subiendo.set(false);
        this.error.set('No se pudo consultar el estado de la importación.');
      }
    }, SONDEO_MS);
  }

  private pararSondeo(): void {
    if (this.sondeo) clearTimeout(this.sondeo);
  }
}
