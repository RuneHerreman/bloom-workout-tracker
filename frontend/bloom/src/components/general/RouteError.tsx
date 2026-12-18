import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import { RefreshCw, TriangleAlert } from "../icons/index.tsx";
import {t} from "../../i18n/index.ts";

/** A page that failed to download: almost always a new version of Bloom went live while this tab was open. */
function isStaleBuild(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error ?? "");
    return /dynamically imported module|Importing a module script failed|error loading dynamically imported|ChunkLoadError/i.test(message);
}

/**
 * What the router shows when a page crashes, in place of React Router's developer screen: what happened in plain words,
 * a way out (reload, or back to the dashboard), and the technical details folded away for a bug report.
 */
function RouteError() {
    const error = useRouteError();
    const stale = isStaleBuild(error);
    const notFound = isRouteErrorResponse(error) && error.status === 404;
    const details = isRouteErrorResponse(error)
        ? `${error.status} ${error.statusText}`
        : error instanceof Error ? `${error.name}: ${error.message}${error.stack ? `\n\n${error.stack}` : ""}` : String(error);

    const title = stale ? t("Bloom was updated") : notFound ? t("This page doesn't exist") : t("Something went wrong");
    const text = stale
        ? t("A new version went live while this tab was open. Reload to get it; nothing you logged is lost.")
        : notFound
            ? t("The link may be old, or the page moved.")
            : t("This page crashed. Your data is safe: what you saved is on the server, and logs waiting to sync stay on this device.");

    return (
        <main className="route-error" role="alert">
            <div className="route-error-card">
                <TriangleAlert size={32} aria-hidden className="route-error-icon" />
                <h1 className="route-error-title">{title}</h1>
                <p className="route-error-text">{text}</p>
                <div className="route-error-actions">
                    {!notFound && (
                        <button type="button" className="button-component green" onClick={() => window.location.reload()}>
                            <RefreshCw size={16} aria-hidden />{" "}{t("Reload")}
                        </button>
                    )}
                    {/* A plain link, not the router's: after a crash a full page load is the clean start. */}
                    <a href="/dashboard" className="button-component white">{t("Go to the dashboard")}</a>
                </div>
                {!stale && !notFound && (
                    <details className="route-error-details">
                        <summary>{t("Technical details")}</summary>
                        <pre tabIndex={0} role="region" aria-label={t("Error details")}>{details}</pre>
                    </details>
                )}
            </div>
        </main>
    );
}

export default RouteError;
