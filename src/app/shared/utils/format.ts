// Formato numérico estándar de la app (formato español):
//   - Separador de miles:  punto (.)
//   - Separador decimal:   coma (,)
//   Ej: 11.123.957,72
// Locale es-ES tanto para números como para fechas (DD/MM/YYYY).

const NUMBER_LOCALE = 'es-ES';

const EURO_FORMATTER = new Intl.NumberFormat(NUMBER_LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const NUMBER_FORMATTER = new Intl.NumberFormat(NUMBER_LOCALE, {
  maximumFractionDigits: 2,
});

const INTEGER_FORMATTER = new Intl.NumberFormat(NUMBER_LOCALE, {
  maximumFractionDigits: 0,
});

const TWO_DECIMALS_FORMATTER = new Intl.NumberFormat(NUMBER_LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Para magnitudes que pueden venir con muchos decimales del backend.
// Respeta TAL CUAL los decimales: 490 → "490", 21633673.869 → "21.633.673,869"
const FULL_PRECISION_FORMATTER = new Intl.NumberFormat(NUMBER_LOCALE, {
  minimumFractionDigits: 0,
  maximumFractionDigits: 20,
});

const DATE_FORMATTER = new Intl.DateTimeFormat('es-ES', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat('es-ES', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const SHORT_MONTHS = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

export function formatEuro(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return `${EURO_FORMATTER.format(value)} €`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return NUMBER_FORMATTER.format(value);
}

export function formatInteger(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return INTEGER_FORMATTER.format(value);
}

export function formatDecimal2(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return TWO_DECIMALS_FORMATTER.format(value);
}

export function formatFullDecimal(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return FULL_PRECISION_FORMATTER.format(value);
}

/**
 * Formatea un valor en MWh con sufijo " MWh", preservando todos los decimales.
 * Ej: 76993.930248 → "76.993,930248 MWh"
 */
export function formatMwh(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return `${FULL_PRECISION_FORMATTER.format(value)} MWh`;
}

export type EnergyUnit = 'MWh' | 'GWh';

/**
 * Escala un valor recibido en MWh y devuelve el número formateado:
 *  - MWh si el valor es < 1.000 MWh
 *  - GWh (dividiendo entre 1.000) si es >= 1.000 MWh
 *
 * `forceUnit` permite forzar la unidad (ej. siempre mostrar GWh en KPIs principales).
 */
export function formatEnergy(
  mwh: number | null | undefined,
  forceUnit?: EnergyUnit,
): { value: string; unit: EnergyUnit; rawMwh: number } {
  if (mwh === null || mwh === undefined || Number.isNaN(mwh)) {
    return { value: '—', unit: forceUnit ?? 'MWh', rawMwh: 0 };
  }
  const unit = forceUnit ?? (Math.abs(mwh) >= 1_000 ? 'GWh' : 'MWh');
  if (unit === 'GWh') {
    return { value: TWO_DECIMALS_FORMATTER.format(mwh / 1_000), unit, rawMwh: mwh };
  }
  return { value: FULL_PRECISION_FORMATTER.format(mwh), unit, rawMwh: mwh };
}

/** Fecha sin hora (yyyy-mm-dd), sin pasar por zona horaria. */
const SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** dd/mm/aaaa; acepta yyyy-mm-dd, ISO con hora y Date. */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) {
    return '—';
  }
  const m = typeof value === 'string' ? SOLO_FECHA.exec(value) : null;
  if (m) {
    return `${m[3]}/${m[2]}/${m[1]}`;
  }
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return DATE_FORMATTER.format(date);
}

/** Periodo corto: «dd/mm → dd/mm/aa»; con años distintos, «dd/mm/aa → dd/mm/aa». */
export function formatPeriodo(desde: string | Date | null | undefined, hasta: string | Date | null | undefined): string {
  const d = formatDate(desde);
  const h = formatDate(hasta);
  if (d === '—' && h === '—') return '—';
  if (d === '—' || h === '—') return d === '—' ? `→ ${h}` : `${d} →`;
  const corta = (f: string) => f.slice(0, 6) + f.slice(8);
  return d.slice(6) === h.slice(6) ? `${d.slice(0, 5)} → ${corta(h)}` : `${corta(d)} → ${corta(h)}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) {
    return '—';
  }
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return DATETIME_FORMATTER.format(date);
}

export function formatMonthShort(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) {
    return yearMonth;
  }
  const month = Number(match[2]);
  const yearShort = match[1].slice(2);
  if (month < 1 || month > 12) {
    return yearMonth;
  }
  return `${SHORT_MONTHS[month - 1]} ${yearShort}`;
}

const LONG_MONTH_FORMATTER = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** «2026-11» → «Noviembre de 2026». */
export function formatMonthLong(yearMonth: string): string {
  const d = new Date(`${yearMonth}-01T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return yearMonth;
  const m = LONG_MONTH_FORMATTER.format(d);
  return m.charAt(0).toUpperCase() + m.slice(1);
}

export function safeText(value: string | null | undefined, fallback = '—'): string {
  return value && value.trim().length > 0 ? value : fallback;
}

export function tarifaBadgeClass(tarifa: string | null | undefined): string {
  const t = (tarifa ?? '').trim().toUpperCase();
  const base = 'inline-block rounded-full px-2 py-0.5 text-xs font-mono font-medium ';
  if (t.startsWith('2.0')) return base + 'bg-info-soft text-info-fg';
  if (t.startsWith('3.0')) return base + 'bg-success-soft text-success-fg';
  if (t.startsWith('6.1')) return base + 'bg-purple-soft text-purple-fg';
  if (t.startsWith('6.'))  return base + 'bg-warning-soft text-warning-fg';
  return base + 'bg-neutral-soft text-neutral-fg';
}

/** Días tras hoy en los que una fecha próxima sale en amarillo. */
const DIAS_AVISO_FECHA = 7;

/** Color según cercanía a hoy: pasada → rojo, próximos 7 días → amarillo, después → verde. */
export function fechaProximaDotClass(iso: string | null | undefined): string {
  if (!iso) return 'bg-muted-foreground/30';
  const hoy = new Date();
  const enDias = (n: number) =>
    new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n).toLocaleDateString('sv-SE');
  const fecha = iso.slice(0, 10);
  if (fecha < enDias(0)) return 'bg-danger';
  if (fecha <= enDias(DIAS_AVISO_FECHA)) return 'bg-warning';
  return 'bg-success';
}

// Convierte texto introducido por el usuario a número. Acepta "0,149", "0.149" y "1.234,5".
// Vacío → null. Texto no numérico → NaN.
/** Hoy en formato de input date (fecha local, no UTC). */
export function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseDecimal(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return value;
  const s = String(value).trim();
  if (s === '') return null;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}

// Campos de precio de una tarifa (Telkes/Vibra).
export const PRECIO_FIELDS = [
  'p1Energia', 'p2Energia', 'p3Energia', 'p4Energia', 'p5Energia', 'p6Energia',
  'p1Potencia', 'p2Potencia', 'p3Potencia', 'p4Potencia', 'p5Potencia', 'p6Potencia',
] as const;

// Columna NUMERIC(10,6): positivo, máx. 4 enteros y 6 decimales.
const PRECIO_VALIDO = /^\d{1,4}(\.\d{1,6})?$/;

// Precios del formulario convertidos a número. null si alguno no es válido.
export function parsePrecios(raw: Partial<Record<(typeof PRECIO_FIELDS)[number], unknown>>): Record<string, number | null> | null {
  const precios = Object.fromEntries(PRECIO_FIELDS.map(k => [k, parseDecimal(raw[k])]));
  return Object.values(precios).every(v => v == null || PRECIO_VALIDO.test(String(v))) ? precios : null;
}
