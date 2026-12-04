import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { Icon } from '../../../shared/icons/icon';
import { VibraPuntoService } from '../../../core/services/vibra-punto.service';
import { VibraClienteService } from '../../../core/services/vibra-cliente.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  PERIODOS, TARIFAS_ACCESO, TIPOS_VIA, TipoSuministroVibra, VibraClienteListItem, direccionPayload, hayNumerosMal, periodosPotencia,
} from '../../../core/models';
import { parseDecimal } from '../../../shared/utils/format';
import { mensajeError } from '../../../shared/utils/http-error';

/** «Registrar punto de suministro» de Kilowy: primero el cliente, después el punto. */
@Component({
  selector: 'app-vibra-punto-nuevo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ReactiveFormsModule, RouterLink, PageHeader, Icon],
  templateUrl: './vibra-punto-nuevo.html',
})
export class VibraPuntoNuevo {
  private readonly puntos = inject(VibraPuntoService);
  private readonly clientes = inject(VibraClienteService);
  private readonly notify = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly periodos = PERIODOS;
  protected readonly tiposVia = TIPOS_VIA;
  protected readonly tarifas = TARIFAS_ACCESO;

  // Paso 1: cliente
  protected busqueda = '';
  protected readonly candidatos = signal<VibraClienteListItem[] | null>(null);
  protected readonly buscando = signal(false);
  protected readonly cliente = signal<VibraClienteListItem | null>(null);

  // Paso 2: punto
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = this.fb.group({
    cups: [''], tipo: ['LUZ' as TipoSuministroVibra], tarifaAcceso: ['2.0TD'],
    tipoVia: ['Calle'], via: [''], numero: [''], escalera: [''], piso: [''], puerta: [''], cp: [''], poblacion: [''], provincia: [''],
    potencias: this.fb.array(PERIODOS.map(() => '')), alquilerContadorDia: [''], consumoAnual: [''],
  });
  private readonly tarifa = toSignal(this.form.controls.tarifaAcceso.valueChanges, { initialValue: '2.0TD' });
  protected readonly nPotencias = computed(() => periodosPotencia(this.tarifa()));

  protected buscarCliente(): void {
    const q = this.busqueda.trim();
    if (!q) return;
    this.buscando.set(true);
    this.clientes.list({ q }, { page: 0, size: 10, sort: 'nombre,asc' }).subscribe({
      next: (p) => { this.buscando.set(false); this.candidatos.set(p.content); },
      error: () => { this.buscando.set(false); this.candidatos.set([]); },
    });
  }

  protected elegir(c: VibraClienteListItem): void {
    this.cliente.set(c);
    queueMicrotask(() => document.getElementById('pn-cups')?.focus());
  }

  protected crear(): void {
    const c = this.cliente();
    if (!c || this.enviando()) return;
    const v = this.form.getRawValue();
    const potencias = v.potencias.slice(0, this.nPotencias()).map(parseDecimal);
    const alquiler = parseDecimal(v.alquilerContadorDia);
    const consumo = parseDecimal(v.consumoAnual);
    if (hayNumerosMal([...potencias, alquiler, consumo])) {
      this.error.set('Revisa los números: alguno no es válido');
      return;
    }
    if (!v.cups.trim()) { this.error.set('Falta el CUPS'); document.getElementById('pn-cups')?.focus(); return; }
    this.enviando.set(true);
    this.error.set(null);
    this.puntos.crear({
      clienteId: c.id, cups: v.cups.trim(), tipo: v.tipo, tarifaAcceso: v.tarifaAcceso,
      direccion: direccionPayload(v),
      // Condiciones iniciales solo si hay potencia P1
      condiciones: potencias[0] == null ? null : {
        desde: null, tarifaAcceso: v.tarifaAcceso, controlPotencia: null, impuestoElectrico: null,
        potencias, alquilerContadorDia: alquiler, consumoAnual: consumo,
      },
    }).subscribe({
      next: (f) => { this.notify.success(`Punto ${f.cups} registrado`); void this.router.navigate(['/vibra/puntos', f.id]); },
      error: (e: HttpErrorResponse) => { this.enviando.set(false); this.error.set(mensajeError(e, 'No se pudo registrar el punto')); },
    });
  }
}
