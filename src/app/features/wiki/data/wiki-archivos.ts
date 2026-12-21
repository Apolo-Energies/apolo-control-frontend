import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { WikiApiService } from './wiki-api.service';

// Tipos que se pueden mostrar tal cual; el resto se sirve como binario (evita HTML/SVG activos en blob:).
const TIPOS_SEGUROS = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'application/pdf']);

/** Copia del blob con un tipo seguro. */
function blobSeguro(b: Blob): Blob {
  const tipo = b.type.split(';')[0].trim().toLowerCase();
  return new Blob([b], { type: TIPOS_SEGUROS.has(tipo) ? tipo : 'application/octet-stream' });
}

interface Entrada {
  url: Promise<string>;
  refs: number;
}

/** Caché de archivos de la Wiki como objectURL (el <img> no envía el token). */
@Injectable({ providedIn: 'root' })
export class WikiArchivos {
  private readonly api = inject(WikiApiService);
  private readonly cache = new Map<string, Entrada>();

  obtener(id: string): Promise<string> {
    let e = this.cache.get(id);
    if (!e) {
      const url = firstValueFrom(this.api.archivo(id)).then((blob) => URL.createObjectURL(blobSeguro(blob)));
      url.catch(() => this.cache.delete(id));
      e = { url, refs: 0 };
      this.cache.set(id, e);
    }
    e.refs++;
    return e.url;
  }

  soltar(id: string): void {
    const e = this.cache.get(id);
    if (!e || --e.refs > 0) return;
    this.cache.delete(id);
    void e.url.then((u) => URL.revokeObjectURL(u)).catch(() => undefined);
  }

  /** Descarga un archivo con su nombre. */
  async descargar(id: string, nombre: string): Promise<void> {
    const url = await this.obtener(id);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    a.click();
    this.soltar(id);
  }
}
