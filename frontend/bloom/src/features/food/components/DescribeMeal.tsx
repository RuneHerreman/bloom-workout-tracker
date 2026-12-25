import { useState, type FormEvent, type ReactNode } from "react";
import { Search } from "../../../components/icons/index.tsx";
import Button from "../../../components/ui/Button.tsx";
import Textarea from "../../../components/ui/Textarea.tsx";
import ListCard, { ListCardItem } from "../../../components/ui/ListCard.tsx";
import InlineArrow from "../../../components/ui/InlineArrow.tsx";
import { FoodIcon } from "./FoodIcon.tsx";
import type { ParsedPartData } from "../types.ts";
import { describeAmount } from "../foodMath.ts";
import {t} from "../../../i18n/index.ts";

interface DescribeMealProps {
    /** The last description's parts, listed under the field. */
    parts: ParsedPartData[];
    onParse: (text: string) => Promise<void>;
    /** Looks a part with no match up in the search. */
    onSearch: (name: string) => void;
    /** Filled in to start with: what a search found nothing for. */
    initial?: string;
    /** The plate has food, so logging it is the main action. */
    plated: boolean;
    logButton: ReactNode;
}

/** What a matched part weighs out to; nothing when it became several foods. */
function amountOf(part: ParsedPartData): string | undefined {
    if (part.items.length === 1 && part.items[0].food) return describeAmount({ ...part.items[0], foodId: part.items[0].food.id });
    return part.generic.length > 0 ? describeAmount({ ...part.generic[0], foodId: "" }) : undefined;
}

/** An Open Food Facts product put on the plate because nothing generic matched: the person confirms it (#277). */
const isGuess = (part: ParsedPartData) => part.items.length === 0 && part.generic[0]?.food.source === "OpenFoodFacts";

/** Where a match came from, so a wrong one is easy to spot: your own food, a common food, or a product that is only a guess. */
function sourceOf(part: ParsedPartData): string {
    if (isGuess(part)) return t("A guess from Open Food Facts: check it");
    return part.items.length > 0 ? t("Your food") : t("A common food");
}

/** The "Describe" tab (#135): a typed line fills the plate, with what each part matched. */
function DescribeMeal({ parts, onParse, onSearch, initial = "", plated, logButton }: DescribeMealProps) {
    const [text, setText] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (!text.trim() || busy) return;
        setBusy(true);
        setError(null);
        try {
            await onParse(text.trim());
            setText("");
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't read that, try again."));
        }
        setBusy(false);
    }

    return (
        <div className="food-describe">
            <form className="food-describe" onSubmit={e => void submit(e)}>
                <Textarea value={text} rows={3} maxLength={500} enterKeyHint="done" autoFocus
                    aria-label={t("Describe what you ate")} placeholder={t("e.g. 200 g rice, a chicken breast and a banana")}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => {
                        if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                    }} />
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <div className="food-describe-actions">
                    <Button type="submit" variant={plated ? "secondary" : "primary"} busy={busy} disabled={!text.trim()}>{t("Add to plate")}</Button>
                    {logButton}
                </div>
            </form>
            {parts.length > 0 && (
                <ListCard flat label={t("On your plate")}>
                    {parts.map((part, i) => part.match === null ? (
                        <ListCardItem key={i} leading={<span className="food-pick-icon"><Search size={18} aria-hidden /></span>} onClick={() => onSearch(part.name)}>
                            <span className="food-pick-text">
                                <span className="food-pick-name">{t("Search “{text}”", { text: part.text })}</span>
                                <span className="food-muted food-pick-amount">{t("No match")}</span>
                            </span>
                        </ListCardItem>
                    ) : (
                        <ListCardItem key={i} leading={<span className="food-pick-icon"><FoodIcon name={part.match} /></span>}>
                            <span className="food-pick-text">
                                <span className="food-pick-name">{part.text}<InlineArrow />{part.match}</span>
                                <span className="food-muted food-pick-amount">{amountOf(part)}</span>
                                <span className="food-muted food-pick-amount">{sourceOf(part)}</span>
                            </span>
                        </ListCardItem>
                    ))}
                </ListCard>
            )}
        </div>
    );
}

export default DescribeMeal;
