import { Input } from "@mantine/core";

/** Today as "YYYY-MM-DD" in local time, for a time typed before any date. */
function today(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * A date and a time side by side in one box, like datetime-local, but the
 * calendar button opens only the calendar: the time is typed, with no popup.
 *
 * `value` is "YYYY-MM-DDTHH:mm" (or "" for none), the same as datetime-local,
 * so fromLocalInput / toLocalInput still apply.
 *
 * The box is our own div (rewards.css), not Mantine's Input: Mantine greys the
 * whole box when any input inside is disabled and lays it out as a block,
 * which pushed the time under the date.
 */
export function DateTimeField({
    label,
    value,
    onChange,
    defaultTime = "00:00",
    error,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    /** Used when a date is picked before any time is typed. */
    defaultTime?: string;
    /** Shown in red under the field, which gets a red border. */
    error?: string | null;
}) {
    const [date = "", time = ""] = value ? value.split("T") : [];

    return (
        <Input.Wrapper label={label} error={error || undefined}>
            <div className="reward-datetime" data-error={error ? true : undefined}>
                <input
                    type="date"
                    aria-label={`${label} date`}
                    value={date}
                    onChange={(event) => {
                        const next = event.currentTarget.value;
                        onChange(next ? `${next}T${time || defaultTime}` : "");
                    }}
                />
                <input
                    type="time"
                    aria-label={`${label} time`}
                    value={time}
                    onChange={(event) => {
                        const next = event.currentTarget.value;
                        // A time typed first is for today until a date is chosen.
                        onChange(`${date || today()}T${next || defaultTime}`);
                    }}
                />
            </div>
        </Input.Wrapper>
    );
}
