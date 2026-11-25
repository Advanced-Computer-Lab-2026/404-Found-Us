/**
 * Offerings name the Computer Science major "MET", while student profiles and
 * schedule templates store it as "CS". Both names mean the same major, and
 * people see "MET". Mirrors backend offeringEligibility.ts.
 */
function normaliseMajor(major: unknown): string {
    const name = String(major ?? "")
        .trim()
        .toUpperCase();
    return name === "MET" ? "CS" : name;
}

export function majorLabel(major: string): string {
    return normaliseMajor(major) === "CS" ? "MET" : major;
}

/** For a Select of majors: the stored value with the name people see. */
export const MAJOR_OPTIONS = ["CS", "DMET"].map((major) => ({
    value: major,
    label: majorLabel(major),
}));

/** Req 22: whether one of an offering's eligible groups is this major and semester. */
export function isOfferingEligible(
    eligibleGroups: readonly (readonly [string, number])[] | undefined,
    major: string,
    semester: number,
): boolean {
    const wanted = normaliseMajor(major);
    return (eligibleGroups ?? []).some(
        ([groupMajor, groupSemester]) =>
            normaliseMajor(groupMajor) === wanted && Number(groupSemester) === semester,
    );
}
