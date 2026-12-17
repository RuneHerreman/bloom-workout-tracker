import { createRoot } from 'react-dom/client'
import './assets/css/reset.css'
import './assets/css/screen.css'
import App from './App.tsx'
import PwaStatus from './components/general/PwaStatus.tsx'
import RouteError from './components/general/RouteError.tsx'
import { loadLanguage } from './i18n/index.ts'
import { trackKeyboard } from './utils/keyboard.ts'
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { prefetchOpeningRoute } from './routePrefetch.ts'

trackKeyboard();
// The opening page's code downloads alongside the session check instead of after it.
prefetchOpeningRoute(window.location.pathname);

const router = createBrowserRouter([{ path: "*", element: <App />, errorElement: <RouteError /> }]);

// A translation that can't load leaves the app in English.
void loadLanguage().catch(() => {}).finally(() => createRoot(document.getElementById('root')!).render(
  <>
    <RouterProvider router={router} />
    <PwaStatus />
  </>
))
