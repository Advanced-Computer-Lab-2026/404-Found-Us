/**
 * Offerings and the catalogue name the Computer Science major "MET", while
 * student profiles and schedule templates store it as "CS". Both names mean the
 * same major, so compare majors with the helpers here and never directly.
 */
function normaliseMajor(major: unknown): string {
    const name = String(major ?? "")
        .trim()
        .toUpperCase();
    return name === "MET" ? "CS" : name;
}

/** The major's name as users see it. */
export function majorLabel(major: string): string {
    return normaliseMajor(major) === "CS" ? "MET" : major;
}

/** Every name a major is stored under. */
function majorNames(major: string): string[] {
    const name = normaliseMajor(major);
    return name === "CS" ? ["CS", "MET"] : [name];
}

/**
 * The Course.faculty values that belong to one major only. Courses both majors
 * take ("Common", "CSEN/DMET") are left to the caller.
 */
export function majorFaculties(major: string): string[] {
    const names = majorNames(major);
    return names.includes("CS") ? ["CSEN", ...names] : names;
}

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

/** The same rule as a MongoDB condition on an offering's eligibleGroups. */
export function eligibleGroupsCondition(major: string, semester: number) {
    return { $elemMatch: { $in: majorNames(major).map((name) => [name, semester]) } };
}
