import { useRef, type ReactNode, type Ref } from "react";
import { SlidersHorizontal } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import type { InboxMode } from "../google-health/api.ts";
import { t } from "../../i18n/index.ts";

/** What a connected app's row says: what happens to the workouts it reports. */
const DOES: Record<InboxMode, string> = {
    Inbox: t("Asks before logging"),
    Auto: t("Logs automatically"),
    Off: t("Doesn't fetch workouts"),
};

interface AppRowProps {
    name: string;
    logo: ReactNode;
    connected: boolean;
    /** What it brings, for an app that isn't connected yet. */
    brings: string;
    mode: InboxMode;
    /** Its access was refused: nothing comes in until it's connected again. Or what no longer works, when the rest does. */
    lost?: boolean | string;
    onConnect: () => void;
    connectRef?: Ref<HTMLButtonElement>;
    /** Another way to connect, beside the button. */
    otherWay?: ReactNode;
    open: boolean;
    onOpen: (open: boolean) => void;
    /** Everything there is to set or do for it, in the popup. */
    children: ReactNode;
}

/** One connected app: what it does in a line, and the rest behind one button. */
function AppRow({ name, logo, connected, brings, mode, lost, onConnect, connectRef, otherWay, open, onOpen, children }: AppRowProps) {
    const button = useRef<HTMLButtonElement>(null);
    return (
        <>
            <SettingRow icon={logo} label={name}
                hint={!connected ? brings : lost ? <span className="app-lost">{lost === true ? t("No longer syncing") : lost}</span> : DOES[mode]}
                control={!connected ? <>{otherWay}<Button ref={connectRef} size="sm" onClick={onConnect}>{t("Connect")}</Button></> : <>
                    {lost && <Button ref={connectRef} size="sm" variant="primary" onClick={onConnect}>{t("Reconnect")}</Button>}
                    <Button ref={button} size="sm" variant="ghost" iconOnly label={t("{name} settings", { name })} icon={<SlidersHorizontal aria-hidden />}
                        aria-expanded={open} onClick={() => onOpen(!open)} />
                </>} />
            {open && connected && <Sheet title={name} anchor={button} width={22} onClose={() => onOpen(false)}>{children}</Sheet>}
        </>
    );
}

export default AppRow;
