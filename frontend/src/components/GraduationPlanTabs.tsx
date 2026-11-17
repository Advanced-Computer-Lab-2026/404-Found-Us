import { useNavigate } from "react-router";
import { Button, Group } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";

const TABS = [
    { path: "/graduation-plans", label: "My 8th-semester students" },
    { path: "/graduation-plans/submitted", label: "Submitted plans" },
] as const;

/** Advisor-only switch between making plans and the plans they submitted (Req 110). */
export function GraduationPlanTabs({ active }: { active: (typeof TABS)[number]["path"] }) {
    const navigate = useNavigate();
    return (
        <Group gap={10}>
            {TABS.map((tab) => {
                const isActive = tab.path === active;
                return (
                    <Button
                        key={tab.path}
                        variant={isActive ? "light" : "default"}
                        color="brand"
                        radius="xl"
                        size="sm"
                        leftSection={isActive ? <IconCheck size={16} /> : undefined}
                        onClick={() => navigate(tab.path)}
                        styles={{
                            root: {
                                fontWeight: 400,
                                borderColor: isActive ? "transparent" : "var(--mantine-color-gray-3)",
                            },
                        }}
                    >
                        {tab.label}
                    </Button>
                );
            })}
        </Group>
    );
}
