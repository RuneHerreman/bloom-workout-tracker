/* eslint-disable react-refresh/only-export-components */
import { UserRound, Scale, Dumbbell, Link2, SlidersHorizontal } from "../../components/icons/index.tsx";
import {t} from "../../i18n/index.ts";

export const SECTIONS = [
    { id: "account" as const, label: t("Account"), icon: UserRound },
    { id: "body" as const, label: t("Body"), icon: Scale },
    { id: "training" as const, label: t("Training"), icon: Dumbbell },
    { id: "connections" as const, label: t("Connections"), icon: Link2 },
    { id: "preferences" as const, label: t("Preferences"), icon: SlidersHorizontal },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

/** The sections before they were merged, and where each lives now (old links and the OAuth redirects keep working). */
export const MOVED: Record<string, `${SectionId}${"#" | "/"}${string}` | SectionId> = {
    zones: "body#zones",
    apps: "connections",
    tokens: "connections#tokens",
    features: "preferences",
    feedback: "preferences",
    privacy: "preferences/privacy",
    data: "account#data",
};

export const sectionPath = (id: SectionId) => id === "account" ? "/profile" : `/profile/${id}`;
