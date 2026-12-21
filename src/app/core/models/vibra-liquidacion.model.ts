export interface VibraLiquidacion {
  id: string;
  fecha: string | null;
  titular: string | null;
  nifCif: string | null;
  email: string | null;
  telefono: string | null;
  colaborador: string | null;
  producto: string | null;
  consumo: number | null;
  liquidado: string | null;               // Energaze
  liquidacionColaborador: string | null;  // Pagado / No pagado
}

export interface VibraLiquidacionFilter {
  q?: string;
  colaborador?: string;
  liquidacionColaborador?: string;
}

// ── Liquidación mensual por colaborador ──

export type TipoLineaLiquidacionVibra = 'ALTA' | 'BAJA' | 'ANIVERSARIO';
export type EstadoLiquidacionMensual = 'BORRADOR' | 'GUARDADA' | 'PAGADA';

export interface VibraLiquidacionLinea {
  /** AAAA-MM de la liquidación de la línea. */
  mes: string;
  altaId: string;
  tipo: TipoLineaLiquidacionVibra;
  aniversario: number;
  titular: string | null;
  cups: string | null;
  fechaActivacion: string | null;
  fechaBaja: string | null;
  diasActivo: number | null;
  comisionAplicada: number;
  importe: number;
  /** Fechas incoherentes: va a 0 € y bloquea guardar. */
  revisar: boolean;
  /** Pagada al colaborador en una liquidación PAGADA. */
  liquidado: boolean;
  fechaPago: string | null;
}

/** Un mes, o varios (desde–hasta): entonces id, mes, estado y fechaPago van a null y el estado de cada mes en meses. */
export interface VibraLiquidacionMensual {
  id: string | null;
  clave: string;
  colaborador: string;
  /** AAAA-MM; null en un rango de varios meses. */
  mes: string | null;
  /** AAAA-MM */
  desde: string;
  /** AAAA-MM */
  hasta: string;
  estado: EstadoLiquidacionMensual | null;
  comisionAlta: number | null;
  importeRenovacion: number;
  totalAltas: number;
  totalBajas: number;
  totalAniversarios: number;
  totalNeto: number;
  fechaPago: string | null;
  hayCambios: boolean;
  lineasARevisar: number;
  lineas: VibraLiquidacionLinea[];
  meses: VibraLiquidacionResumenMes[];
}

/** Tope de meses de un rango (VibraLiquidacionMensualService.RANGO_MAX_MESES). */
export const LIQUIDACION_RANGO_MAX_MESES = 24;

/** Un mes del colaborador: guardada (id) o borrador pendiente (id null). */
export interface VibraLiquidacionResumenMes {
  id: string | null;
  /** AAAA-MM */
  mes: string;
  estado: EstadoLiquidacionMensual;
  lineas: number;
  lineasARevisar: number;
  totalNeto: number;
  fechaPago: string | null;
}
