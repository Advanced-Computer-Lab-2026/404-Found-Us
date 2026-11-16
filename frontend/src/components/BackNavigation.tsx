import { PageBack } from "./ui/index.tsx";

interface BackNavigationProps {
    label?: string;
    to?: string;
}

/** Legacy wrapper; renders the shared quiet back link. */
export function BackNavigation({ label = "Back", to = "/profile" }: BackNavigationProps) {
    return <PageBack to={to} label={label} />;
}
