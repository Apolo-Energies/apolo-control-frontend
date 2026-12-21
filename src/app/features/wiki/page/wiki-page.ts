import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, ViewEncapsulation, computed, effect, inject, input,
  signal, untracked, viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { JSONContent } from '@tiptap/core';
import { firstValueFrom } from 'rxjs';

import type { ActionsMenuItem } from '../../../shared/components/actions-menu/actions-menu';
import { Icon } from '../../../shared/icons/icon';
import { formatDate, formatDateTime } from '../../../shared/utils/format';
import { WikiAcciones } from '../data/wiki-acciones';
import { WikiApiService } from '../data/wiki-api.service';
import { WikiStore } from '../data/wiki-store';
import { WikiIcono, WikiPagina, WikiPortada, WikiValor } from '../data/wiki.models';
import { WikiDatabase } from '../database/wiki-database';
import { WikiPropiedadesFila } from '../database/propiedades-fila';
import { WikiEditor } from '../editor/wiki-editor';
import { WikiCoverPicker } from '../pickers/cover-picker';
import { WikiIconPicker } from '../pickers/icon-picker';
import { fondoGaleria, posicionY } from '../pickers/portadas';
import { WikiSrc } from '../wiki-src.directive';
import { WikiIconoVista } from './wiki-icono';
import { WikiAutosave } from './wiki-autosave';
import { SIN_TITULO } from '../data/texto';

/** Ids de pageLink presentes en el documento. */
function enlacesDe(doc: JSONContent | null | undefined, out = new Set<string>()): Set<string> {
  if (!doc) return out;
  if (doc.type === 'pageLink' && typeof doc.attrs?.['paginaId'] === 'string') out.add(doc.attrs['paginaId']);
  for (const c of doc.content ?? []) enlacesDe(c, out);
  return out;
}

/** Líneas de autoría del menú «⋯». */
function autoria(p: WikiPagina): string[] {
  const partes: string[] = [];
  if (p.editadoEl) partes.push(`Última edición${p.editadoPor ? ` por ${p.editadoPor}` : ''} · ${formatDateTime(p.editadoEl)}`);
  if (p.creadoEl) partes.push(`Creada${p.creadoPor ? ` por ${p.creadoPor}` : ''} · ${formatDate(p.creadoEl)}`);
  return partes;
}

/** Página de la Wiki: portada, icono, título, propiedades, contenido y subpáginas. */
@Component({
  selector: 'app-wiki-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [
    RouterLink, Icon, WikiIconoVista, WikiSrc, WikiEditor, WikiDatabase, WikiPropiedadesFila, WikiIconPicker, WikiCoverPicker,
  ],
  templateUrl: './wiki-page.html',
  styleUrl: './wiki-page.css',
})
export class WikiPage implements OnDestroy {
  protected readonly sinTitulo = SIN_TITULO;
  private readonly api = inject(WikiApiService);
  protected readonly store = inject(WikiStore);
  private readonly acciones = inject(WikiAcciones);

  /** Parámetro de ruta. */
  readonly id = input.required<string>();

  protected readonly pagina = signal<WikiPagina | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noEncontrada = signal(false);
  protected readonly ajustandoPortada = signal(false);
  protected readonly posicionPortada = signal(0.5);
  protected readonly esAdmin = this.store.esAdmin;
  protected readonly fondoGaleria = fondoGaleria;
  /** Ids enlazados como bloque en el documento (para no repetirlos abajo). */
  private readonly enlazadas = signal<ReadonlySet<string>>(new Set());

  /** Subpáginas sin bloque en el contenido (FR-005). */
  protected readonly sueltas = computed(() => {
    const p = this.pagina();
    if (!p) return [];
    const enlazadas = this.enlazadas();
    return this.store.hijosDe(p.id).filter((h) => !enlazadas.has(h.id));
  });

  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');
  private readonly editor = viewChild(WikiEditor);
  private readonly iconPicker = viewChild.required(WikiIconPicker);
  private readonly coverPicker = viewChild.required(WikiCoverPicker);
  private autosave: WikiAutosave | null = null;
  private cargaSeq = 0;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.cargar(id));
    });
    // Título inicial en el h1 editable (no se enlaza para no mover el cursor)
    effect(() => {
      const el = this.titulo()?.nativeElement;
      const p = this.pagina();
      if (el && p && el.dataset['pagina'] !== p.id) {
        el.dataset['pagina'] = p.id;
        el.textContent = p.titulo;
      }
    });
  }

  private async cargar(id: string): Promise<void> {
    const seq = ++this.cargaSeq;
    await this.autosave?.cerrar();
    this.autosave = null;
    this.cargando.set(true);
    this.noEncontrada.set(false);
    this.store.actual.set(id);
    try {
      const p = await firstValueFrom(this.api.pagina(id));
      if (seq !== this.cargaSeq) return;
      this.pagina.set(p);
      this.enlazadas.set(enlacesDe(p.contenido));
      this.posicionPortada.set(posicionY(p.portada));
      this.autosave = new WikiAutosave(this.api, p.id, p.version, (e) => this.store.guardado.set(e), (v) => this.alGuardar(v));
      this.autosave.leerContenido = () => this.editor()?.json() ?? p.contenido;
      this.store.guardado.set('nada');
      this.publicarTopbar(p);
      this.store.revelar(p.id);
      this.store.anotarReciente({ id: p.id, titulo: p.titulo, icono: p.icono });
      if (this.acciones.enfocarTitulo() === p.id) {
        this.acciones.enfocarTitulo.set(null);
        setTimeout(() => this.titulo()?.nativeElement.focus());
      }
    } catch (e) {
      if (seq !== this.cargaSeq) return;
      this.pagina.set(null);
      this.noEncontrada.set(e instanceof HttpErrorResponse && (e.status === 404 || e.status === 400));
      this.store.migas.set([]);
      this.store.accionesPagina.set([]);
    } finally {
      if (seq === this.cargaSeq) this.cargando.set(false);
    }
  }

  private alGuardar(version: number): void {
    const p = this.pagina();
    if (!p) return;
    const nueva = { ...p, version, editadoEl: new Date().toISOString() };
    this.pagina.set(nueva);
    this.publicarAcciones(nueva); // «Última edición» al día
  }

  /** Migas y menú «⋯» de la topbar. */
  private publicarTopbar(p: WikiPagina): void {
    const ruta = p.ruta.at(-1)?.id === p.id ? p.ruta : [...p.ruta, { id: p.id, titulo: p.titulo, icono: p.icono }];
    this.store.migas.set(ruta);
    this.publicarAcciones(p);
  }

  /** Menú «⋯» de la topbar con la autoría al final. */
  private publicarAcciones(p: WikiPagina): void {
    const extra: ActionsMenuItem[] = this.esAdmin()
      ? [{ label: 'Ancho completo', icon: 'maximize', checked: p.anchoCompleto, action: () => this.anchoCompleto(!this.pagina()?.anchoCompleto) }]
      : [];
    const items = this.acciones.menu(p.id, extra);
    autoria(p).forEach((label, i) => items.push({ label, info: true, separatorBefore: i === 0, action: () => undefined }));
    this.store.accionesPagina.set(items);
  }

  // ── Edición ──
  private cambiar(cambios: Partial<Pick<WikiPagina, 'titulo' | 'icono' | 'portada' | 'anchoCompleto' | 'propiedades'>>): void {
    const p = this.pagina();
    if (!p || !this.esAdmin()) return;
    const nueva = { ...p, ...cambios };
    this.pagina.set(nueva);
    this.autosave?.programar(cambios);
    if ('titulo' in cambios || 'icono' in cambios) {
      const parche: { titulo?: string; icono?: WikiIcono | null } = {};
      if ('titulo' in cambios) parche.titulo = nueva.titulo;
      if ('icono' in cambios) parche.icono = nueva.icono;
      this.store.parchearNodo(p.id, parche);
      this.store.migas.update((m) => m.map((x) => (x.id === p.id ? { ...x, ...parche } : x)));
    }
    if ('anchoCompleto' in cambios) this.publicarAcciones(nueva);
  }

  protected alEscribirTitulo(el: HTMLElement): void {
    if (!el.textContent) el.replaceChildren();
    this.cambiar({ titulo: (el.textContent ?? '').replace(/\n/g, ' ') });
  }

  protected teclaTitulo(e: KeyboardEvent): void {
    if (e.key === 'Enter' || (e.key === 'ArrowDown' && this.cursorAlFinal(e.target as HTMLElement))) {
      e.preventDefault();
      this.editor()?.enfocar('start');
    }
  }

  private cursorAlFinal(el: HTMLElement): boolean {
    const s = getSelection();
    return !!s && s.isCollapsed && s.focusOffset === (s.focusNode?.textContent?.length ?? 0) && el.contains(s.focusNode);
  }

  protected volverAlTitulo(): void {
    const el = this.titulo()?.nativeElement;
    if (!el) return;
    el.focus();
    getSelection()?.selectAllChildren(el);
    getSelection()?.collapseToEnd();
  }

  protected alCambiarContenido(): void {
    this.autosave?.contenidoCambiado();
    const ed = this.editor();
    if (ed) this.enlazadas.set(enlacesDe(ed.json()));
  }

  protected alCambiarPropiedades(valores: Record<string, WikiValor>): void {
    this.cambiar({ propiedades: valores });
  }

  protected anchoCompleto(v: boolean): void {
    this.cambiar({ anchoCompleto: v });
  }

  protected async elegirIcono(): Promise<void> {
    if (!this.esAdmin()) return;
    const r = await this.iconPicker().abrir({ quitar: !!this.pagina()?.icono });
    if (r !== undefined) this.cambiar({ icono: r });
  }

  protected async elegirPortada(): Promise<void> {
    if (!this.esAdmin()) return;
    const r = await this.coverPicker().abrir();
    if (r === undefined) return;
    this.posicionPortada.set(posicionY(r));
    this.cambiar({ portada: r });
  }

  /** Portada aleatoria de la galería (como «Añadir portada» de Notion). */
  protected anadirPortada(): void {
    const opciones = ['gradients_2', 'gradients_3', 'gradients_4', 'gradients_8', 'solid_blue', 'solid_beige'];
    this.cambiar({ portada: { tipo: 'degradado', valor: opciones[Math.floor(Math.random() * opciones.length)] } });
  }

  protected anadirIcono(): void {
    const opciones = ['📄', '📌', '📒', '📝', '💡', '🚀', '📊', '⚡', '🗂️', '📎'];
    this.cambiar({ icono: { tipo: 'emoji', valor: opciones[Math.floor(Math.random() * opciones.length)] } });
  }

  // ── Recolocar portada ──
  protected arrastrarPortada(e: PointerEvent, marco: HTMLElement): void {
    if (!this.ajustandoPortada() || e.button !== 0) return;
    e.preventDefault();
    marco.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    const p0 = this.posicionPortada();
    const alto = marco.getBoundingClientRect().height;
    const mover = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      this.posicionPortada.set(Math.min(1, Math.max(0, p0 - (ev.clientY - y0) / (alto * 2))));
    };
    const fin = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      marco.removeEventListener('pointermove', mover);
      marco.removeEventListener('pointerup', fin);
      marco.removeEventListener('pointercancel', fin);
    };
    marco.addEventListener('pointermove', mover);
    marco.addEventListener('pointerup', fin);
    marco.addEventListener('pointercancel', fin);
  }

  protected teclaPortada(e: KeyboardEvent): void {
    if (!this.ajustandoPortada()) return;
    const paso = e.key === 'ArrowUp' ? -0.05 : e.key === 'ArrowDown' ? 0.05 : 0;
    if (!paso) return;
    e.preventDefault();
    this.posicionPortada.update((v) => Math.min(1, Math.max(0, v + paso)));
  }

  protected guardarPosicion(guardar: boolean): void {
    this.ajustandoPortada.set(false);
    const p = this.pagina()?.portada;
    if (!p || p.tipo === 'degradado') return;
    if (!guardar) {
      this.posicionPortada.set(posicionY(p));
      return;
    }
    this.cambiar({ portada: { ...p, posicionY: this.posicionPortada() } as WikiPortada });
  }

  protected recargar(): void {
    void this.cargar(this.id());
  }

  ngOnDestroy(): void {
    void this.autosave?.cerrar();
    this.store.actual.set(null);
    this.store.migas.set([]);
    this.store.accionesPagina.set([]);
    this.store.guardado.set('nada');
  }
}
