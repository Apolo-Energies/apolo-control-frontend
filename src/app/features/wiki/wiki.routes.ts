import { Routes } from '@angular/router';

export const WIKI_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./shell/wiki-shell').then((m) => m.WikiShell),
    children: [
      { path: '', loadComponent: () => import('./page/wiki-inicio').then((m) => m.WikiInicio) },
      { path: ':id', loadComponent: () => import('./page/wiki-page').then((m) => m.WikiPage) },
    ],
  },
];
