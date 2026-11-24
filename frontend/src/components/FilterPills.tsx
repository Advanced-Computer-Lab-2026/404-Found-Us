import { Button, Group } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";

/**
 * The rounded filter buttons used across the advising pages ("All (3)",
 * "Awaiting decision (1)", ...): the active one is tinted with a check.
 */
export function FilterPills<V extends string>({
    options,
    value,
    onChange,
}: {
    options: { value: V; label: string; count?: number }[];
    value: V;
    onChange: (value: V) => void;
}) {
    return (
        <Group gap={10}>
            {options.map((option) => {
                const active = option.value === value;
                return (
                    <Button
                        key={option.value}
                        variant={active ? "light" : "default"}
                        color="brand"
                        radius="md"
                        size="sm"
                        leftSection={active ? <IconCheck size={16} /> : undefined}
                        onClick={() => onChange(option.value)}
                        aria-pressed={active}
                        // Set directly so they keep the app's 12px corners on coordinator pages too,
                        // where coordinator.css squares every button off at 9px.
                        styles={{
                            root: {
                                fontWeight: 400,
                                borderRadius: "var(--mantine-radius-md)",
                                borderColor: active ? "transparent" : "var(--mantine-color-gray-3)",
                            },
                        }}
                    >
                        {option.count === undefined ? option.label : `${option.label} (${option.count})`}
                    </Button>
                );
            })}
        </Group>
    );
}
