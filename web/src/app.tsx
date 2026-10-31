import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { api } from './api';
import { AppShell } from './components/app-shell';
import { ItemDetailPage } from './pages/item-detail-page';
import { ItemsPage } from './pages/items-page';
import { NewItemPage } from './pages/new-item-page';

const store = configureStore({
  reducer: { [api.reducerPath]: api.reducer },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
});

export function App() {
  return <Provider store={store}><BrowserRouter><Routes>
    <Route element={<AppShell />}>
      <Route path="/" element={<Navigate to="/items" replace />} />
      <Route path="/items" element={<ItemsPage />} />
      <Route path="/items/new" element={<NewItemPage />} />
      <Route path="/items/:id" element={<ItemDetailPage />} />
      <Route path="*" element={<Navigate to="/items" replace />} />
    </Route>
  </Routes></BrowserRouter></Provider>;
}
