import { ActionIcon, CopyButton, Group, Paper, Text, Tooltip } from "@mantine/core";
import { IconCheck, IconCopy } from "@tabler/icons-react";

/** A redeemed voucher code in monospace, with a copy button. */
export function VoucherCode({ code, large = false }: { code: string; large?: boolean }) {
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
            </Group>
        </Paper>
    );
}
