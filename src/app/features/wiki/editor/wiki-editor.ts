import {
  ApplicationRef, ChangeDetectionStrategy, Component, ElementRef, EnvironmentInjector, Injector, OnDestroy,
  ViewEncapsulation, afterNextRender, createComponent, effect, inject, input, output, signal, untracked, viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { Editor, Extension, InputRule, type AnyExtension, type JSONContent } from '@tiptap/core';
import DragHandle from '@tiptap/extension-drag-handle';
import FileHandler from '@tiptap/extension-file-handler';
import { Placeholder } from '@tiptap/extensions';
import { firstValueFrom } from 'rxjs';

import { NotificationService } from '../../../core/services/notification.service';
import { SIN_TITULO, normalizar } from '../data/texto';
import { WikiApiService } from '../data/wiki-api.service';
import { WikiArchivos } from '../data/wiki-archivos';
import { WikiStore } from '../data/wiki-store';
import { WikiDatabase } from '../database/wiki-database';
import { WikiIconPicker } from '../pickers/icon-picker';
import { BarraFormato } from './menus/barra-formato';
import { bloqueDebajo, duplicarBloque, moverBloque } from './menus/bloques-ops';
import { MenuBloque } from './menus/menu-bloque';
import { MenuSugerencias, Sugerencia } from './menus/menu-sugerencias';
import { AccionesSlash, itemsSlash } from './menus/slash-items';
import { crearSugerencia } from './menus/sugerencia-ext';
import { wikiExtensions } from './schema';
import { ContextoVistas } from './views/contexto';
import { h, svg } from './views/dom';
import { vistasNodos } from './views/vistas';
import { divisorColumnas } from './divisor-columnas';
import { mensajeError } from '../../../shared/utils/http-error';

const MAX_ARCHIVO = 50 * 1024 * 1024;
const MAX_MENCIONES = 10;

/** Editor de bloques de la Wiki (Tiptap montado a mano). */
@Component({
  selector: 'wiki-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [MenuSugerencias, BarraFormato, MenuBloque, WikiIconPicker],
  styleUrl: './wiki-editor.css',
  template: `
    <div #host class="wiki-editor-host"></div>
    <wiki-menu-sugerencias #slash />
    <wiki-menu-sugerencias #mencion />
    @if (editable()) {
      <wiki-barra-formato [editor]="editor()" />
      <wiki-menu-bloque [editor]="editor()" />
      <wiki-icon-picker [paginaId]="paginaId()" />
      <input #archivo type="file" class="sr-only" tabindex="-1" aria-hidden="true" multiple (change)="alElegirArchivo($any($event.target))" />
    }
  `,
})
export class WikiEditor implements OnDestroy {
  private readonly api = inject(WikiApiService);
  private readonly store = inject(WikiStore);
  private readonly archivos = inject(WikiArchivos);
  private readonly router = inject(Router);
  private readonly avisos = inject(NotificationService);
  private readonly appRef = inject(ApplicationRef);
  private readonly envInjector = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);

  readonly paginaId = input.required<string>();
  /** Contenido inicial (solo se lee al crear el editor). */
  readonly contenido = input<JSONContent | null>(null);
  readonly editable = input(false);

  /** El documento cambió (el contenido se lee con `json()`). */
  readonly cambio = output<void>();
  /** Flecha arriba al principio del documento: volver al título. */
  readonly salirArriba = output<void>();

  readonly editor = signal<Editor | null>(null);

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly slash = viewChild.required<MenuSugerencias>('slash');
  private readonly mencion = viewChild.required<MenuSugerencias>('mencion');
  private readonly menuBloque = viewChild(MenuBloque);
  private readonly picker = viewChild(WikiIconPicker);
  private readonly barra = viewChild(BarraFormato);
  private readonly inputArchivo = viewChild<ElementRef<HTMLInputElement>>('archivo');

  /** Bloque bajo el asa. */
  private posAsa = -1;
  /** Posición donde insertar lo que se suba desde el selector. */
  private posSubida: number | null = null;
  private tipoSubida: 'imagen' | 'archivo' = 'archivo';
  /** «Enlace a página» inserta bloque en vez de mención. */
  private enlaceComoBloque = false;

  /** Vistas que pintan títulos/iconos del árbol y deben repintarse si cambia. */
  private readonly oyentesArbol = new Set<() => void>();
  private quitarDivisor = () => {};

  constructor() {
    afterNextRender(() => this.crear());
    effect(() => {
      this.store.arbol();
      untracked(() => this.oyentesArbol.forEach((fn) => fn()));
    });
  }

  /** Clic en un enlace de texto: como Notion, lo abre (interno en la Wiki, externo en otra pestaña). */
  private seguirEnlace(e: MouseEvent): boolean {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]:not([data-vista-control])');
    if (!a || e.button !== 0) return false;
    let url: URL;
    try {
      url = new URL(a.getAttribute('href') ?? '', location.origin);
    } catch {
      return false;
    }
    if (url.origin === location.origin && url.pathname.startsWith('/wiki/')) {
      e.preventDefault();
      // Como en las node views: con meta/ctrl/shift, pestaña nueva
      if (e.metaKey || e.ctrlKey || e.shiftKey) window.open(url.href, '_blank', 'noopener');
      else this.irA(url.pathname + url.search + url.hash);
      return true;
    }
    if (/^https?:$/.test(url.protocol)) {
      e.preventDefault();
      window.open(url.href, '_blank', 'noopener,noreferrer');
      return true;
    }
    return false; // mailto:, tel:…: comportamiento por defecto
  }

  /** Navegación interna (enlaces de texto y node views). */
  private irA(url: string): void {
    void this.router.navigateByUrl(url);
  }

  json(): JSONContent {
    return this.editor()?.getJSON() ?? { type: 'doc', content: [] };
  }

  enfocar(donde: 'start' | 'end' = 'start'): void {
    this.editor()?.commands.focus(donde);
  }

  private crear(): void {
    const editable = this.editable();
    const ctx = this.contexto();
    const vistas = new Map(vistasNodos(ctx).map((v) => [v.name, v]));
    const extensiones: AnyExtension[] = wikiExtensions().map((e) => vistas.get(e.name) ?? e);
    extensiones.push(this.atajos());
    if (editable) {
      extensiones.push(
        Placeholder.configure({ includeChildren: true, placeholder: ({ node, editor, pos }) => textoGuia(node.type.name, node.attrs, editor, pos) }),
        DragHandle.configure({
          render: () => this.asa(),
          // El plugin pasa también `pos` aunque el tipo no lo declare
          onNodeChange: (p) => {
            this.posAsa = (p as { pos?: number }).pos ?? -1;
          },
        }),
        FileHandler.configure({
          onPaste: (ed, files) => void this.subir(files, ed.state.selection.from),
          onDrop: (_ed, files, pos) => void this.subir(files, pos),
        }),
        crearSugerencia({
          nombre: 'menuBarra', char: '/', etiqueta: 'Comandos', grande: false, prefijos: [' ', '\u00a0'],
          menu: () => this.slash(),
          items: (q, ed, rango) => itemsSlash(q, ed, rango, this.accionesSlash()),
        }),
        crearSugerencia({
          nombre: 'menuMencion', char: '@', etiqueta: 'Páginas', grande: false,
          menu: () => this.mencion(),
          items: (q, ed, rango) => this.itemsMencion(q, ed, rango),
        }),
        crearSugerencia({
          nombre: 'menuCorchetes', char: '[[', etiqueta: 'Páginas', grande: false,
          menu: () => this.mencion(),
          items: (q, ed, rango) => this.itemsMencion(q, ed, rango),
        }),
      );
    }
    const ed = new Editor({
      element: this.host().nativeElement,
      extensions: extensiones,
      content: this.contenido() ?? { type: 'doc', content: [{ type: 'paragraph' }] },
      editable,
      injectCSS: false,
      editorProps: {
        attributes: { class: 'wiki-doc', 'aria-label': 'Contenido de la página', spellcheck: 'true' },
        handleClick: (_view, _pos, e) => this.seguirEnlace(e),
      },
      onUpdate: () => this.cambio.emit(),
    });
    this.editor.set(ed);
    this.quitarDivisor = divisorColumnas(this.host().nativeElement, ed);
  }

  // ── Contexto de las node views ──
  private contexto(): ContextoVistas {
    return {
      editable: () => this.editable(),
      abrirPagina: (id) => this.irA(`/wiki/${id}`),
      pagina: (id) => this.store.nodo(id),
      alCambiarArbol: (fn) => {
        this.oyentesArbol.add(fn);
        return () => this.oyentesArbol.delete(fn);
      },
      archivoUrl: (id) => this.archivos.obtener(id),
      soltarArchivo: (id) => this.archivos.soltar(id),
      descargar: (id, nombre) => void this.archivos.descargar(id, nombre),
      montarBaseDatos: (host, baseDatosId, vistaId) => {
        const el = document.createElement('div');
        host.append(el);
        const ref = createComponent(WikiDatabase, { environmentInjector: this.envInjector, elementInjector: this.injector, hostElement: el });
        ref.setInput('baseDatosId', baseDatosId);
        ref.setInput('vistaId', vistaId);
        ref.setInput('enLinea', true);
        this.appRef.attachView(ref.hostView);
        return () => {
          this.appRef.detachView(ref.hostView);
          ref.destroy();
        };
      },
      elegirEmoji: (_ancla, alElegir) => {
        void this.picker()?.abrir({ subir: false, quitar: false }).then((r) => {
          if (r?.tipo === 'emoji') alElegir(r.valor);
        });
      },
      editor: () => this.editor(),
    };
  }

  // ── Asa de bloque ──
  private asa(): HTMLElement {
    const mas = h('button', { type: 'button', class: 'wiki-asa-btn', 'aria-label': 'Añadir bloque debajo', title: 'Clic para añadir debajo\nAlt+clic para añadir encima' });
    mas.append(svg('plus', 16));
    const agarre = h('button', { type: 'button', class: 'wiki-asa-btn', 'aria-label': 'Abrir menú del bloque', title: 'Arrastra para mover\nClic para abrir el menú' });
    agarre.append(svg('grip-vertical', 16));
    mas.addEventListener('click', (e) => this.alMas(e.altKey));
    agarre.addEventListener('click', () => {
      if (this.posAsa >= 0) this.menuBloque()?.abrir(this.posAsa, agarre);
    });
    return h('div', { class: 'wiki-asa' }, mas, agarre);
  }

  private alMas(encima: boolean): void {
    const ed = this.editor();
    if (!ed || this.posAsa < 0) return;
    const n = ed.state.doc.nodeAt(this.posAsa);
    if (n?.type.name === 'paragraph' && n.content.size === 0) {
      ed.chain().focus(this.posAsa + 1).insertContent('/').run();
    } else if (encima) {
      ed.chain().insertContentAt(this.posAsa, { type: 'paragraph', content: [{ type: 'text', text: '/' }] }).focus(this.posAsa + 2).run();
    } else {
      bloqueDebajo(ed, this.posAsa, '/');
    }
  }

  // ── Atajos y reglas de entrada ──
  private atajos(): AnyExtension {
    const salir = () => this.salirArriba.emit();
    const enlace = () => this.abrirEnlace();
    return Extension.create({
      name: 'wikiAtajos',
      priority: 1000,
      addKeyboardShortcuts() {
        return {
          'Mod-Shift-ArrowUp': ({ editor }) => editor.isEditable && moverBloque(editor, -1),
          'Mod-Shift-ArrowDown': ({ editor }) => editor.isEditable && moverBloque(editor, 1),
          'Mod-k': ({ editor }) => editor.isEditable && !editor.state.selection.empty && enlace(),
          'Mod-d': ({ editor }) => {
            if (!editor.isEditable) return false;
            const { $from } = editor.state.selection;
            if ($from.depth < 1) return false;
            duplicarBloque(editor, $from.before(1));
            return true;
          },
          ArrowUp: ({ editor }) => {
            const { selection } = editor.state;
            if (!selection.empty || selection.$from.index(0) !== 0) return false;
            const coords = editor.view.coordsAtPos(selection.from);
            const inicio = editor.view.coordsAtPos(1);
            if (coords.top - inicio.top > 4) return false;
            salir();
            return true;
          },
        };
      },
      addInputRules() {
        return [
          // «>» + espacio: lista desplegable (como Notion)
          new InputRule({
            find: /^>\s$/,
            handler: ({ range, chain }) => {
              chain().deleteRange(range).setDetails().run();
            },
          }),
          // «"» + espacio: cita
          new InputRule({
            find: /^["“”]\s$/,
            handler: ({ range, chain }) => {
              chain().deleteRange(range).setBlockquote().run();
            },
          }),
        ];
      },
    });
  }

  // ── Menú «/» ──
  private accionesSlash(): AccionesSlash {
    return {
      subpagina: (ed) => void this.subpagina(ed),
      enlacePagina: (ed) => {
        this.enlaceComoBloque = true;
        ed.chain().focus().insertContent('@').run();
      },
      subir: (ed, tipo) => {
        this.posSubida = ed.state.selection.from;
        this.tipoSubida = tipo;
        const input = this.inputArchivo()?.nativeElement;
        if (!input) return;
        input.accept = tipo === 'imagen' ? 'image/*' : '';
        input.click();
      },
      baseDatos: (ed, enLinea) => void this.baseDatos(ed, enLinea),
    };
  }

  private async subpagina(ed: Editor): Promise<void> {
    const pos = ed.state.selection.from;
    try {
      const p = await firstValueFrom(this.api.crearPagina({ padreId: this.paginaId(), titulo: '' }));
      ed.chain().insertContentAt(pos, { type: 'pageLink', attrs: { paginaId: p.id, titulo: '' } }).run();
      await this.store.recargarArbol();
      this.store.alternar(this.paginaId(), true);
      await this.router.navigate(['/wiki', p.id]);
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo crear la página'));
    }
  }

  private async baseDatos(ed: Editor, enLinea: boolean): Promise<void> {
    const pos = ed.state.selection.from;
    try {
      if (enLinea) {
        const bd = await firstValueFrom(this.api.crearBaseDatos({ paginaId: this.paginaId(), enLinea: true, titulo: '' }));
        ed.chain().insertContentAt(pos, { type: 'databaseBlock', attrs: { baseDatosId: bd.id, titulo: bd.titulo } }).run();
        return;
      }
      const p = await firstValueFrom(this.api.crearPagina({ padreId: this.paginaId(), titulo: SIN_TITULO }));
      await firstValueFrom(this.api.crearBaseDatos({ paginaId: p.id, enLinea: false, titulo: SIN_TITULO }));
      ed.chain().insertContentAt(pos, { type: 'pageLink', attrs: { paginaId: p.id, titulo: SIN_TITULO } }).run();
      await this.store.recargarArbol();
      this.store.alternar(this.paginaId(), true);
    } catch (e) {
      this.avisos.error(mensajeError(e, 'No se pudo crear la base de datos'));
    }
  }

  // ── Menú «@» ──
  private itemsMencion(q: string, ed: Editor, rango: () => { from: number; to: number }): Sugerencia[] {
    const nq = normalizar(q);
    const paginas = this.store
      .arbol()
      .filter((n) => n.id !== this.paginaId() && (!nq || normalizar(n.titulo).includes(nq)))
      .slice(0, MAX_MENCIONES);
    return paginas.map((n) => ({
      id: n.id,
      titulo: n.titulo,
      grupo: 'Páginas',
      pagina: { icono: n.icono, ruta: this.ruta(n.id) },
      accion: () => {
        const r = rango();
        const attrs = { paginaId: n.id, titulo: n.titulo };
        if (this.enlaceComoBloque) {
          this.enlaceComoBloque = false;
          ed.chain().focus().deleteRange(r).insertContent({ type: 'pageLink', attrs }).run();
        } else {
          ed.chain().focus().deleteRange(r).insertContent([{ type: 'pageMention', attrs }, { type: 'text', text: ' ' }]).run();
        }
      },
    }));
  }

  private ruta(id: string): string {
    return this.store
      .antecesores(id)
      .reverse()
      .map((a) => this.store.nodo(a)?.titulo || SIN_TITULO)
      .join(' / ');
  }

  // ── Archivos ──
  protected alElegirArchivo(input: HTMLInputElement): void {
    const files = [...(input.files ?? [])];
    input.value = '';
    const pos = this.posSubida;
    this.posSubida = null;
    if (files.length) void this.subir(files, pos ?? undefined, this.tipoSubida === 'imagen');
  }

  private async subir(files: File[], pos?: number, soloImagenes = false): Promise<void> {
    const ed = this.editor();
    if (!ed) return;
    for (const f of files) {
      if (soloImagenes && !f.type.startsWith('image/')) {
        this.avisos.error(`«${f.name}» no es una imagen`);
        continue;
      }
      if (f.size > MAX_ARCHIVO) {
        this.avisos.error(`«${f.name}» pasa de 50 MB`);
        continue;
      }
      try {
        const a = await firstValueFrom(this.api.subirArchivo(f, this.paginaId()));
        const nodo = a.tipoMime.startsWith('image/')
          ? { type: 'image', attrs: { archivoId: a.id, leyenda: '' } }
          : { type: 'fileBlock', attrs: { archivoId: a.id, nombre: a.nombre, tamano: a.tamano } };
        const destino = Math.min(pos ?? ed.state.selection.from, ed.state.doc.content.size);
        ed.chain().focus().insertContentAt(destino, nodo).run();
        pos = undefined;
      } catch (e) {
        this.avisos.error(mensajeError(e, `No se pudo subir «${f.name}»`));
      }
    }
  }

  /** Cmd/Ctrl+K con texto seleccionado abre el enlace de la barra. */
  abrirEnlace(): boolean {
    return this.barra()?.abrirEnlace() ?? false;
  }

  ngOnDestroy(): void {
    this.quitarDivisor();
    this.editor()?.destroy();
  }
}

/** Texto guía de bloques vacíos (Notion). */
function textoGuia(tipo: string, attrs: Record<string, unknown>, editor: Editor, pos: number): string {
  if (tipo === 'heading') return `Encabezado ${attrs['level']}`;
  if (tipo === 'detailsSummary') return 'Desplegable';
  if (tipo === 'paragraph') {
    const $pos = editor.state.doc.resolve(Math.min(pos + 1, editor.state.doc.content.size));
    const padre = $pos.depth > 1 ? $pos.node($pos.depth - 1).type.name : '';
    if (padre === 'listItem' || padre === 'taskItem') return 'Lista';
    if (padre === 'detailsContent') return 'Desplegable vacío. Haz clic o suelta bloques dentro.';
    if (padre === 'callout' || padre === 'column' || padre === 'blockquote') return 'Escribe algo…';
    return 'Escribe «/» para ver los comandos…';
  }
  return '';
}
