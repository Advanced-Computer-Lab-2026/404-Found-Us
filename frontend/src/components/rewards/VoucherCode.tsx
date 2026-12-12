import { ActionIcon, CopyButton, Group, Paper, Text, Tooltip } from "@mantine/core";
import { IconCheck, IconCopy } from "@tabler/icons-react";

function CopyCode({ code, large = false }: { code: string; large?: boolean }) {
    return (
        <CopyButton value={code}>
            {({ copied, copy }) => (
                <Tooltip label={copied ? "Copied" : "Copy code"}>
                    <ActionIcon
                        variant={large ? "light" : "subtle"}
                        size={large ? "lg" : "md"}
                        color={copied ? "green" : undefined}
                        aria-label="Copy code"
                        onClick={copy}
                    >
                        {copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
                    </ActionIcon>
                </Tooltip>
            )}
        </CopyButton>
    );
}

/**
 * A redeemed voucher code in monospace, with a copy button. `inline` is for a
 * table cell: just the code and the button, no box around them.
 */
export function VoucherCode({
    code,
    large = false,
    inline = false,
}: {
    code: string;
    large?: boolean;
    inline?: boolean;
}) {
    if (inline) {
        return (
            <Group gap={4} wrap="nowrap">
                <Text ff="monospace" fw={700} fz="sm">
                    {code}
                </Text>
                <CopyCode code={code} />
            </Group>
        );
    }
    return (
        <Paper
            withBorder
            radius="md"
            px="md"
            py={large ? "md" : 6}
            style={{ borderStyle: "dashed" }}
        >
            <Group justify="space-between" wrap="nowrap" gap="sm">
                <Text
                    ff="monospace"
                    fw={700}
                    fz={large ? 22 : "sm"}
                    lts={large ? 1 : undefined}
                    style={{ wordBreak: "break-all" }}
                >
                    {code}
                </Text>
                <CopyCode code={code} large={large} />
            </Group>
        </Paper>
    );
}
