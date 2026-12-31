import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
    DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragMoveEvent,
} from "@dnd-kit/core";
import { Pin, PinOff, X } from "../../../components/icons/index.tsx";
import AddChip from "../../../components/ui/AddChip.tsx";
import Button from "../../../components/ui/Button.tsx";
import { useSlide } from "../../../hooks/useSlide.ts";
import { t } from "../../../i18n/index.ts";
import type { DashboardCard } from "../../settings/types.ts";
import { hideCard, moveCard, orderedCards, showCard, togglePin, type DropTarget, type Layout } from "../arrange.ts";
import { CARD_BY_KEY, type SectionDef } from "../cards.ts";
import DashSection from "./DashSection.tsx";

interface DashboardEditorProps {
    layout: Layout;
    onChange: (next: Layout) => void;
    sections: SectionDef[];
    /** Whether a card has anything to show, hidden or not. */
    available: (card: DashboardCard) => boolean;
    renderCard: (card: DashboardCard) => ReactNode;
}

/** How far the pointer goes before the cards make room again: they move under it when they do, and would keep swapping. */
const SETTLE_PX = 8;

/**
 * What's under the pointer now: a card, else its section. Measured on the spot, as the cards move while you drag, and where
 * a card is going (its offset), not where its slide has got to, or the ones passing by would count as well.
 */
const underPointer: CollisionDetection = ({ active, droppableContainers, pointerCoordinates: at }) => {
    if (!at) return [];
    const hit = droppableContainers.filter(({ node }) => {
        const el = node.current, origin = el?.offsetParent?.getBoundingClientRect();
        if (!el || !origin) return false;
        const x = at.x - origin.left - el.offsetLeft, y = at.y - origin.top - el.offsetTop;
        return x >= 0 && x <= el.offsetWidth && y >= 0 && y <= el.offsetHeight;
    }).map(c => c.id);
    const isArea = (id: string | number) => id === "pinned" || String(id).startsWith("section:");
    const over = hit.find(id => !isArea(id)) ?? hit[0];
    return over == null || over === active.id ? [] : [{ id: over }];
};

/** The page scrolls along only close to its edges, and calmly: a card near the bottom isn't a reason to run off. */
const SCROLL = { threshold: { x: 0, y: 0.1 }, acceleration: 5 };

const silent = { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined };

/** Editing the dashboard on the dashboard: drag a card (or move it with the arrow keys), pin it to the top, hide it, bring it back. */
function DashboardEditor({ layout, onChange, sections, available, renderCard }: DashboardEditorProps) {
    const help = useId();
    const root = useRef<HTMLDivElement>(null);
    const [dragged, setDragged] = useState<DashboardCard | null>(null);
    // Where the cards would end up if you let go now.
    const [preview, setPreview] = useState<Layout | null>(null);
    const last = useRef<{ over: DropTarget | null; x: number; y: number }>({ over: null, x: 0, y: 0 });
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        // Held for a moment first, so a swipe still scrolls the page.
        useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    );
    useSlide(root);

    const shown = preview ?? layout;
    const on = (c: DashboardCard) => available(c) && !shown.hiddenCards.includes(c);
    const pinned = shown.pinnedCards.filter(on);
    const order = orderedCards(shown.cardOrder).filter(available);

    const onDragMove = ({ active, collisions, delta }: DragMoveEvent) => {
        const over = (collisions?.[0]?.id ?? null) as DropTarget | null;
        if (!over) { last.current.over = null; return; }
        if (over === last.current.over || Math.hypot(delta.x - last.current.x, delta.y - last.current.y) < SETTLE_PX) return;
        last.current = { over, x: delta.x, y: delta.y };
        setPreview(p => moveCard(p ?? layout, active.id as DashboardCard, over));
    };
    const stop = () => { setDragged(null); setPreview(null); };
    const drop = () => {
        if (preview && preview !== layout) onChange(preview);
        stop();
    };

    /** After a change by button or key the card is somewhere else: the focus goes with it, or to the page when it's gone. */
    const changeAnd = (next: Layout, focus?: string) => {
        onChange(next);
        requestAnimationFrame(() => ((focus && root.current?.querySelector<HTMLElement>(focus)) || root.current)?.focus({ preventScroll: !focus }));
    };
    const onKey = (card: DashboardCard, among: DashboardCard[]) => (e: KeyboardEvent) => {
        const by = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
        const to = among[among.indexOf(card) + by];
        if (!by || !to) return;
        e.preventDefault();
        changeAnd(moveCard(layout, card, to), `[data-slide="${card}"] .dash-edit-grab`);
    };

    const cell = (card: DashboardCard, i: number, among: DashboardCard[]) => {
        const { label } = CARD_BY_KEY[card], isPinned = pinned.includes(card);
        return (
            <EditCell key={card} card={card} help={help} onKeyDown={onKey(card, among)}
                name={t("Move {value}, {value2} of {count}", { value: label, value2: i + 1, count: among.length })}
                tools={<>
                    <Button variant="soft" size="sm" iconOnly className={`dash-edit-pin${isPinned ? " on" : ""}`} icon={isPinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                        label={isPinned ? t("Unpin {value}", { value: label }) : t("Pin {value} to the top", { value: label })}
                        onClick={() => changeAnd(togglePin(layout, card), `[data-slide="${card}"] .dash-edit-pin`)} />
                    <Button variant="soft" size="sm" iconOnly icon={<X aria-hidden />} label={t("Hide {value}", { value: label })} onClick={() => changeAnd(hideCard(layout, card))} />
                </>}>
                {renderCard(card)}
            </EditCell>
        );
    };

    return (
        <DndContext sensors={sensors} collisionDetection={underPointer} autoScroll={SCROLL} accessibility={{ announcements: silent }}
            onDragStart={e => { last.current = { over: null, x: 0, y: 0 }; setDragged(e.active.id as DashboardCard); }}
            onDragMove={onDragMove} onDragEnd={drop} onDragCancel={stop}>
            <div ref={root} className="dash-edit" tabIndex={-1}>
                <EditArea area="pinned" title={t("Pinned")}>
                    {pinned.map(cell)}
                    <p className="dash-edit-drop">{t("Drag a card here to pin it")}</p>
                </EditArea>
                {sections.map(s => {
                    const all = order.filter(c => CARD_BY_KEY[c].section === s.key);
                    const hidden = all.filter(c => shown.hiddenCards.includes(c));
                    return all.length > 0 && (
                        <EditArea key={s.key} area={`section:${s.key}`} title={s.title} footer={hidden.length > 0 && (
                            <div className="dash-edit-chips" role="group" aria-label={t("Hidden cards")}>
                                {hidden.map(c => <AddChip key={c} onClick={() => changeAnd(showCard(layout, c), `[data-slide="${c}"] .dash-edit-grab`)}>{CARD_BY_KEY[c].label}</AddChip>)}
                            </div>
                        )}>
                            {all.filter(c => on(c) && !pinned.includes(c)).map(cell)}
                        </EditArea>
                    );
                })}
            </div>
            <span id={help} hidden>{t("Drag, or use the arrow keys")}</span>
            <DragOverlay>
                {dragged && <div className="ui-tile-grid dash-edit-lifted"><div className="ui-tile-cell">{renderCard(dragged)}</div></div>}
            </DragOverlay>
        </DndContext>
    );
}

function EditArea({ area, title, footer, children }: { area: DropTarget; title: string; footer?: ReactNode; children: ReactNode }) {
    const { setNodeRef } = useDroppable({ id: area });
    return <DashSection ref={setNodeRef} id={`dash-${area.replace("section:", "")}`} title={title} footer={footer}>{children}</DashSection>;
}

/** A card you can pick up anywhere: what's on it doesn't react, a button over it takes the pointer and the arrow keys. */
function EditCell({ card, name, help, tools, onKeyDown, children }: { card: DashboardCard; name: string; help: string; tools: ReactNode; onKeyDown: (e: KeyboardEvent) => void; children: ReactNode }) {
    const { setNodeRef: dragRef, listeners, isDragging } = useDraggable({ id: card });
    const { setNodeRef: dropRef } = useDroppable({ id: card });
    return (
        <div ref={el => { dragRef(el); dropRef(el); }} data-slide={card} className={`ui-tile-cell ui-tile-cell-${CARD_BY_KEY[card].size} dash-edit-cell${isDragging ? " dragging" : ""}`}>
            <div className="ui-tile-cell" inert>{children}</div>
            <button type="button" className="dash-edit-grab" aria-label={name} aria-describedby={help} {...listeners} onKeyDown={onKeyDown} />
            <span className="dash-edit-tools">{tools}</span>
        </div>
    );
}

export default DashboardEditor;
