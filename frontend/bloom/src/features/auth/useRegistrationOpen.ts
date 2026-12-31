import { useEffect, useState } from "react";
import { canRegister } from "./api.ts";

/** False once the server says sign-up is closed. Can't tell? Then it counts as open: signing up says what's wrong. */
export function useRegistrationOpen(): boolean {
    const [open, setOpen] = useState(true);
    useEffect(() => {
        canRegister().then(setOpen, () => {});
    }, []);
    return open;
}
