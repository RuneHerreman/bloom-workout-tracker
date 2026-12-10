import { createRoot } from 'react-dom/client'
import './assets/css/reset.css'
import './assets/css/screen.css'
import App from './App.tsx'
import PwaStatus from './components/general/PwaStatus.tsx'
import RouteError from './components/general/RouteError.tsx'
import { trackKeyboard } from './utils/keyboard.ts'
import { createBrowserRouter, RouterProvider } from "react-router-dom";

trackKeyboard();

const router = createBrowserRouter([{ path: "*", element: <App />, errorElement: <RouteError /> }]);

createRoot(document.getElementById('root')!).render(
  <>
    <RouterProvider router={router} />
    <PwaStatus />
  </>
)
