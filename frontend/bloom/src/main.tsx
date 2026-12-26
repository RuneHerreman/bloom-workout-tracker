import { createRoot } from 'react-dom/client'
import './assets/css/reset.css'
import './assets/css/screen.css'
import { loadLanguage } from './i18n/index.ts'
import { trackKeyboard } from './utils/keyboard.ts'
import { startDisplaySize } from './utils/displaySize.ts'
import { createBrowserRouter, RouterProvider } from "react-router-dom";

trackKeyboard();
startDisplaySize();

async function start() {
  // A translation that can't load leaves the app in English.
  await loadLanguage().catch(() => {});
  // Labels kept as constants are translated when their module runs, so no app code may load before the language.
  const { prefetchOpeningRoute } = await import('./routePrefetch.ts');
  // The opening page's code downloads alongside the session check instead of after it.
  prefetchOpeningRoute(window.location.pathname);
  const [{ default: App }, { default: PwaStatus }, { default: RouteError }] = await Promise.all([
    import('./App.tsx'), import('./components/general/PwaStatus.tsx'), import('./components/general/RouteError.tsx'),
  ]);
  const router = createBrowserRouter([{ path: "*", element: <App />, errorElement: <RouteError /> }]);
  createRoot(document.getElementById('root')!).render(
    <>
      <RouterProvider router={router} />
      <PwaStatus />
    </>
  );
}

void start();
