import { IconCheck } from "@tabler/icons-react";
import { useLocation, useNavigate } from "react-router";

type Step = { label: string; path: string };

function advisingScheduleSteps(pathname: string): Step[] | null {
    const match = pathname.match(/^\/advising-students\/([^/]+)\/advising-schedule\/(courses|slots|review)$/);
    if (!match) return null;
    const base = `/advising-students/${match[1]}/advising-schedule`;
    return [{ label: "Select courses", path: `${base}/courses` }, { label: "Assign slots", path: `${base}/slots` }, { label: "Review schedule", path: `${base}/review` }];
}

export function RouteWorkflowRibbon() {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const steps = advisingScheduleSteps(pathname);
    if (!steps) return null;
    const current = steps.findIndex((step) => pathname === step.path);
    return (
        <nav className="workflow-ribbon" aria-label="Advising schedule progress">
            {steps.map((step, index) => {
                const state = index < current ? "complete" : index === current ? "current" : "upcoming";
                return <button key={step.path} type="button" className={`workflow-step is-${state}`} onClick={() => index <= current && navigate(step.path)} disabled={index > current} aria-current={state === "current" ? "step" : undefined}><span className="workflow-step-number">{state === "complete" ? <IconCheck size={13} /> : index + 1}</span><span>{step.label}</span></button>;
            })}
        </nav>
    );
}
