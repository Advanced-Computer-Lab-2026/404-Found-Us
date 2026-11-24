import { useRef } from "react";
import { Box, CloseButton, TextInput } from "@mantine/core";
import { IconCalendar } from "@tabler/icons-react";

/** An input shaped like the filter buttons (12px corners, same height), with dark placeholder text. */
const PILL_INPUT = {
    cursor: "pointer",
    borderRadius: "var(--mantine-radius-md)",
    borderColor: "var(--mantine-color-gray-3)",
    height: 36,
    minHeight: 36,
    paddingLeft: 16,
    "--input-placeholder-color": "var(--mantine-color-dark-8)",
} as React.CSSProperties;

function formatDay(value: string): string {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year!, month! - 1, day!).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

/**
 * A rounded date filter that looks like the filter buttons next to it
 * ("From: any date", or "From: 22 Nov 2026", with a clear button) instead of the browser's
 * "mm/dd/yyyy" box. Clicking it opens the browser's own calendar, so no date
 * library is needed. The value is a "YYYY-MM-DD" string, "" when empty.
 */
export function DateFilter({
    value,
    onChange,
    min,
    max,
    label,
}: {
    value: string;
    onChange: (value: string) => void;
    min?: string;
    max?: string;
    label: string;
}) {
    const picker = useRef<HTMLInputElement>(null);

    function open() {
        const input = picker.current;
        if (!input) return;
        if (typeof input.showPicker === "function") {
            try {
                input.showPicker();
                return;
            } catch {
                // Falls back to focusing the field below.
            }
        }
        input.focus();
        input.click();
    }

    // Positioned, so the browser opens its calendar right under this field.
    return (
        <Box pos="relative">
            <TextInput
                size="sm"
                radius="md"
                w={200}
                readOnly
                placeholder={`${label}: any date`}
                value={value ? `${label}: ${formatDay(value)}` : ""}
                onClick={open}
                onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        open();
                    }
                }}
                aria-label={label}
                rightSection={
                    value ? (
                        <CloseButton
                            size="sm"
                            variant="transparent"
                            aria-label={`Clear ${label}`}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => onChange("")}
                        />
                    ) : (
                        <IconCalendar size={16} />
                    )
                }
                rightSectionPointerEvents={value ? "all" : "none"}
                // Shaped like the rounded filter buttons beside it.
                // Set directly so it stays round, and as tall as the filter buttons,
                // on coordinator pages too (coordinator.css squares inputs at 10px).
                styles={{ input: PILL_INPUT }}
            />
            {/* The browser's calendar, kept out of sight; only its picker shows. */}
            <input
                ref={picker}
                type="date"
                tabIndex={-1}
                aria-hidden
                value={value}
                min={min}
                max={max}
                onChange={(event) => onChange(event.currentTarget.value)}
                style={{ position: "absolute", left: 0, bottom: 0, width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
            />
        </Box>
    );
}
