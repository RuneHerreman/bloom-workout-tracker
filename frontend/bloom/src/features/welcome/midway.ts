const KEY = "bloom.welcome";

/** Set while someone connects an app from the welcome screens: the app sends them to the profile, which passes them back. */
export const midway = {
    is: () => { try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; } },
    set: (on: boolean) => { try { if (on) sessionStorage.setItem(KEY, "1"); else sessionStorage.removeItem(KEY); } catch { /* private mode: they end up on their profile */ } },
};
