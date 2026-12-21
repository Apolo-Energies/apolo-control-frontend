import { Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

/** Enfoca (y selecciona) el elemento al montarse. */
@Directive({ selector: '[wikiAutofocus]' })
export class WikiAutofocus {
  readonly wikiAutofocus = input<boolean | ''>(true);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      if (this.wikiAutofocus() === false) return;
      const n = this.el.nativeElement;
      n.focus({ preventScroll: true });
      if (n instanceof HTMLInputElement) n.select();
    });
  }
}
