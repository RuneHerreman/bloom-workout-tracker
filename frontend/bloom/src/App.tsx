import { lazy, Suspense } from "react";
import { Routes, Route, Outlet, Navigate, useLocation } from "react-router-dom";
import { routeLoaders } from "./routePrefetch.ts";
import { AuthProvider } from "./context/AuthContext.tsx";
import ProtectedRoute from "./components/ProtectedRoute.tsx";
import AppLayout from "./components/AppLayout.tsx";
import HomePage from "./features/home/HomePage.tsx";
import LoginPage from "./features/auth/LoginPage.tsx";
import ForgotPasswordPage from "./features/auth/ForgotPasswordPage.tsx";
import ResetPasswordPage from "./features/auth/ResetPasswordPage.tsx";
import UnsubscribePage from "./features/auth/UnsubscribePage.tsx";
import SignUpPage from "./features/auth/SignUpPage.tsx";
import PageLoader from "./components/general/PageLoader.tsx";
import NotFoundPage from "./components/general/NotFoundPage.tsx";
import { PreferencesProvider } from "./context/PreferencesContext.tsx";

const WelcomePage     = lazy(() => import("./features/welcome/WelcomePage.tsx"));
const DashboardPage   = lazy(routeLoaders["/dashboard"]);
const TemplatePage    = lazy(routeLoaders["/templates"]);
const ProgramsPage    = lazy(routeLoaders["/programs"]);
const RacesPage       = lazy(routeLoaders["/races"]);
const RacePage        = lazy(routeLoaders["/races/one"]);
const LogbookPage     = lazy(routeLoaders["/logbook"]);
const FoodPage        = lazy(routeLoaders["/food"]);
const ShoppingListPage = lazy(() => import("./features/food/ShoppingListPage.tsx"));
const EditorLink = lazy(() => import("./features/food/EditorLink.tsx"));
const CalculatorsPage = lazy(routeLoaders["/calculators"]);
const ProfilePage     = lazy(routeLoaders["/profile"]);
const InsightsPage    = lazy(routeLoaders["/insights"]);
const MetricRoute     = lazy(routeLoaders["/insights/metric"]);
const ReviewPage      = lazy(routeLoaders["/review"]);
const YearInReviewPage = lazy(routeLoaders["/year"]);
const LeaderboardPage = lazy(routeLoaders["/review/leaderboard"]);
const ImportDocsPage  = lazy(routeLoaders["/docs/import"]);
const ApiDocsPage     = lazy(routeLoaders["/docs/api"]);
const MethodsPage     = lazy(routeLoaders["/methods"]);
const ImportPage      = lazy(routeLoaders["/import"]);
const ActivityInboxPage = lazy(routeLoaders["/logbook/inbox"]);
const ActivityPage    = lazy(routeLoaders["/activities"]);
const CompareActivityPage = lazy(() => import("./features/activity/CompareActivityPage.tsx"));
const RouteExplorerPage = lazy(routeLoaders["/insights/routes"]);
// The component gallery exists in dev builds only: the condition is a build-time constant, so production drops the chunk.
const UiGalleryPage = import.meta.env.DEV ? lazy(() => import("./features/dev/UiGalleryPage.tsx")) : null;

function ProtectedLayout() {
    const { pathname } = useLocation();
    // /logbook and /logbook/:id are one page: remounting it would drop what it knows, like which sessions just synced.
    const page = /^\/logbook(?!\/inbox)/.test(pathname) ? "/logbook" : pathname;
    return (
        <ProtectedRoute>
            <PreferencesProvider>
            <AppLayout>
                {/* Keyed per page: a new boundary shows its fallback right away instead of
                    the router transition holding the previous page (and nav highlight). */}
                <Suspense key={page} fallback={<PageLoader />}>
                    <Outlet />
                </Suspense>
            </AppLayout>
            </PreferencesProvider>
        </ProtectedRoute>
    );
}

/** An address that moved: bookmarks keep working, with what was behind the "?". */
function MovedTo({ path }: { path: string }) {
    return <Navigate to={{ pathname: path, search: useLocation().search }} replace />;
}

function App() {
    return (
        <AuthProvider>
            <Routes>
                <Route path="/" element={<HomePage/>}/>
                <Route path="/login" element={<LoginPage/>}/>
                <Route path="/signup" element={<SignUpPage/>}/>
                <Route path="/forgot-password" element={<ForgotPasswordPage/>}/>
                <Route path="/reset-password" element={<ResetPasswordPage/>}/>
                <Route path="/unsubscribe" element={<UnsubscribePage/>}/>
                <Route path="/welcome" element={<ProtectedRoute><PreferencesProvider><Suspense fallback={<PageLoader fullscreen />}><WelcomePage/></Suspense></PreferencesProvider></ProtectedRoute>}/>
                <Route element={<ProtectedLayout />}>
                    <Route path="/dashboard" element={<DashboardPage/>}/>
                    <Route path="/templates" element={<TemplatePage/>}/>
                    <Route path="/programs" element={<ProgramsPage/>}/>
                    <Route path="/races" element={<RacesPage/>}/>
                    <Route path="/races/:id" element={<RacePage/>}/>
                    <Route path="/logbook/inbox" element={<ActivityInboxPage/>}/>
                    <Route path="/logbook/:id?" element={<LogbookPage/>}/>
                    <Route path="/food" element={<FoodPage/>}/>
                    <Route path="/food/shopping" element={<ShoppingListPage/>}/>
                    <Route path="/food/:kind/:id" element={<EditorLink/>}/>
                    <Route path="/calculators/:tab?" element={<CalculatorsPage/>}/>
                    <Route path="/tools/one-rep-max" element={<MovedTo path="/calculators/1rm"/>}/>
                    <Route path="/tools/cardio-fuel" element={<MovedTo path="/calculators/fuel"/>}/>
                    <Route path="/tools/macro-calculator" element={<MovedTo path="/calculators/macros"/>}/>
                    <Route path="/profile/:section?/:subject?" element={<ProfilePage/>}/>
                    <Route path="/insights" element={<InsightsPage/>}/>
                    <Route path="/insights/routes" element={<RouteExplorerPage/>}/>
                    <Route path="/insights/:metric/:id?" element={<MetricRoute/>}/>
                    <Route path="/review" element={<Navigate to="/review/week" replace/>}/>
                    <Route path="/review/week/:week?" element={<ReviewPage/>}/>
                    <Route path="/review/leaderboard" element={<LeaderboardPage/>}/>
                    <Route path="/year/:year" element={<YearInReviewPage/>}/>
                    <Route path="/goals" element={<Navigate to="/insights" replace/>}/>
                    <Route path="/leaderboard" element={<Navigate to="/review/leaderboard" replace/>}/>
                    <Route path="/docs/import" element={<ImportDocsPage/>}/>
                    <Route path="/docs/api" element={<ApiDocsPage/>}/>
                    <Route path="/methods" element={<MethodsPage/>}/>
                    <Route path="/import" element={<ImportPage/>}/>
                    <Route path="/activities/:id" element={<ActivityPage/>}/>
                    <Route path="/activities/:id/compare" element={<CompareActivityPage/>}/>
                    {UiGalleryPage && <Route path="/dev/ui" element={<UiGalleryPage/>}/>}
                    <Route path="*" element={<NotFoundPage/>}/>
                </Route>
            </Routes>
        </AuthProvider>
    );
}

export default App;
