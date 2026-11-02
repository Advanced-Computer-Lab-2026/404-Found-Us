import { googleCalendarProvider } from "./google.js";
import type { CalendarProvider } from "./types.js";

const PROVIDERS: readonly CalendarProvider[] = [googleCalendarProvider];

export function listProviders(): readonly CalendarProvider[] {
    return PROVIDERS;
}

export function findProvider(id: string): CalendarProvider | undefined {
    return PROVIDERS.find((provider) => provider.id === id);
}
