import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { NotificationService } from '../../../../core/services/notification.service';
import { Icon } from '../../../../shared/icons/icon';
import { WikiApiService } from '../../data/wiki-api.service';
import { WikiArchivos } from '../../data/wiki-archivos';
import { WikiValor } from '../../data/wiki.models';
import { mensajeError } from '../../../../shared/utils/http-error';

/** Editor de archivos: abrir, quitar y subir (se guardan con la fila). */
@Component({
  selector: 'wiki-editor-archivos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <ul class="lista">
      @for (id of ids(); track id; let i = $index) {
        <li class="item">
          <button type="button" class="wiki-opcion" (click)="descargar(id, i)">
            <ui-icon name="paperclip" [size]="16" /> Archivo {{ i + 1 }}
          </button>
          <button type="button" class="wiki-btn wiki-btn-icono" [attr.aria-label]="'Quitar archivo ' + (i + 1)" (click)="quitar(id)">
            <ui-icon name="trash" [size]="14" />
          </button>
        </li>
      } @empty {
        <li class="wiki-pop-titulo">Sin archivos</li>
      }
    </ul>
    <hr />
    @if (filaId()) {
      <label class="wiki-opcion subir">
        <ui-icon name="upload" [size]="16" /> {{ subiendo() ? 'Subiendo…' : 'Subir archivo' }}
        <input class="sr-only" type="file" multiple [disabled]="subiendo()" (change)="subir($any($event.target))" />
      </label>
    } @else {
      <p class="wiki-pop-titulo">Abre la fila para subir archivos.</p>
    }
  `,
  styles: [`
    :host { display: block; width: 260px; }
    .lista { margin: 0; padding: 0; list-style: none; }
    .item { display: flex; align-items: center; gap: 2px; }
    .item .wiki-opcion { flex: 1; }
    .subir:focus-within { background: var(--wiki-hover); outline: 2px solid var(--wiki-azul); }
    hr { margin: 6px 0; border: 0; border-top: 1px solid var(--wiki-borde); }
  `],
})
export class WikiEditorArchivos {
  private readonly api = inject(WikiApiService);
  private readonly avisos = inject(NotificationService);
  private readonly archivos = inject(WikiArchivos);

  readonly valor = input<WikiValor | undefined>(null);
  /** Página de la fila (para subir). */
  readonly filaId = input<string | null>(null);
  readonly cambio = output<WikiValor>();

  protected readonly subiendo = signal(false);
  protected readonly ids = computed(() => (Array.isArray(this.valor()) ? (this.valor() as string[]) : []));

  protected descargar(id: string, i: number): void {
    void this.archivos.descargar(id, `Archivo ${i + 1}`);
  }

  protected quitar(id: string): void {
    const resto = this.ids().filter((x) => x !== id);
    this.cambio.emit(resto.length ? resto : null);
  }

  protected async subir(el: HTMLInputElement): Promise<void> {
    const filaId = this.filaId();
    const archivos = [...(el.files ?? [])];
    el.value = '';
    if (!filaId || !archivos.length) return;
    this.subiendo.set(true);
    const nuevos: string[] = [];
    for (const a of archivos) {
      try {
        nuevos.push((await firstValueFrom(this.api.subirArchivo(a, filaId))).id);
      } catch (e) {
        this.avisos.error(mensajeError(e, `No se pudo subir «${a.name}»`));
      }
    }
    this.subiendo.set(false);
    if (nuevos.length) this.cambio.emit([...this.ids(), ...nuevos]);
  }
}
