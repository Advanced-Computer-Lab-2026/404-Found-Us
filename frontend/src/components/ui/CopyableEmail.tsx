import { ActionIcon, CopyButton, Group, Text, Tooltip } from "@mantine/core";
import { IconCheck, IconCopy } from "@tabler/icons-react";

/**
 * An email with a button that copies it; `strong` matches bold values beside it.
 * The click stops at the button, so inside a clickable table row it copies
 * without also opening the row.
 */
export function CopyableEmail({
    email,
    label = "Copy email",
    strong = false,
    plain = false,
}: {
    email: string;
    label?: string;
    strong?: boolean;
    /** Body-size and semibold, like the label-over-value facts beside it. */
    plain?: boolean;
}) {
    return (
        // Inline start: tables centre flex rows in their cells by default.
        <Group gap={6} wrap="nowrap" miw={0} style={{ justifyContent: "flex-start" }}>
            <Text
                fz={strong ? "md" : "sm"}
                fw={strong ? 700 : plain ? 600 : undefined}
                c={strong || plain ? undefined : "dimmed"}
                lh={strong ? 1.4 : undefined}
                truncate
            >
                {email}
            </Text>
            <CopyButton value={email}>
                {({ copied, copy }) => (
                    <Tooltip label={copied ? "Copied" : "Copy email"}>
                        <ActionIcon
                            aria-label={label}
                            variant="subtle"
                            size="sm"
                            onClick={(event) => {
                                event.stopPropagation();
                                copy();
                            }}
                        >
                            {copied ? <IconCheck size={15} /> : <IconCopy size={15} />}
                        </ActionIcon>
                    </Tooltip>
                )}
            </CopyButton>
        </Group>
    );
}
