import Skeleton from "../general/Skeleton.tsx";
import Card from "./Card.tsx";
import CardHeader from "./CardHeader.tsx";

/** A card on its way: its real title, and one grey block as high as what comes. */
function LoadingCard({ title, subtitle, height, className }: { title: string; subtitle?: string; height: string; className?: string }) {
    return (
        <Card as="section" aria-busy="true" className={className}>
            <CardHeader title={title} subtitle={subtitle} />
            <Skeleton height={height} radius="var(--radius-md)" />
        </Card>
    );
}

export default LoadingCard;
