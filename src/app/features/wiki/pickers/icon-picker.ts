import {
  ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, signal, viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { NotificationService } from '../../../core/services/notification.service';
import { Icon } from '../../../shared/icons/icon';
import { normalizar } from '../data/texto';
import { WikiApiService } from '../data/wiki-api.service';
import { WikiIcono } from '../data/wiki.models';
import { Emoji, GRUPOS, anotarEmoji, cargarEmojis, emojisRecientes } from './emojis';
import { mensajeError } from '../../../shared/utils/http-error';

const COLUMNAS = 12;
const MAX_BYTES = 5 * 1024 * 1024;

/** undefined = cancelado; null = quitar. */
export type ResultadoIcono = WikiIcono | null | undefined;

/** Selector de icono: emoji (con buscador), subir imagen o quitar. */
@Component({
  selector: 'wiki-icon-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './icon-picker.html',
})
export class WikiIconPicker {
  private readonly api = inject(WikiApiService);
  private readonly avisos = inject(NotificationService);

  /** Página a la que se suben las imágenes. */
  readonly paginaId = input<string | null>(null);

  protected readonly grupos = GRUPOS;
  protected readonly pestana = signal<'emoji' | 'subir'>('emoji');
  protected readonly permiteSubir = signal(true);
  protected readonly permiteQuitar = signal(true);
  protected readonly filtro = signal('');
  protected readonly todos = signal<Emoji[]>([]);
  protected readonly recientes = signal<string[]>([]);
  protected readonly subiendo = signal(false);
  protected readonly activo = signal(0);

  protected readonly porGrupo = computed(() => {
    const lista = this.todos();
    return GRUPOS.map((g) => ({ ...g, emojis: lista.filter((e) => e.grupo === g.id) }));
  });
  protected readonly resultados = computed(() => {
    const q = normalizar(this.filtro());
    return q ? this.todos().filter((e) => e.busca.includes(q)).slice(0, 240) : null;
  });

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private resolver: ((r: ResultadoIcono) => void) | null = null;
  private resultado: ResultadoIcono = undefined;

  abrir(opciones: { subir?: boolean; quitar?: boolean } = {}): Promise<ResultadoIcono> {
    this.permiteSubir.set(opciones.subir ?? true);
    this.permiteQuitar.set(opciones.quitar ?? true);
    this.pestana.set('emoji');
    this.filtro.set('');
    this.recientes.set(emojisRecientes());
    this.resultado = undefined;
    void cargarEmojis().then((l) => this.todos.set(l));
    this.dialogo().nativeElement.showModal();
    return new Promise((r) => (this.resolver = r));
  }

  protected alCerrar(): void {
    this.resolver?.(this.resultado);
    this.resolver = null;
  }

  private terminar(r: ResultadoIcono): void {
    this.resultado = r;
    this.dialogo().nativeElement.close();
  }

  protected elegir(e: string): void {
    anotarEmoji(e);
    this.terminar({ tipo: 'emoji', valor: e });
  }

  protected aleatorio(): void {
    const l = this.todos().filter((e) => e.grupo !== 9);
    if (l.length) this.elegir(l[Math.floor(Math.random() * l.length)].e);
  }

  protected quitar(): void {
    this.terminar(null);
  }

  protected async subir(input: HTMLInputElement): Promise<void> {
    const f = input.files?.[0];
    input.value = '';
    const pagina = this.paginaId();
    if (!f || !pagina) return;
    if (!f.type.startsWith('image/')) return this.avisos.error('Elige una imagen');
    if (f.size > MAX_BYTES) return this.avisos.error('La imagen no puede pasar de 5 MB');
    this.subiendo.set(true);
    try {
      const a = await firstValueFrom(this.api.subirArchivo(f, pagina));
      this.terminar({ tipo: 'archivo', archivoId: a.id });
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo subir la imagen'));
    } finally {
      this.subiendo.set(false);
    }
  }

  /** Flechas en la cuadrícula (12 columnas). */
  protected teclaCuadricula(e: KeyboardEvent): void {
    const pasos: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNAS, ArrowUp: -COLUMNAS };
    const paso = pasos[e.key];
    if (!paso && e.key !== 'Home' && e.key !== 'End') return;
    const botones = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button[data-emoji]')];
    const i = botones.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? botones.length - 1 : Math.min(botones.length - 1, Math.max(0, i + paso));
    botones[i].tabIndex = -1;
    botones[j].tabIndex = 0;
    botones[j].focus();
  }

  protected teclaBuscador(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      const r = this.resultados();
      if (r?.length) this.elegir(r[0].e);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.dialogo().nativeElement.querySelector<HTMLButtonElement>('button[data-emoji]')?.focus();
    }
  }
}
