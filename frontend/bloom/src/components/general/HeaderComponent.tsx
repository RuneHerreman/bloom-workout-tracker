import type { ReactNode } from "react";
import PageHeader, { type PageHeaderProps } from "../ui/PageHeader.tsx";

/** The page header every page uses today: `ui/PageHeader` with `action` for its `actions`. */
function HeaderComponent({ action, ...rest }: Omit<PageHeaderProps, "actions"> & { action?: ReactNode }) {
    return <PageHeader {...rest} actions={action} />;
}

export default HeaderComponent;
