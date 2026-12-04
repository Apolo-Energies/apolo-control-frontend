// Puntos de suministro de Vibra (como Contratos → Puntos de suministro de Kilowy).
import { TipoSuministroVibra } from './vibra-cliente.model';

export type ControlPotenciaVibra = 'ICP' | 'MAXIMETRO';
export type ImpuestoElectricoVibra = 'NORMAL' | 'REDUCIDO';
export type ProcedenciaLecturaVibra = 'REAL' | 'ESTIMADA' | 'TELEGESTION';

export const CONTROL_POTENCIA_LABEL: Record<ControlPotenciaVibra, string> = { ICP: 'ICP', MAXIMETRO: 'Maxímetro' };
export const IMPUESTO_ELECTRICO_LABEL: Record<ImpuestoElectricoVibra, string> = { NORMAL: 'Normal', REDUCIDO: 'Reducido' };
export const PROCEDENCIA_LECTURA_LABEL: Record<ProcedenciaLecturaVibra, string> = {
  REAL: 'Real', ESTIMADA: 'Estimada', TELEGESTION: 'Telegestión',
};

export interface VibraPuntoListItem {
  id: string;
  cups: string;
  clienteId: string;
  clienteNombre: string;
  clienteNif: string;
  direccion: string | null;
  poblacion: string | null;
  tipo: TipoSuministroVibra;
  tarifaAcceso: string | null;
}

export interface VibraPuntoFilter {
  q?: string;
  tipo?: TipoSuministroVibra;
}

export interface VibraPuntoDireccion {
  tipoVia: string | null;
  via: string | null;
  numero: string | null;
  escalera: string | null;
  piso: string | null;
  puerta: string | null;
  cp: string | null;
  poblacion: string | null;
  provincia: string | null;
}

/** origen CONTRATO: el punto aún no tiene condiciones; son las del contrato vigente. hasta null = vigente. */
export interface VibraPuntoCondicion {
  origen: 'PUNTO' | 'CONTRATO';
  desde: string | null;
  hasta: string | null;
  tarifaAcceso: string | null;
  controlPotencia: ControlPotenciaVibra | null;
  impuestoElectrico: ImpuestoElectricoVibra | null;
  potencias: (number | null)[];
  alquilerContadorDia: number | null;
  consumoAnual: number | null;
  creadoPor: string | null;
}

export interface VibraPuntoLectura {
  id: string;
  fecha: string;
  procedencia: ProcedenciaLecturaVibra;
  activa: (number | null)[];
  creadoPor: string | null;
}

export interface VibraPuntoContrato {
  id: string;
  numeroContrato: string | null;
  estado: string | null;
  comercializadora: string | null;
  fechaActivacion: string | null;
  vigente: boolean;
}

export interface VibraPuntoFicha {
  id: string;
  cups: string;
  tipo: TipoSuministroVibra;
  cliente: { id: string; nombre: string; nif: string };
  direccion: VibraPuntoDireccion;
  direccionLinea: string;
  editadoEnControl: boolean;
  /** Columnas de lectura según la tarifa vigente (lo decide el back). */
  periodosLectura: number;
  vigente: VibraPuntoCondicion | null;
  comercializadora: string | null;
  historico: VibraPuntoCondicion[];
  lecturas: VibraPuntoLectura[];
  contratos: VibraPuntoContrato[];
}

export interface VibraPuntoCondicionPayload {
  /** null = hoy. */
  desde: string | null;
  tarifaAcceso: string;
  controlPotencia: ControlPotenciaVibra | null;
  impuestoElectrico: ImpuestoElectricoVibra | null;
  potencias: (number | null)[];
  alquilerContadorDia: number | null;
  consumoAnual: number | null;
}

export interface VibraPuntoLecturaPayload {
  fecha: string;
  procedencia: ProcedenciaLecturaVibra;
  activa: (number | null)[];
}

export interface VibraPuntoPayload {
  clienteId: string;
  cups: string;
  tipo: TipoSuministroVibra;
  tarifaAcceso: string | null;
  direccion: VibraPuntoDireccion;
  condiciones: VibraPuntoCondicionPayload | null;
}

export const PERIODOS = [1, 2, 3, 4, 5, 6] as const;

/** Periodos de potencia: 2.0TD P1–P2; el resto P1–P6 (= VibraPuntoService.periodosPotencia). */
export function periodosPotencia(tarifa: string | null | undefined): number {
  return (tarifa ?? '').trim().startsWith('2.0') ? 2 : 6;
}

/** Dirección del formulario (textos) al payload: vacíos a null. */
export function direccionPayload(v: Record<keyof VibraPuntoDireccion, string>): VibraPuntoDireccion {
  const t = (s: string) => s.trim() || null;
  return {
    tipoVia: t(v.tipoVia), via: t(v.via), numero: t(v.numero), escalera: t(v.escalera), piso: t(v.piso),
    puerta: t(v.puerta), cp: t(v.cp), poblacion: t(v.poblacion), provincia: t(v.provincia),
  };
}

/** Algún número escrito no es válido (parseDecimal da NaN). */
export function hayNumerosMal(valores: (number | null)[]): boolean {
  return valores.some((x) => x !== null && Number.isNaN(x));
}
