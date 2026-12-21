import {
  ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, effect, input, output, signal, untracked,
  viewChild,
} from '@angular/core';

import { WikiFila, WikiPropiedad, WikiTipoPropiedad, WikiValor } from '../../data/wiki.models';
import { WikiAutofocus } from '../../wiki-autofocus.directive';
import { abrirAnclado, popAbierto } from '../../popover';
import { formatoNumero, leerNumero, soloLectura } from '../propiedad-tipos';
import { valorDe } from '../vista-motor';
import { ModoCelda, WikiCeldaVista } from './celda-vista';
import { WikiEditorArchivos } from './editor-archivos';
import { WikiEditorFecha } from './editor-fecha';
import { WikiEditorOpciones } from './editor-opciones';
import { WikiEditorPersona } from './editor-persona';
import { SIN_TITULO } from '../../data/texto';

const EN_LINEA: ReadonlySet<WikiTipoPropiedad> = new Set(['titulo', 'texto', 'url', 'email', 'telefono', 'numero']);
const CON_ENLACES: ReadonlySet<WikiTipoPropiedad> = new Set(['url', 'email', 'telefono', 'relacion', 'archivos']);
const TIPO_INPUT: Partial<Record<WikiTipoPropiedad, string>> = { url: 'url', email: 'email', telefono: 'tel' };

/** Celda editable: vista del valor y su editor (en línea o en popover). Solo emite el valor nuevo. */
@Component({
  selector: 'wiki-celda',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WikiAutofocus, WikiCeldaVista, WikiEditorArchivos, WikiEditorFecha, WikiEditorOpciones, WikiEditorPersona],
  template: `
    @let p = propiedad();
    @if (p.tipo === 'casilla') {
      <span class="celda casilla">
        <input type="checkbox" [checked]="valorActual() === true" [disabled]="!puedeEditar()" [attr.aria-label]="p.nombre"
          (change)="cambio.emit($any($event.target).checked)" (click)="$event.stopPropagation()" />
      </span>
    } @else {
      <div #ancla class="celda" [class.editable]="puedeEditar()" [class.editando]="editandoTexto() || abierto()"
        [attr.tabindex]="puedeEditar() && !editandoTexto() ? 0 : null"
        [attr.role]="puedeEditar() && !editandoTexto() && !conEnlaces() ? 'button' : null"
        [attr.aria-label]="puedeEditar() && !editandoTexto() ? 'Editar ' + p.nombre : null"
        (click)="editar()" (keydown)="teclaCelda($event)">
        @if (editandoTexto()) {
          <input #txt class="celda-input" wikiAutofocus [type]="tipoInput()" [value]="textoInicial()" [attr.aria-label]="p.nombre"
            [attr.inputmode]="p.tipo === 'numero' ? 'decimal' : null" [placeholder]="p.tipo === 'titulo' ? sinTitulo : ''"
            (keydown)="teclaTexto($event, txt)" (blur)="confirmar(txt.value)" />
        } @else {
          <wiki-celda-vista [propiedad]="p" [valor]="valorActual()" [fila]="fila()" [modo]="modo()" />
          @if (p.tipo === 'titulo' && !valorActual() && modo() !== 'tabla') { <span class="sin-titulo">{{ sinTitulo }}</span> }
        }
      </div>
    }
    @if (abierto()) {
      <div #pop popover="auto" class="wiki-pop celda-pop" (toggle)="alCambiarPop($event)">
        @switch (p.tipo) {
          @case ('fecha') { <wiki-editor-fecha [valor]="valorActual()" (cambio)="cambio.emit($event)" /> }
          @case ('persona') { <wiki-editor-persona [valor]="valorActual()" (cambio)="cambio.emit($event)" /> }
          @case ('archivos') { <wiki-editor-archivos [valor]="valorActual()" [filaId]="filaId() ?? fila()?.id ?? null" (cambio)="cambio.emit($event)" /> }
          @default {
            <wiki-editor-opciones [propiedad]="p" [valor]="valorActual()" [baseDatosId]="baseDatosId()"
              (cambio)="cambio.emit($event)" (listo)="cerrarPop()" />
          }
        }
      </div>
    }
  `,
  styleUrl: './celda.css',
  host: { '[attr.data-modo]': 'modo()', '[attr.data-tipo]': 'propiedad().tipo' },
})
export class WikiCelda {
  protected readonly sinTitulo = SIN_TITULO;
  readonly propiedad = input.required<WikiPropiedad>();
  readonly valor = input<WikiValor | undefined>(null);
  readonly fila = input<WikiFila | null>(null);
  /** Página de la fila, si no se pasa `fila` (para subir archivos). */
  readonly filaId = input<string | null>(null);
  readonly baseDatosId = input.required<string>();
  readonly editable = input(false);
  readonly modo = input<ModoCelda>('tabla');
  /** Empieza editando (fila recién creada). */
  readonly autoEditar = input(false);
  readonly cambio = output<WikiValor>();
  /** true al empezar a editar el texto; false al terminar. */
  readonly edicion = output<boolean>();

  protected readonly editandoTexto = signal(false);
  protected readonly abierto = signal(false);
  private readonly ancla = viewChild<ElementRef<HTMLElement>>('ancla');
  private readonly pop = viewChild<ElementRef<HTMLElement>>('pop');

  protected readonly puedeEditar = computed(() => this.editable() && !soloLectura(this.propiedad()));
  protected readonly conEnlaces = computed(() => CON_ENLACES.has(this.propiedad().tipo));
  protected readonly tipoInput = computed(() => TIPO_INPUT[this.propiedad().tipo] ?? 'text');
  protected readonly valorActual = computed<WikiValor>(() => {
    const f = this.fila();
    return f && this.propiedad().tipo === 'titulo' ? valorDe(f, this.propiedad()) : (this.valor() ?? null);
  });
  protected readonly textoInicial = computed(() => {
    const v = this.valorActual();
    if (v === null || v === undefined) return '';
    if (this.propiedad().tipo === 'numero') return formatoNumero(v, 'numero').replace(/\./g, '');
    return String(v);
  });

  constructor() {
    effect(() => {
      if (this.autoEditar() && untracked(this.puedeEditar)) untracked(() => this.empezarTexto());
    });
    afterRenderEffect(() => {
      const pop = this.pop()?.nativeElement;
      const ancla = this.ancla()?.nativeElement;
      if (pop && ancla && !popAbierto(pop)) abrirAnclado(pop, ancla);
    });
  }

  protected editar(): void {
    if (!this.puedeEditar() || this.editandoTexto() || this.abierto()) return;
    if (EN_LINEA.has(this.propiedad().tipo)) this.empezarTexto();
    else this.abierto.set(true);
  }

  protected teclaCelda(e: KeyboardEvent): void {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.editar();
    }
  }

  protected teclaTexto(e: KeyboardEvent, el: HTMLInputElement): void {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      this.confirmar(el.value);
      this.ancla()?.nativeElement.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.terminarTexto();
      this.ancla()?.nativeElement.focus();
    }
  }

  protected confirmar(texto: string): void {
    if (!this.editandoTexto()) return;
    this.terminarTexto();
    const p = this.propiedad();
    const previo = this.valorActual();
    let nuevo: WikiValor;
    if (p.tipo === 'numero') nuevo = leerNumero(texto, p.config?.formato);
    else if (p.tipo === 'titulo') nuevo = texto.trim();
    else nuevo = texto.trim() || null;
    if (nuevo !== (previo ?? (p.tipo === 'titulo' ? '' : null))) this.cambio.emit(nuevo);
  }

  protected cerrarPop(): void {
    this.pop()?.nativeElement.hidePopover();
  }

  protected alCambiarPop(e: Event): void {
    if ((e as ToggleEvent).newState !== 'closed') return;
    const activo = document.activeElement;
    const volver = !activo || activo === document.body || !!this.pop()?.nativeElement.contains(activo);
    this.abierto.set(false);
    if (volver) this.ancla()?.nativeElement.focus();
  }

  private empezarTexto(): void {
    this.editandoTexto.set(true);
    this.edicion.emit(true);
  }

  private terminarTexto(): void {
    this.editandoTexto.set(false);
    this.edicion.emit(false);
  }
}
