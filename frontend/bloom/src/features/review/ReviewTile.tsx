import type { ReactNode } from "react";
import Change from "../../components/ui/Change.tsx";
import Card from "../../components/ui/Card.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";

interface TileProps {
    label: string;
    value: string;
    unit?: string;
    change?: number;
    caption?: ReactNode;
    children?: ReactNode;
}

/** One headline number with how it moved against the period before (weekly and yearly review). */
function ReviewTile({ label, value, unit, change, caption, children }: TileProps) {
    return (
        <Card className="review-tile">
            <span className="review-tile-label">{label}</span>
            <div className="review-tile-value">{value}{unit && <span className="review-tile-unit">{unit}</span>}</div>
            {children}
            <p className="review-tile-caption">
                {change !== undefined && <Change percent={change} />}
                {caption}
            </p>
        </Card>
    );
}

/** The tiles while a review loads: their label and one block. `null`: which tile comes here isn't known yet. */
export function ReviewTileSkeletons({ labels }: { labels: (string | null)[] }) {
    return (
        <div className="review-tiles">
            {labels.map((label, i) => (
                <Card key={i} className="review-tile" aria-busy="true">
                    <span className="review-tile-label">{label ?? "\u00a0"}</span>
                    <Skeleton height="var(--tile-bones)" />
                </Card>
            ))}
        </div>
    );
}

export default ReviewTile;
