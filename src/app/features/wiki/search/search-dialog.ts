import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, switchMap, of, catchError } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Icon } from '../../../shared/icons/icon';
import { WikiApiService } from '../data/wiki-api.service';
import { WikiStore } from '../data/wiki-store';
import { WikiIcono, WikiResultadoBusqueda } from '../data/wiki.models';
import { WikiIconoVista } from '../page/wiki-icono';
import { SIN_TITULO, ciclar } from '../data/texto';

interface Fila {
  id: string;
  titulo: string;
  icono: WikiIcono | null;
  ruta: string;
  fragmento: SafeHtml | null;
}

/** Escapa todo menos <mark>…</mark> (el servidor ya escapa; doble seguro). */
function soloMarcas(html: string): string {
  const esc = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/&lt;mark&gt;/g, '<mark>').replace(/&lt;\/mark&gt;/g, '</mark>').replace(/&amp;(amp|lt|gt|quot|#39);/g, '&$1;');
}

/** Buscador Ctrl/Cmd+K: páginas y filas por título y contenido. */
@Component({
  selector: 'app-wiki-search-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, WikiIconoVista],
  templateUrl: './search-dialog.html',
  styleUrl: './search-dialog.css',
})
export class WikiSearchDialog {
  protected readonly sinTitulo = SIN_TITULO;
  private readonly api = inject(WikiApiService);
  private readonly store = inject(WikiStore);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('input');

  protected readonly q = signal('');
  protected readonly activo = signal(0);
  protected readonly buscando = signal(false);
  private readonly resultados = signal<WikiResultadoBusqueda[]>([]);
  private readonly q$ = new Subject<string>();

  protected readonly filas = computed<Fila[]>(() => {
    if (!this.q().trim()) {
      return this.store.recientes().map((r) => ({ ...r, ruta: '', fragmento: null }));
    }
    return this.resultados().map((r) => ({
      id: r.id,
      titulo: r.titulo,
      icono: r.icono,
      ruta: r.ruta.map((m) => m.titulo).join(' / '),
      fragmento: r.fragmento ? this.sanitizer.bypassSecurityTrustHtml(soloMarcas(r.fragmento)) : null,
    }));
  });

  constructor() {
    this.q$
      .pipe(
        debounceTime(150),
        distinctUntilChanged(),
        switchMap((q) => {
          if (!q.trim()) return of([]);
          this.buscando.set(true);
          return this.api.buscar(q.trim()).pipe(catchError(() => of([])));
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((r) => {
        this.buscando.set(false);
        this.resultados.set(r);
        this.activo.set(0);
      });
  }

  abrir(): void {
    const d = this.dlg().nativeElement;
    if (d.open) return;
    d.showModal();
    this.input().nativeElement.select();
  }

  protected escribir(v: string): void {
    this.q.set(v);
    this.activo.set(0);
    this.q$.next(v);
  }

  protected tecla(e: KeyboardEvent): void {
    const n = this.filas().length;
    if (!n) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.activo.update((i) => ciclar(i, e.key === 'ArrowDown' ? 1 : -1, n));
      document.getElementById(`wiki-buscar-${this.activo()}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const f = this.filas()[this.activo()];
      if (f) this.ir(f.id);
    }
  }

  protected ir(id: string): void {
    this.dlg().nativeElement.close();
    void this.router.navigate(['/wiki', id]);
  }
}
