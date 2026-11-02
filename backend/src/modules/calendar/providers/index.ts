import { googleCalendarProvider } from "./google.js";
import type { CalendarProvider } from "./types.js";

/** Register new providers here. Their routes and UI card appear automatically. */
const PROVIDERS: readonly CalendarProvider[] = [googleCalendarProvider];

/** Shown in the UI as coming soon, so students can see what is planned. */
export const PLANNED_PROVIDERS = [{ id: "microsoft", label: "Microsoft Outlook Calendar" }];

export function listProviders(): readonly CalendarProvider[] {
    return PROVIDERS;
}

export function findProvider(id: string): CalendarProvider | undefined {
    return PROVIDERS.find((provider) => provider.id === id);
}
