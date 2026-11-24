/*
 * The pages visited in this browser tab, by their place in its history, so that
 * Back can name the page it returns to and skip the ones that make no sense to
 * return to. Kept for the tab's lifetime, so a reload does not lose it.
 */
interface Visit {
    name: string;
    path: string;
    /** A form that was completed: going back to it would offer it again. */
    finished?: boolean;
    /** Where the user signed in: Back never goes further than this. */
    start?: boolean;
}

type Visits = Record<number, Visit>;

const STORAGE_KEY = "page-history";

function read(): Visits {
    try {
        return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "{}") as Visits;
    } catch {
        return {};
    }
}

function write(visits: Visits) {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(visits));
    } catch {
        // Back still works without it; it only loses the page names.
    }
}

/** This page's place in the tab's history; the router keeps it. 0 is the first. */
function position(): number {
    const state = window.history.state as { idx?: number } | null;
    return state?.idx ?? 0;
}

export function recordVisit(name: string, path: string) {
    const here = position();
    const visits = read();
    // Pages after this one belong to a path that was left by going back.
    for (const key of Object.keys(visits)) {
        if (Number(key) > here) delete visits[Number(key)];
    }
    visits[here] = { name, path, start: visits[here]?.start };
    write(visits);
}

/** Forgets the pages of whoever used this tab before signing in here. */
export function startVisits() {
    write({
        [position()]: { name: "", path: window.location.pathname, finished: true, start: true },
    });
}

/**
 * The form on this page was completed, and so were the steps before it that
 * start with `prefix`. Call just before leaving for the result.
 */
export function finishForm(prefix: string) {
    const visits = read();
    for (let index = position(); visits[index]?.path.startsWith(prefix); index -= 1) {
        visits[index].finished = true;
    }
    write(visits);
}

/** How far back the previous page is and what it is called, or null when there is none. */
export function previousPage(currentPath: string): { steps: number; name: string | null } | null {
    const here = position();
    const visits = read();
    for (let index = here - 1; index >= 0 && !visits[index + 1]?.start; index -= 1) {
        const visit = visits[index];
        if (!visit) return { steps: here - index, name: null };
        if (!visit.finished && visit.path !== currentPath) {
            return { steps: here - index, name: visit.name };
        }
    }
    return null;
}
