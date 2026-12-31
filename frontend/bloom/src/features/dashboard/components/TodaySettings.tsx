import { useRef, useState } from "react";
import { SlidersHorizontal } from "../../../components/icons/index.tsx";
import AddChip from "../../../components/ui/AddChip.tsx";
import Button from "../../../components/ui/Button.tsx";
import ReorderList from "../../../components/ui/ReorderList.tsx";
import Segmented from "../../../components/general/Segmented.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { useToast } from "../../../context/ToastContext.tsx";
import type { DashboardRing, DashboardTodayStyle } from "../../settings/types.ts";
import { RINGS } from "../cards.ts";
import { t } from "../../../i18n/index.ts";

const STYLES = [{ value: "Rings", label: t("Rings") }, { value: "Bars", label: t("Bars") }] as const;
const labelOf = (ring: DashboardRing) => RINGS.find(r => r.key === ring)?.label ?? ring;

/** While editing the dashboard: the button on the Today card, with how it looks and which rings it has. Saves straight away. */
function TodaySettings() {
    const { preferences: { modules, dashboard }, update } = usePreferences();
    const { showToast } = useToast();
    const [open, setOpen] = useState(false);
    const button = useRef<HTMLSpanElement>(null);

    const save = (patch: { rings?: DashboardRing[]; todayStyle?: DashboardTodayStyle }) =>
        void update({ dashboard: patch }).catch(() => showToast({ message: t("Couldn't save that change. Try again.") }));
    const more = RINGS.filter(r => (!r.module || modules[r.module]) && !dashboard.rings.includes(r.key));

    return (
        <span ref={button} className="dash-edit-tools">
            <Button variant="soft" size="sm" iconOnly icon={<SlidersHorizontal aria-hidden />} label={t("Change the rings")} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} />
            {open && (
                <Sheet title={t("Today")} anchor={button} onClose={() => setOpen(false)}>
                    <div className="dash-rings">
                        <Segmented label={t("Today style")} options={STYLES} value={dashboard.todayStyle} fill onChange={v => save({ todayStyle: v as DashboardTodayStyle })} />
                        <ReorderList label={t("Rings, in order")} min={1}
                            items={dashboard.rings.map(r => ({ key: r, label: labelOf(r) }))}
                            onReorder={keys => save({ rings: keys as DashboardRing[] })}
                            onRemove={key => save({ rings: dashboard.rings.filter(r => r !== key) })} />
                        {more.length > 0 && (
                            <div className="dash-edit-chips" role="group" aria-label={t("Add a ring")}>
                                {more.map(r => <AddChip key={r.key} onClick={() => save({ rings: [...dashboard.rings, r.key] })}>{r.label}</AddChip>)}
                            </div>
                        )}
                    </div>
                </Sheet>
            )}
        </span>
    );
}

export default TodaySettings;
