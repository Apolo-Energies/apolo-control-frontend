// Esquema del documento de la Wiki: lo usan el editor y el script de conversión de Notion.
import type { AnyExtension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { TableKit } from '@tiptap/extension-table';

import {
  Bookmark, Callout, Column, ColumnList, DatabaseBlock, Embed, FileBlock, Marco, PageLink, PageMention,
  Unsupported, WikiImage,
} from './bloques';
import { ColorBloque, ColorTexto } from './colores';

export * from './bloques';
export * from './colores';

/** Extensiones que definen el esquema (sin vistas ni plugins de edición). */
export function wikiExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } },
      dropcursor: { color: 'var(--wiki-azul)', width: 3 },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Details.configure({ persist: true, HTMLAttributes: { class: 'wiki-toggle' } }),
    DetailsSummary,
    DetailsContent,
    TableKit.configure({ table: { resizable: false } }),
    ColorTexto,
    ColorBloque,
    Callout,
    Marco,
    ColumnList,
    Column,
    PageLink,
    PageMention,
    WikiImage,
    FileBlock,
    Bookmark,
    Embed,
    DatabaseBlock,
    Unsupported,
  ];
}
