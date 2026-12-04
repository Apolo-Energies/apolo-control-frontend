/** Lote de contratos Vibra: un titular con varios CUPS, o un firmante con varias empresas. */
export type TipoLoteVibra = 'MULTIPUNTO' | 'MULTICIF';

export type CorrespondenciaVibra = 'CLIENTE' | 'SUMINISTRO' | 'OTRA';

export const CORRESPONDENCIA_VIBRA_LABEL: Record<CorrespondenciaVibra, string> = {
  CLIENTE: 'Igual a la del cliente',
  SUMINISTRO: 'Igual a la del suministro',
  OTRA: 'Otra (escribirla al lado)',
};

export const TIPOS_VIA = ['Calle', 'Avenida', 'Plaza', 'Paseo', 'Camino', 'Carretera', 'Travesía', 'Ronda',
  'Urbanización', 'Polígono', 'Partida', 'Otra'] as const;

export interface VibraLoteDireccion {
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

/** Precios y potencias: 6 periodos; energía €/kWh, potencia €/kW·día. */
export interface VibraLotePayload {
  tipo: TipoLoteVibra;
  titular: {
    nombre: string; nif: string; telefono1: string | null; telefono2: string | null; telefono3: string | null;
    email: string | null; direccion: VibraLoteDireccion; ibanGeneral: string | null;
  };
  producto: {
    tarifaAcceso: string; indexado: boolean; duracionMeses: number | null;
    precioEnergia: (number | null)[]; precioPotencia: (number | null)[];
  };
  comun: {
    fechaFirma: string | null; fechaActivacion: string | null; estado: string | null;
    comercializadora: string | null; colaborador: string | null;
  };
  filas: {
    nombre: string | null; nif: string | null; cups: string; consumoAnual: number | null; alquilerDia: number | null;
    potencias: (number | null)[]; iban: string | null; correspondencia: CorrespondenciaVibra | null;
    correspondenciaOtra: string | null; direccion: VibraLoteDireccion;
  }[];
}

export interface VibraLoteContrato {
  id: string;
  numeroContrato: string | null;
  titular: string | null;
  nifCif: string | null;
  cups: string | null;
  estado: string | null;
}

export interface VibraLote {
  id: string;
  numero: number;
  numeroKilowy: number | null;
  tipo: TipoLoteVibra;
  etiqueta: string;
  titularNombre: string;
  titularNif: string | null;
  telefono1: string | null;
  email: string | null;
  direccion: string;
  creadoPor: string | null;
  createdAt: string;
  contratos: VibraLoteContrato[];
}

/** fila null = bloque común (titular, producto, fechas). */
export interface VibraLoteError {
  fila: number | null;
  campo: string;
  mensaje: string;
}

/** Cuerpo del 422: no se ha creado nada. */
export interface VibraLoteErrores {
  mensaje: string;
  errores: VibraLoteError[];
}
