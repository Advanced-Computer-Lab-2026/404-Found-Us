import { useEffect, useState } from "react";
import { lookupAdvisor, type AdvisorLookup } from "../api/advisorManagement.ts";

const ADVISOR_EMAIL = /^[^@\s]+@guc\.edu\.eg$/i;

interface LookupState {
    email: string;
    advisor: AdvisorLookup | null;
    error: string | null;
}

export function useAdvisorLookup(email: string, enabled: boolean) {
    const typed = email.trim().toLowerCase();
    const valid = ADVISOR_EMAIL.test(typed);
    const [state, setState] = useState<LookupState | null>(null);

    useEffect(() => {
        if (!enabled || !valid) {
            return;
        }

        let cancelled = false;

        const timer = window.setTimeout(async () => {
            try {
                const advisor = await lookupAdvisor(typed);
                if (!cancelled) {
                    setState({ email: typed, advisor, error: null });
                }
            } catch (err) {
                if (!cancelled) {
                    setState({
                        email: typed,
                        advisor: null,
                        error: err instanceof Error ? err.message : "Lookup failed",
                    });
                }
            }
        }, 300);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [typed, valid, enabled]);

    const current = valid && state?.email === typed ? state : null;

    return {
        typed,
        valid,
        checking: enabled && valid && current === null,
        advisor: current?.advisor ?? null,
        error: current?.error ?? null,
        // After an add or remove, show the advisor's new status
        markStatus: (inAdvisingSystem: boolean) =>
            setState((prev) =>
                prev && prev.advisor
                    ? { ...prev, advisor: { ...prev.advisor, inAdvisingSystem } }
                    : prev,
            ),
        reset: () => setState(null),
    };
}
