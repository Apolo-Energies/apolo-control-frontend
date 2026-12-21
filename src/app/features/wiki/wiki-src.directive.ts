import { Directive, ElementRef, effect, inject, input, OnDestroy } from '@angular/core';

import { WikiArchivos } from './data/wiki-archivos';

/** `<img [wikiSrc]="archivoId">`: carga la imagen con el token. Para otros archivos, WikiArchivos.descargar. */
@Directive({ selector: 'img[wikiSrc]' })
export class WikiSrc implements OnDestroy {
  readonly wikiSrc = input<string | null | undefined>(null);

  private readonly el = inject<ElementRef<HTMLImageElement>>(ElementRef);
  private readonly archivos = inject(WikiArchivos);
  private actual: string | null = null;

  constructor() {
    effect(() => {
      const id = this.wikiSrc() ?? null;
      if (id === this.actual) return;
      this.liberar();
      this.actual = id;
      if (!id) return;
      void this.archivos.obtener(id).then(
        (url) => {
          if (this.actual === id) this.el.nativeElement.src = url;
        },
        () => this.el.nativeElement.setAttribute('data-error', ''),
      );
    });
  }

  ngOnDestroy(): void {
    this.liberar();
  }

  private liberar(): void {
    if (this.actual) this.archivos.soltar(this.actual);
    this.actual = null;
  }
}
