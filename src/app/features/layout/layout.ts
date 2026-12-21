import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Sidebar, SidebarSection } from '../../shared/components/sidebar/sidebar';
import { Header } from '../../shared/components/header/header';
import { AuthService } from '../../core/auth/auth.service';
import { MasterDataService } from '../../core/services/master-data.service';

@Component({
  selector: 'app-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Sidebar, Header],
  templateUrl: './layout.html',
})
export class Layout {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly masterData = inject(MasterDataService);

  protected readonly mobileOpen = signal(false);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

  constructor() {
    // Fire-and-forget: fetch /v1/master-data and update IDB + signals.
    // Runs once per authenticated session load; concurrent calls collapse automatically.
    void this.masterData.refresh();
    // Solo <main> se desplaza: el router no lo devuelve arriba al cambiar de pantalla
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.main().nativeElement.scrollTop = 0);
  }

  protected readonly sections = computed<SidebarSection[]>(() => {
    const isAdmin = this.auth.hasRole('admin');
    const showUsers = this.auth.hasRole('admin', 'operaciones');
    const verLiquidacionesVibra = this.auth.hasRole('admin', 'contabilidad');
    const verFacturasVibra = this.auth.hasRole('admin', 'contabilidad', 'operaciones');

    const base: SidebarSection[] = [
      {
        title: 'CONTROL',
        switchable: true,
        switchIcon: 'layout-dashboard',
        items: [
          { label: 'Dashboard', url: '/dashboard', icon: 'layout-dashboard' },
          { label: 'Tareas', url: '/tasks', icon: 'check-square' },
          { label: 'Wiki', url: '/wiki', icon: 'book-open' },
          {
            label: 'Contratos', url: '/contracts', icon: 'file-text',
            children: [
              { label: 'Listado', url: '/contracts', icon: 'file-text' },
              { label: 'Renovaciones', url: '/contracts/renovaciones', icon: 'repeat' },
              { label: 'Incidencias', url: '/contracts/incidencias', icon: 'alert-circle' },
              { label: 'Bajas', url: '/bajas', icon: 'trending-down' },
            ],
          },
          { label: 'Clientes', url: '/customers', icon: 'users' },
          { label: 'Suministros', url: '/supplies', icon: 'bolt' },
          { label: 'Scoring', url: '/scoring', icon: 'sparkles' },
          { label: 'Facturas Contab.', url: '/facturas-contabilidad', icon: 'receipt-x' },
          { label: 'Facturación Gas', url: '/facturacion-gas', icon: 'flame' },
          { label: 'Pagos y Liquid.', url: '/pagos-liquidacion', icon: 'wallet' },
          { label: 'Rechazos e Incid.', url: '/rechazos', icon: 'alert-triangle' },
          { label: 'Cambios', url: '/cambios', icon: 'refresh-cw' },
        ],
      },
      {
        title: 'VIBRA',
        switchable: true,
        switchIcon: 'bolt',
        items: [
          { label: 'Dashboard', url: '/vibra/dashboard', icon: 'layout-dashboard' as const },
          {
            label: 'Contratos', url: '/vibra/altas', icon: 'file-text' as const,
            children: [
              { label: 'Contrato Servicio', url: '/vibra/contrato-servicio', icon: 'file-plus' as const },
              { label: 'Altas', url: '/vibra/altas', icon: 'users' as const },
              { label: 'Clientes', url: '/vibra/clientes', icon: 'user' as const },
              { label: 'Puntos de suministro', url: '/vibra/puntos', icon: 'bolt' as const },
              { label: 'Tramitación', url: '/vibra/tramitacion', icon: 'check-square' as const },
              { label: 'Renovaciones', url: '/vibra/renovaciones', icon: 'repeat' as const },
            ],
          },
          { label: 'Preciario', url: '/vibra/preciario', icon: 'euro' as const },
          ...(verFacturasVibra ? [
            { label: 'Facturas', url: '/vibra/facturas', icon: 'file-text' as const },
            { label: 'Generar facturas', url: '/vibra/facturas/generar', icon: 'upload' as const },
            { label: 'Remesas', url: '/vibra/remesas', icon: 'euro' as const },
          ] : []),
          { label: 'Impagos', url: '/vibra/impagos', icon: 'alert-triangle' as const },
          ...(verLiquidacionesVibra ? [
            { label: 'Equipo', url: '/vibra/equipo', icon: 'users' as const },
            { label: 'Liquidaciones', url: '/vibra/liquidaciones', icon: 'wallet' as const },
          ] : []),
          ...(isAdmin ? [
            { label: 'Importar datos', url: '/vibra/importar', icon: 'upload' as const },
            { label: 'Migración desde Kilowy', url: '/vibra/migracion-kilowy', icon: 'arrow-left-right' as const },
          ] : []),
        ],
      },
      {
        title: 'TELKES',
        switchable: true,
        switchIcon: 'flame',
        items: [
          { label: 'Dashboard', url: '/telkes/dashboard', icon: 'layout-dashboard' as const },
          {
            label: 'Contratos', url: '/telkes/altas', icon: 'file-text' as const,
            children: [
              { label: 'Contrato Servicio', url: '/telkes/contrato-servicio', icon: 'file-plus' as const },
              { label: 'Altas', url: '/telkes/altas', icon: 'users' as const },
              { label: 'Tramitación', url: '/telkes/tramitacion', icon: 'check-square' as const },
            ],
          },
          { label: 'Preciario', url: '/telkes/preciario', icon: 'euro' as const },
          { label: 'Impagos', url: '/telkes/impagos', icon: 'alert-triangle' as const },
          ...(isAdmin ? [{ label: 'Importar datos', url: '/telkes/importar', icon: 'upload' as const }] : []),
        ],
      },
      {
        title: 'IMPAGOS',
        switchable: true,
        switchIcon: 'alert-triangle',
        items: [
          { label: 'Dashboard', url: '/collections/dashboard', icon: 'bar-chart-2' as const },
          { label: 'Tareas del día', url: '/collections/tasks', icon: 'list-todo' as const },
          { label: 'Todos los impagos', url: '/collections/unpaid', icon: 'receipt-x' as const },
          {
            label: 'Por estado', url: '/collections/verbal-agreement', icon: 'folder-open' as const,
            children: [
              { label: 'Acuerdo Verbal', url: '/collections/verbal-agreement', icon: 'handshake' as const },
              { label: 'Aviso / Corte', url: '/collections/disconnection', icon: 'scissors' as const },
              { label: 'OVC', url: '/collections/formal-agreement', icon: 'shield' as const },
              { label: 'Pre-demanda / Demanda', url: '/collections/lawsuits', icon: 'scale' as const },
            ],
          },
          { label: 'Calendario de acuerdos', url: '/collections/agreements-calendar', icon: 'calendar' as const },
          { label: 'Promesas de pago', url: '/collections/promises', icon: 'calendar-check' as const },
          { label: 'Pagos fraccionados', url: '/collections/fraccionados', icon: 'layers' as const },
          { label: 'Clientes deudores', url: '/collections/clients', icon: 'users' as const },
        ],
      },
      {
        title: 'ORGANIZACIÓN',
        items: [
          { label: 'Delegaciones', url: '/branches', icon: 'layers' },
          { label: 'Grupos', url: '/groups', icon: 'shield' },
        ],
      },
    ];

    if (showUsers) {
      base.push({
        title: 'ADMINISTRACIÓN',
        items: [
          { label: 'Usuarios', url: '/users', icon: 'user' as const },
          ...(isAdmin ? [
            { label: 'Configuración', url: '/settings', icon: 'sliders' as const },
            // Importadores Base44 retirados (CTO-12). Descomentar para reactivar.
            // { label: 'Importar datos', url: '/import', icon: 'upload' as const },
          ] : []),
        ],
      });
    }

    return base;
  });

  protected onLogout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
