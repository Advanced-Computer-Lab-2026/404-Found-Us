import { useNavigate } from "react-router";
import { SegmentedControl } from "@mantine/core";

const TABS = [
    { value: "/graduation-plans", label: "My 8th-semester students" },
    { value: "/graduation-plans/submitted", label: "Submitted plans" },
];

/** Advisor-only switch between making plans and the plans they submitted (Req 110). */
export function GraduationPlanTabs({ active }: { active: string }) {
    const navigate = useNavigate();
    return (
        <SegmentedControl
            aria-label="Graduation plans"
            data={TABS}
            value={active}
            onChange={(path) => void navigate(path)}
            w="fit-content"
        />
    );
}
