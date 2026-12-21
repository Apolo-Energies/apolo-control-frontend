import { Routes } from '@angular/router';

import { authGuard, colaboradorGuard, guestGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    canMatch: [guestGuard],
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  // Portal del colaborador Vibra: árbol propio, sin el layout interno
  {
    path: 'colaborador',
    canActivate: [colaboradorGuard],
    loadComponent: () => import('./features/colaborador/colaborador-layout').then((m) => m.ColaboradorLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'contratos' },
      {
        path: 'contratos',
        loadComponent: () => import('./features/colaborador/mis-contratos').then((m) => m.MisContratos),
      },
      {
        path: 'contratos/nuevo',
        loadComponent: () => import('./features/colaborador/cargar-contrato').then((m) => m.CargarContrato),
      },
      {
        path: 'contratos/:id',
        loadComponent: () => import('./features/colaborador/contrato-detalle').then((m) => m.ContratoDetalle),
      },
      {
        path: 'liquidaciones',
        loadComponent: () => import('./features/colaborador/mis-liquidaciones').then((m) => m.MisLiquidaciones),
      },
      {
        path: 'perfil',
        loadComponent: () => import('./features/colaborador/mi-perfil').then((m) => m.MiPerfil),
      },
      { path: '**', redirectTo: 'contratos' },
    ],
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./features/layout/layout').then((m) => m.Layout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },

      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },

      // ── Management (backend-backed) ──
      {
        path: 'customers',
        loadComponent: () => import('./features/customers/customers').then((m) => m.Customers),
      },
      {
        path: 'contracts',
        children: [
          {
            path: '',
            loadComponent: () => import('./features/contracts/contracts').then((m) => m.Contracts),
          },
          {
            path: 'renovaciones',
            loadComponent: () =>
              import('./features/contracts/renovaciones/renovaciones').then((m) => m.Renovaciones),
          },
          {
            path: 'incidencias',
            loadComponent: () =>
              import('./features/contracts/incidencias/incidencias').then((m) => m.Incidencias),
          },
        ],
      },
      {
        path: 'supplies',
        loadComponent: () => import('./features/supplies/supplies').then((m) => m.Supplies),
      },
      {
        path: 'scoring',
        loadComponent: () => import('./features/scoring/scoring').then((m) => m.ScoringList),
      },
      {
        path: 'facturas-contabilidad',
        loadComponent: () =>
          import('./features/facturas-contabilidad/facturas-contabilidad').then(
            (m) => m.FacturasContabilidad,
          ),
      },
      {
        path: 'facturacion-gas',
        loadComponent: () =>
          import('./features/facturacion-gas/facturacion-gas').then((m) => m.FacturacionGas),
      },
      {
        path: 'pagos-liquidacion',
        loadComponent: () =>
          import('./features/pagos-liquidacion/pagos-liquidacion').then(
            (m) => m.PagosLiquidacion,
          ),
      },
      {
        path: 'rechazos',
        loadComponent: () => import('./features/rechazos/rechazos').then((m) => m.Rechazos),
      },
      // Ruta antigua
      { path: 'sales/rejections', redirectTo: 'rechazos' },
      {
        path: 'bajas',
        loadComponent: () => import('./features/bajas/bajas').then((m) => m.Bajas),
      },
      {
        path: 'cambios',
        loadComponent: () => import('./features/cambios/cambios').then((m) => m.Cambios),
      },

      // ── Organization ──
      {
        path: 'branches',
        loadComponent: () => import('./features/branches/branches').then((m) => m.Branches),
      },
      {
        path: 'groups',
        loadComponent: () => import('./features/groups/groups').then((m) => m.Groups),
      },

      // ── Administration ──
      {
        path: 'users',
        data: { roles: ['admin', 'operaciones'] },
        canActivate: [authGuard],
        loadComponent: () => import('./features/users/users').then((m) => m.Users),
      },
      {
        path: 'settings',
        data: { roles: ['admin'] },
        canActivate: [authGuard],
        loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
      },
      // ── Tareas ──
      {
        path: 'tasks',
        loadComponent: () => import('./features/tasks/tasks').then((m) => m.Tasks),
      },
      // ── Wiki ──
      {
        path: 'wiki',
        loadChildren: () => import('./features/wiki/wiki.routes').then((m) => m.WIKI_ROUTES),
      },
      // ── Cobros / Gestión de Impagos ──
      {
        path: 'collections/estadisticas',
        data: { roles: ['admin'] },
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/collections/gestion-estadisticas/gestion-estadisticas').then(
            (m) => m.GestionEstadisticasPage,
          ),
      },
      {
        path: 'collections/dashboard',
        loadComponent: () =>
          import('./features/collections/gestion-dashboard/gestion-dashboard').then(
            (m) => m.GestionDashboard,
          ),
      },
      {
        path: 'collections/unpaid',
        loadComponent: () =>
          import('./features/collections/unpaid/unpaid').then((m) => m.Unpaid),
      },
      {
        path: 'collections/unpaid/:id',
        loadComponent: () =>
          import('./features/collections/unpaid-detail/unpaid-detail').then(
            (m) => m.UnpaidDetail,
          ),
      },
      {
        path: 'collections/verbal-agreement',
        loadComponent: () =>
          import('./features/collections/verbal-agreement/verbal-agreement').then(
            (m) => m.VerbalAgreement,
          ),
      },
      {
        path: 'collections/agreements-calendar',
        loadComponent: () =>
          import('./features/collections/agreements-calendar/agreements-calendar').then(
            (m) => m.AgreementsCalendar,
          ),
      },
      {
        path: 'collections/disconnection',
        loadComponent: () =>
          import('./features/collections/disconnection/disconnection').then(
            (m) => m.Disconnection,
          ),
      },
      {
        path: 'collections/formal-agreement',
        loadComponent: () =>
          import('./features/collections/formal-agreement/formal-agreement').then(
            (m) => m.FormalAgreement,
          ),
      },
      {
        path: 'collections/lawsuits',
        loadComponent: () =>
          import('./features/collections/lawsuits/lawsuits').then((m) => m.Lawsuits),
      },
      {
        path: 'collections/promises',
        loadComponent: () =>
          import('./features/collections/promises/promises').then((m) => m.Promises),
      },
      {
        path: 'collections/fraccionados',
        loadComponent: () =>
          import('./features/collections/fraccionados/fraccionados').then((m) => m.Fraccionados),
      },
      {
        path: 'collections/tasks',
        loadComponent: () =>
          import('./features/collections/tasks/tasks').then((m) => m.Tasks),
      },
      {
        path: 'collections/clients',
        loadComponent: () =>
          import('./features/collections/clients/clients').then((m) => m.GestionClients),
      },
      // Importadores Base44 de Control retirados (CTO-12). Descomentar para reactivar.
      // {
      //   path: 'import',
      //   loadComponent: () => import('./features/import/import').then((m) => m.Import),
      // },

      {
        path: 'perfil',
        loadComponent: () => import('./features/perfil/perfil').then((m) => m.Perfil),
      },

      // ── Vibra (workspace Base44 "Control Vibra") ──
      {
        path: 'vibra',
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
          {
            path: 'importar',
            data: { roles: ['admin'], sistema: 'vibra' },
            canActivate: [authGuard],
            loadComponent: () => import('./features/import/import').then((m) => m.Import),
          },
          {
            path: 'dashboard',
            loadComponent: () =>
              import('./features/vibra/dashboard/vibra-dashboard').then((m) => m.VibraDashboard),
          },
          {
            path: 'clientes',
            loadComponent: () => import('./features/vibra/clientes/vibra-clientes').then((m) => m.VibraClientes),
          },
          {
            path: 'puntos',
            loadComponent: () => import('./features/vibra/puntos/vibra-puntos').then((m) => m.VibraPuntos),
          },
          {
            path: 'puntos/nuevo',
            loadComponent: () => import('./features/vibra/punto-nuevo/vibra-punto-nuevo').then((m) => m.VibraPuntoNuevo),
          },
          {
            path: 'puntos/:id',
            loadComponent: () => import('./features/vibra/punto-ficha/vibra-punto-ficha').then((m) => m.VibraPuntoFichaView),
          },
          {
            path: 'clientes/:id',
            loadComponent: () =>
              import('./features/vibra/cliente-ficha/vibra-cliente-ficha').then((m) => m.VibraClienteFichaView),
          },
          {
            path: 'altas',
            loadComponent: () =>
              import('./features/vibra/altas/vibra-altas').then((m) => m.VibraAltas),
          },
          {
            path: 'altas/lote/nuevo',
            loadComponent: () =>
              import('./features/vibra/lote-form/vibra-lote-form').then((m) => m.VibraLoteForm),
          },
          {
            path: 'lotes/:id',
            loadComponent: () =>
              import('./features/vibra/lote/vibra-lote').then((m) => m.VibraLoteView),
          },
          {
            path: 'tramitacion',
            loadComponent: () =>
              import('./features/vibra/tramitacion/vibra-tramitacion').then((m) => m.VibraTramitacion),
          },
          {
            path: 'impagos',
            loadComponent: () =>
              import('./features/vibra/impagos/vibra-impagos').then((m) => m.VibraImpagos),
          },
          {
            path: 'preciario',
            loadComponent: () =>
              import('./features/vibra/preciario/vibra-preciario').then((m) => m.VibraPreciario),
          },
          {
            path: 'renovaciones',
            loadComponent: () =>
              import('./features/vibra/renovaciones/vibra-renovaciones').then((m) => m.VibraRenovaciones),
          },
          {
            path: 'liquidaciones',
            data: { roles: ['admin', 'contabilidad'] },
            canActivate: [authGuard],
            loadComponent: () =>
              import('./features/vibra/liquidaciones/vibra-liquidaciones').then((m) => m.VibraLiquidaciones),
          },
          {
            path: 'equipo',
            data: { roles: ['admin', 'contabilidad'] },
            canActivate: [authGuard],
            loadComponent: () =>
              import('./features/vibra/equipo/vibra-equipo').then((m) => m.VibraEquipo),
          },
          {
            path: 'facturas',
            data: { roles: ['admin', 'contabilidad', 'operaciones'] },
            canActivate: [authGuard],
            loadComponent: () => import('./features/vibra/facturas/vibra-facturas').then((m) => m.VibraFacturas),
          },
          {
            path: 'facturas/generar',
            data: { roles: ['admin', 'contabilidad', 'operaciones'] },
            canActivate: [authGuard],
            loadComponent: () =>
              import('./features/vibra/generar-facturas/vibra-generar-facturas').then((m) => m.VibraGenerarFacturas),
          },
          {
            path: 'facturas/:id',
            data: { roles: ['admin', 'contabilidad', 'operaciones'] },
            canActivate: [authGuard],
            loadComponent: () =>
              import('./features/vibra/factura-detalle/vibra-factura-detalle').then((m) => m.VibraFacturaDetalle),
          },
          {
            path: 'remesas',
            data: { roles: ['admin', 'contabilidad', 'operaciones'] },
            canActivate: [authGuard],
            loadComponent: () => import('./features/vibra/remesas/vibra-remesas').then((m) => m.VibraRemesas),
          },
          {
            path: 'remesas/:id',
            data: { roles: ['admin', 'contabilidad', 'operaciones'] },
            canActivate: [authGuard],
            loadComponent: () =>
              import('./features/vibra/remesa-detalle/vibra-remesa-detalle').then((m) => m.VibraRemesaDetalle),
          },
          {
            path: 'migracion-kilowy',
            data: { roles: ['admin'] },
            canActivate: [authGuard],
            loadComponent: () =>
              import('./features/vibra/migracion-kilowy/vibra-migracion-kilowy').then((m) => m.VibraMigracionKilowy),
          },
          {
            path: 'contrato-servicio',
            loadComponent: () =>
              import('./features/vibra/contrato-servicio/vibra-contrato-servicio').then((m) => m.VibraContratoServicio),
          },
        ],
      },
      {
        path: 'telkes',
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
          {
            path: 'importar',
            data: { roles: ['admin'], sistema: 'telkes' },
            canActivate: [authGuard],
            loadComponent: () => import('./features/import/import').then((m) => m.Import),
          },
          {
            path: 'dashboard',
            loadComponent: () =>
              import('./features/telkes/dashboard/telkes-dashboard').then((m) => m.TelkesDashboard),
          },
          {
            path: 'altas',
            loadComponent: () =>
              import('./features/telkes/altas/telkes-altas').then((m) => m.TelkesAltas),
          },
          {
            path: 'preciario',
            loadComponent: () =>
              import('./features/telkes/preciario/telkes-preciario').then((m) => m.TelkesPreciario),
          },
          {
            path: 'tramitacion',
            loadComponent: () =>
              import('./features/telkes/tramitacion/telkes-tramitacion').then((m) => m.TelkesTramitacion),
          },
          {
            path: 'impagos',
            loadComponent: () =>
              import('./features/telkes/impagos/telkes-impagos').then((m) => m.TelkesImpagos),
          },
          {
            path: 'contrato-servicio',
            loadComponent: () =>
              import('./features/telkes/contrato-servicio/telkes-contrato-servicio').then((m) => m.TelkesContratoServicio),
          },
        ],
      },

      { path: '**', redirectTo: 'dashboard' },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
