import { Badge, type BadgeProps } from "@mantine/core";
import { statusColor } from "../../utils/status.ts";

function sentenceStart(text: string): string {
    return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/**
 * A status, in the one colour that status has everywhere. Pass `label` when the
 * text shown is not the status itself.
 */
export function StatusBadge({
    status,
    label,
    ...props
}: { status: string | null | undefined; label?: string } & Omit<
    BadgeProps,
    "color" | "children" | "variant"
>) {
    if (!status) return null;
    return (
        <Badge variant="light" color={statusColor(status)} {...props}>
            {label ?? sentenceStart(status)}
        </Badge>
    );
}
