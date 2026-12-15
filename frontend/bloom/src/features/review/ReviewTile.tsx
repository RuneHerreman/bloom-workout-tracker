import type { ReactNode } from "react";
import ChangeArrow from "../../components/ui/ChangeArrow.tsx";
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
                {change !== undefined && <span className="review-change"><ChangeArrow change={change} />{Math.abs(change)}%</span>}
                {caption}
            </p>
        </Card>
    );
}

/** Four tiles of the same size while a review loads. */
export function ReviewTileSkeletons() {
    return (
        <div className="review-tiles">
            {[0, 1, 2, 3].map(i => (
                <Card key={i} className="review-tile">
                    <Skeleton width="6rem" height="0.6rem" />
                    <Skeleton width="4rem" height="1.6rem" />
                    <Skeleton width="8rem" height="0.6rem" />
                </Card>
            ))}
        </div>
    );
}

export default ReviewTile;
