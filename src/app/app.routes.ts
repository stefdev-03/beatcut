import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./features/import/import-page.component').then((m) => m.ImportPageComponent),
  },
  {
    path: 'library',
    loadComponent: () =>
      import('./features/library/library-page.component').then((m) => m.LibraryPageComponent),
  },
  {
    path: 'faq',
    loadComponent: () =>
      import('./features/faq/faq-page.component').then((m) => m.FaqPageComponent),
  },
  {
    path: 'map/:difficultyId',
    loadComponent: () =>
      import('./features/editor/editor-page.component').then((m) => m.EditorPageComponent),
  },
  { path: '**', redirectTo: '' },
];
