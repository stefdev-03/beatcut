import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Import · Beatcut',
    loadComponent: () =>
      import('./features/import/import-page.component').then((m) => m.ImportPageComponent),
  },
  {
    path: 'library',
    title: 'Library · Beatcut',
    loadComponent: () =>
      import('./features/library/library-page.component').then((m) => m.LibraryPageComponent),
  },
  {
    path: 'map/:difficultyId',
    title: 'Editor · Beatcut',
    loadComponent: () =>
      import('./features/editor/editor-page.component').then((m) => m.EditorPageComponent),
  },
  { path: '**', redirectTo: '' },
];
