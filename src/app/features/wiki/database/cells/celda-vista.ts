import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../../shared/icons/icon';
import { formatDate, formatDateTime } from '../../../../shared/utils/format';
import { SIN_TITULO } from '../../data/texto';
import { hrefCelda } from '../../data/urls';
import { WikiArchivos } from '../../data/wiki-archivos';
import { WikiFecha, WikiFila, WikiPersona, WikiPropiedad, WikiValor } from '../../data/wiki.models';
import { formatoNumero } from '../propiedad-tipos';
import { estaVacio, opcionDe, valorDe } from '../vista-motor';
import { WikiBases } from '../wiki-bases';
import { WikiPastilla } from './pastilla';

export type ModoCelda = 'tabla' | 'lista' | 'tarjeta';

/** Valor de una celda en solo lectura, según el tipo de la propiedad. */
@Component({
  selector: 'wiki-celda-vista',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, WikiPastilla],
  template: `
    @let p = propiedad();
    @let v = valorFinal();
    @if (vacio()) {
      @if (modo() === 'lista') { <span class="vacio">Vacío</span> }
    } @else {
      @switch (p.tipo) {
        @case ('numero') { <span class="texto numero">{{ numero() }}</span> }
        @case ('select') { <wiki-pastilla [nombre]="opcion(v)?.nombre ?? $any(v)" [color]="opcion(v)?.color ?? 'default'" /> }
        @case ('estado') { <wiki-pastilla [nombre]="opcion(v)?.nombre ?? $any(v)" [color]="opcion(v)?.color ?? 'default'" [estado]="true" /> }
        @case ('multiselect') {
          <span class="grupo">
            @for (id of lista(); track id) {
              <wiki-pastilla [nombre]="opcion(id)?.nombre ?? id" [color]="opcion(id)?.color ?? 'default'" />
            }
          </span>
        }
        @case ('fecha') { <span class="texto">{{ fecha() }}</span> }
        @case ('creado_el') { <span class="texto">{{ fechaHora() }}</span> }
        @case ('editado_el') { <span class="texto">{{ fechaHora() }}</span> }
        @case ('casilla') {
          <span class="casilla" [class.marcada]="v === true" role="img" [attr.aria-label]="v === true ? 'Marcada' : 'Sin marcar'">
            @if (v === true) { <ui-icon name="check" [size]="12" [strokeWidth]="3" /> }
          </span>
        }
        @case ('persona') {
          <span class="grupo">
            @for (x of personas(); track $index) {
              <span class="persona" [attr.title]="x.email">
                <span class="avatar" aria-hidden="true">{{ inicial(x) }}</span>
                <span class="texto">{{ x.nombre || x.email }}</span>
              </span>
            }
          </span>
        }
        @case ('url') {
          @if (href($any(v)); as h) {
            <a class="texto enlace" [href]="h" target="_blank" rel="noopener noreferrer" (click)="$event.stopPropagation()">{{ v }}</a>
          } @else {
            <span class="texto">{{ v }}</span>
          }
        }
        @case ('email') {
          <a class="texto enlace" [href]="'mailto:' + v" (click)="$event.stopPropagation()">{{ v }}</a>
        }
        @case ('telefono') {
          <a class="texto enlace" [href]="'tel:' + v" (click)="$event.stopPropagation()">{{ v }}</a>
        }
        @case ('archivos') {
          <span class="grupo">
            @for (id of lista(); track id; let i = $index) {
              <button type="button" class="archivo" (click)="$event.stopPropagation(); descargar(id, i)">
                <ui-icon name="paperclip" [size]="12" /> Archivo {{ i + 1 }}
              </button>
            }
          </span>
        }
        @case ('relacion') {
          <span class="grupo">
            @for (r of relaciones(); track r.id) {
              <a class="relacion" [routerLink]="['/wiki', r.id]" (click)="$event.stopPropagation()">
                <ui-icon name="file-text" [size]="14" /> <span class="texto">{{ r.titulo }}</span>
              </a>
            }
          </span>
        }
        @default { <span class="texto">{{ v }}</span> }
      }
    }
  `,
  styleUrl: './celda-vista.css',
  host: { '[attr.data-modo]': 'modo()' },
})
export class WikiCeldaVista {
  private readonly bases = inject(WikiBases);
  private readonly archivos = inject(WikiArchivos);

  readonly propiedad = input.required<WikiPropiedad>();
  readonly valor = input<WikiValor | undefined>(null);
  /** Para título y fechas de auditoría. */
  readonly fila = input<WikiFila | null>(null);
  readonly modo = input<ModoCelda>('tabla');

  protected readonly valorFinal = computed<WikiValor>(() => {
    const p = this.propiedad();
    const f = this.fila();
    if (f && (p.tipo === 'titulo' || p.tipo === 'creado_el' || p.tipo === 'editado_el')) return valorDe(f, p);
    return this.valor() ?? null;
  });
  protected readonly vacio = computed(() => this.propiedad().tipo !== 'casilla' && estaVacio(this.valorFinal()));
  protected readonly lista = computed(() => (Array.isArray(this.valorFinal()) ? (this.valorFinal() as string[]) : []));
  protected readonly personas = computed(() =>
    (Array.isArray(this.valorFinal()) ? (this.valorFinal() as WikiPersona[]) : []).filter((x) => x && typeof x === 'object'),
  );
  protected readonly numero = computed(() => formatoNumero(this.valorFinal(), this.propiedad().config?.formato));
  protected readonly fecha = computed(() => {
    const v = this.valorFinal() as WikiFecha | string | null;
    if (!v) return '';
    if (typeof v === 'string') return formatDate(v);
    const f = v.conHora ? formatDateTime : formatDate;
    return v.fin ? `${f(v.inicio)} → ${f(v.fin)}` : f(v.inicio);
  });
  protected readonly fechaHora = computed(() => formatDateTime(this.valorFinal() as string));
  private readonly relacionada = computed(() => this.propiedad().config?.baseDatosRelacionadaId ?? null);
  protected readonly relaciones = computed(() => {
    const base = this.relacionada();
    return this.lista().map((id) => ({ id, titulo: (base && this.bases.fila(base, id)?.titulo) || SIN_TITULO }));
  });

  protected readonly href = hrefCelda;

  constructor() {
    effect(() => {
      const base = this.relacionada();
      if (base && this.propiedad().tipo === 'relacion' && this.lista().length) void this.bases.cargar(base);
    });
  }

  protected opcion(ref: unknown) {
    return opcionDe(this.propiedad(), ref);
  }

  protected descargar(id: string, i: number): void {
    void this.archivos.descargar(id, `Archivo ${i + 1}`);
  }

  protected inicial(x: WikiPersona): string {
    return (x.nombre || x.email || '?').trim().charAt(0).toUpperCase();
  }
}
