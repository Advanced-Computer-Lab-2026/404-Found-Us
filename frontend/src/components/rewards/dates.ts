// Dates for <input type="datetime-local">, which works in local time without a zone.

/** ISO string → the "YYYY-MM-DDTHH:mm" a datetime-local input shows, in local time. */
export function toLocalInput(iso: string | null): string {
    if (!iso) return "";
    const date = new Date(iso);
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
        date.getHours(),
    )}:${pad(date.getMinutes())}`;
}

/** datetime-local value → ISO string, or null when empty. */
export function fromLocalInput(value: string): string | null {
    return value ? new Date(value).toISOString() : null;
}
