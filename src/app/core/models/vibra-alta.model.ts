// ── Enums ────────────────────────────────────────────────────────

/** Mismos estados que Kilowy (CRM de Vibra), que es quien manda. */
export type EstadoVibraAlta = 'ACTIVO' | 'FIRMADO' | 'TRAMITADO' | 'PENDIENTE_FIRMA' | 'BAJA' | 'CANCELADO';

export const ESTADO_VIBRA_ALTA_VALUES: EstadoVibraAlta[] = [
  'ACTIVO', 'FIRMADO', 'TRAMITADO', 'PENDIENTE_FIRMA', 'BAJA', 'CANCELADO',
];

export const ESTADO_VIBRA_ALTA_LABEL: Record<EstadoVibraAlta, string> = {
  ACTIVO: 'Activo',
  FIRMADO: 'Firmado',
  TRAMITADO: 'Tramitado',
  PENDIENTE_FIRMA: 'Pendiente de firma',
  BAJA: 'Baja',
  CANCELADO: 'Cancelado',
};

export type ComercializadoraVibra = 'ENDESA' | 'APOLO' | 'REPSOL' | 'IBERDROLA' | 'PTE TRAMITAR';

/** Altas aún sin compañía: no entran en la rotación semestral. */
export const COMERCIALIZADORA_PTE_TRAMITAR: ComercializadoraVibra = 'PTE TRAMITAR';

export const COMERCIALIZADORA_VIBRA_VALUES: ComercializadoraVibra[] = [
  'ENDESA', 'APOLO', 'REPSOL', 'IBERDROLA', 'PTE TRAMITAR',
];

// ── Entity ───────────────────────────────────────────────────────

export interface VibraAlta {
  id: string;
  idExterno: string;

  cups: string | null;
  titular: string | null;
  nifCif: string | null;

  direccionSuministro: string | null;
  poblacion: string | null;
  provincia: string | null;

  telefono: string | null;
  email: string | null;
  cuentaBancaria: string | null;

  comercializadora: string | null;
  estado: string | null;
  consumo: number | null;

  fecha: string | null;
  fechaTramitacion: string | null;
  fechaRenovacion: string | null;
  fechaFirma: string | null;
  fechaCambioComercializadora: string | null;
  fechaActivacionContrato: string | null;
  fechaBaja: string | null;

  colaborador: string | null;
  mesLiquidacion: string | null;

  /** Lote multipunto / multiCIF; null si se dio de alta suelto. */
  loteId?: string | null;
  alquilerContadorDia?: number | null;
  correspondencia?: string | null;
  correspondenciaOtra?: string | null;

  potenciaOriginal: string | null;
  potenciaP1: number | null;
  potenciaP2: number | null;
  potenciaP3: number | null;
  potenciaP4: number | null;
  potenciaP5: number | null;
  potenciaP6: number | null;

  tramitado: boolean | null;
  gestionado: boolean;
  liquidado: string | null;
  liquidacionColaborador: string | null;
  /** Liquidado: línea ALTA en una liquidación PAGADA o «Pagado» manual (listado y detalle). */
  pagadoColaborador?: boolean | null;
  /** Fecha de pago al colaborador; null en el «Pagado» manual. */
  fechaPagoColaborador?: string | null;
  comisionComercializadora: number | null;
  historialLiquidaciones: string | null;
  comentarios: string | null;

  /** Producto (tarifa Vibra) del contrato. */
  tarifaId: string | null;
  tarifaAcceso: string | null;
  /** Precios propios P1–P6 (null = el del producto). */
  precioEnergia: (number | null)[];
  precioPotencia: (number | null)[];
  /** Solo en el detalle. */
  servicios?: VibraAltaServicio[] | null;
  /** Nº de Kilowy en las importadas; si no, el propio. */
  numeroContrato: string | null;
  contratoEnviadoAt: string | null;
  /** Solo al crear con envío: por qué no se envió el contrato. */
  avisoContrato?: string | null;

  createdAt: string;
  updatedAt: string;
}

// ── Payloads ─────────────────────────────────────────────────────

export interface VibraAltaPayload {
  titular: string;
  cups?: string | null;
  nifCif?: string | null;
  direccionSuministro?: string | null;
  poblacion?: string | null;
  provincia?: string | null;
  telefono?: string | null;
  email?: string | null;
  cuentaBancaria?: string | null;
  comercializadora?: string | null;
  estado?: string | null;
  consumo?: number | null;
  fecha?: string | null;
  fechaTramitacion?: string | null;
  fechaRenovacion?: string | null;
  fechaFirma?: string | null;
  fechaCambioComercializadora?: string | null;
  fechaActivacionContrato?: string | null;
  fechaBaja?: string | null;
  colaborador?: string | null;
  mesLiquidacion?: string | null;
  potenciaOriginal?: string | null;
  potenciaP1?: number | null;
  potenciaP2?: number | null;
  potenciaP3?: number | null;
  potenciaP4?: number | null;
  potenciaP5?: number | null;
  potenciaP6?: number | null;
  tramitado?: boolean | null;
  liquidado?: string | null;
  liquidacionColaborador?: string | null;
  comisionComercializadora?: number | null;
  historialLiquidaciones?: string | null;
  comentarios?: string | null;
  /** Al editar, null = no cambia el producto. */
  tarifaId?: string | null;
  /** Solo al crear: envía el contrato al email del alta. */
  enviarContrato?: boolean;
}

export type ModoServicioVibra = 'IMPORTE_DIA' | 'IMPORTE_MES' | 'IMPORTE_FACTURA' | 'PCT_COMPRA';
export type ZonaServicioVibra = 'ANTES' | 'DESPUES';

export const MODO_SERVICIO_LABEL: Record<ModoServicioVibra, string> = {
  PCT_COMPRA: '% de la factura de compra',
  IMPORTE_MES: '€ al mes (prorrateado por días)',
  IMPORTE_DIA: '€ por día',
  IMPORTE_FACTURA: '€ por factura',
};

/** Servicio del contrato: una línea en cada factura. ivaPct null = no sujeto. */
export interface VibraAltaServicio {
  concepto: string;
  modo: ModoServicioVibra;
  valor: number;
  ivaPct: number | null;
  zona: ZonaServicioVibra;
}

/** Precios propios (6 periodos, null = el del producto), tarifa de acceso y servicios. */
export interface VibraAltaPreciosPayload {
  energia: (number | null)[];
  potencia: (number | null)[];
  tarifaAcceso: string | null;
  servicios: VibraAltaServicio[];
}

export interface KilowyFichasImportResult {
  contratos: number;
  leidas: number;
  fallidas: number;
  sinAlta: number;
  completadas: number;
  sinCambios: number;
  rellenados: Record<string, number>;
  avisos: string[];
}

/** Estado de la importación de fichas de Kilowy (en segundo plano). */
export interface KilowyFichasEstado {
  enCurso: boolean;
  inicio: string | null;
  fin: string | null;
  contratos: number;
  leidas: number;
  resultado: KilowyFichasImportResult | null;
  error: string | null;
}

export interface KilowySyncResult {
  total: number;
  creadas: number;
  actualizadas: number;
  sinCambios: number;
  omitidas: number;
  errores: number;
  cambiosEstado: string[];
  errorDetails: string[];
}

export interface CambiarEstadoVibraAltaPayload {
  estado: string;
}

export interface GestionadoPayload {
  gestionado: boolean;
}

export interface TramitadoPayload {
  tramitado: boolean;
}

export interface LiquidadoPayload {
  liquidado: string;
}

export interface LiquidacionColaboradorPayload {
  liquidacionColaborador: string;
}

// ── Filter ───────────────────────────────────────────────────────

export interface VibraAltaFilter {
  q?: string;
  estado?: string;
  colaborador?: string;
  comercializadora?: string;
  gestionado?: boolean;
  tramitado?: boolean;
  fechaDesde?: string;
  fechaHasta?: string;
  /** Solo los contratos de un lote. */
  loteId?: string;
  /** Liquidado al colaborador (mismo criterio que pagadoColaborador). */
  pagadoColaborador?: boolean;
}

/** Tarifas de acceso (las de Kilowy). */
export const TARIFAS_ACCESO = ['2.0TD', '3.0TD', '3.0TDVE', '6.1TD', '6.1TDVE', '6.2TD', '6.2TDVE', '6.3TD', '6.4TD'] as const;

/** Edición masiva (spec 018): valores a poner en todas las altas marcadas; lo que no viene no cambia. */
export interface CambiosAltaMasivos {
  comercializadora?: string;
  tarifaId?: string;
  estado?: string;
  colaborador?: string;
  fechaFirma?: string;
  fechaActivacionContrato?: string;
  fechaCambioComercializadora?: string;
  fechaRenovacion?: string;
  fechaTramitacion?: string;
  fechaBaja?: string;
}

/** Mismo cuerpo para revisar y aplicar; al aplicar, updatedAt es el visto en la revisión. */
export interface EdicionMasivaPayload {
  cambios: CambiosAltaMasivos;
  altas: { id: string; updatedAt?: string | null }[];
}

export interface EdicionMasivaCambio { campo: keyof CambiosAltaMasivos; antes: string | null; despues: string | null }

export interface EdicionMasivaAlta {
  id: string;
  titular: string | null;
  cups: string | null;
  updatedAt: string;
  cambios: EdicionMasivaCambio[];
  avisos: string[];
  bloqueos: string[];
}

export interface EdicionMasivaRevision { altas: EdicionMasivaAlta[]; totalConCambios: number; bloqueos: number }
export interface EdicionMasivaResultado { actualizadas: number }

export const CAMPO_EDICION_MASIVA_LABEL: Record<keyof CambiosAltaMasivos, string> = {
  comercializadora: 'Comercializadora',
  tarifaId: 'Producto',
  estado: 'Estado',
  colaborador: 'Comercial',
  fechaFirma: 'Firma',
  fechaActivacionContrato: 'Activación',
  fechaCambioComercializadora: 'Cambio de comercializadora',
  fechaRenovacion: 'Renovación',
  fechaTramitacion: 'Tramitación (envío doc.)',
  fechaBaja: 'Baja',
};

/** Máximo de altas por edición masiva (igual que el backend). */
export const EDICION_MASIVA_MAX = 200;
