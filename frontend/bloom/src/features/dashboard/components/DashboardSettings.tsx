import { useState } from "react";
import { Pin, PinOff, Plus } from "../../../components/icons/index.tsx";
import Chip from "../../../components/ui/Chip.tsx";
import ReorderList from "../../../components/ui/ReorderList.tsx";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import Switch from "../../../components/ui/Switch.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import type { DashboardCard, DashboardRing, DashboardTodayStyle } from "../../settings/types.ts";
import { CARDS, RINGS, SECTIONS } from "../cards.ts";
import {t} from "../../../i18n/index.ts";

const STYLES = [{ value: "Rings", label: t("Rings") }, { value: "Bars", label: t("Bars") }] as const;

/**
 * The dashboard's own settings: how Today looks and which rings it has, then per section which cards show and
 * which are pinned to the top. Every change saves straight away (to your account, so phone and desktop match).
 */
function DashboardSettings({ onClose }: { onClose: () => void }) {
    const { preferences, update } = usePreferences();
    const { modules, dashboard } = preferences;
    const [error, setError] = useState<string | null>(null);

    const save = (patch: Partial<typeof dashboard>) => {
        setError(null);
        update({ dashboard: patch }).catch(() => setError(t("Couldn't save that change. Try again.")));
    };

    const toggleRing = (ring: DashboardRing) => {
        const on = dashboard.rings.includes(ring);
        if (on && dashboard.rings.length === 1) return;
        save({ rings: on ? dashboard.rings.filter(r => r !== ring) : [...dashboard.rings, ring] });
    };
    const setShown = (card: DashboardCard, shown: boolean) =>
        save({ hiddenCards: shown ? dashboard.hiddenCards.filter(c => c !== card) : [...dashboard.hiddenCards, card] });
    const togglePin = (card: DashboardCard) => {
        const pinned = dashboard.pinnedCards.includes(card);
        save({
            pinnedCards: pinned ? dashboard.pinnedCards.filter(c => c !== card) : [...dashboard.pinnedCards, card],
            // Pinning a hidden card shows it.
            ...(!pinned && dashboard.hiddenCards.includes(card) ? { hiddenCards: dashboard.hiddenCards.filter(c => c !== card) } : {}),
        });
    };

    const rings = RINGS.filter(r => !r.module || modules[r.module]);
    const labelOf = (ring: DashboardRing) => RINGS.find(r => r.key === ring)?.label ?? ring;

    return (
        <Overlay title={t("Dashboard")} subtitle={t("Saved to your account")} onClose={onClose} panelClassName="dash-settings">
            {error && <p className="dash-settings-error" role="alert">{error}</p>}

            <section className="dash-settings-group" aria-labelledby="dash-settings-today">
                <h3 id="dash-settings-today" className="dash-settings-title">{t("Today")}</h3>
                <Segmented label={t("Today style")} options={STYLES} value={dashboard.todayStyle} fill
                    onChange={v => save({ todayStyle: v as DashboardTodayStyle })} />
                <ReorderList label={t("Rings, in order")} min={1}
                    items={dashboard.rings.map(r => ({ key: r, label: labelOf(r) }))}
                    onReorder={keys => save({ rings: keys as DashboardRing[] })}
                    onRemove={key => toggleRing(key as DashboardRing)} />
                {rings.some(r => !dashboard.rings.includes(r.key)) && (
                    <div className="dash-ring-add" role="group" aria-label={t("Add a ring")}>
                        {rings.filter(r => !dashboard.rings.includes(r.key)).map(r => (
                            <Chip key={r.key} icon={<Plus size={14} aria-hidden />} onClick={() => toggleRing(r.key)}>{r.label}</Chip>
                        ))}
                    </div>
                )}
            </section>

            {SECTIONS.filter(s => !s.module || modules[s.module]).map(s => (
                <section key={s.key} className="dash-settings-group" aria-labelledby={`dash-settings-${s.key}`}>
                    <h3 id={`dash-settings-${s.key}`} className="dash-settings-title">{s.title}</h3>
                    <ul className="dash-settings-cards">
                        {CARDS.filter(c => c.section === s.key && (!c.module || modules[c.module])).map(c => {
                            const shown = !dashboard.hiddenCards.includes(c.key);
                            const pinned = dashboard.pinnedCards.includes(c.key);
                            const id = `dash-card-${c.key}`;
                            return (
                                <li key={c.key} className="dash-settings-card">
                                    <span className="dash-settings-card-text">
                                        <span id={id} className="dash-settings-card-label">{c.label}</span>
                                        <span className="dash-settings-card-hint">{c.hint}</span>
                                    </span>
                                    <button type="button" className="dash-pin" aria-pressed={pinned} onClick={() => togglePin(c.key)}
                                        aria-label={`${pinned ? "Unpin" : "Pin"} ${c.label}`} title={pinned ? t("Unpin from the top") : t("Pin to the top")}>
                                        {pinned ? <PinOff size={16} aria-hidden /> : <Pin size={16} aria-hidden />}
                                    </button>
                                    <Switch checked={shown} labelledBy={id} onChange={v => setShown(c.key, v)} />
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
        </Overlay>
    );
}

export default DashboardSettings;
