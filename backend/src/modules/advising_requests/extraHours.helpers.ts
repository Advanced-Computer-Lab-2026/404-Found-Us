export const PRICE_REPEATED = 1000;
export const PRICE_NEW = 800;
export const MAX_TOTAL_HOURS = 34;
export const MAX_EXTRA_NOT_GRADUATING = 3;

interface GraduationCourse {
    courseCode: string;
    creditHours: number;
    recommendedSemester: number;
    offeringSeason: string;
    prerequisites: readonly string[];
}

// A feasible curriculum projection, not an inference from the major's name.
// Incomplete curriculum data never grants the graduating-student exception.
export function projectsGraduationWithinYear(
    curriculum: readonly GraduationCourse[],
    completedCodes: ReadonlySet<string>,
    currentSeason: string,
): boolean {
    if (!curriculum.some((c) => c.recommendedSemester === 10)) return false;
    const seasons = ["Winter", "Spring", "Summer"];
    const offset = seasons.indexOf(currentSeason);
    if (offset < 0) return false;
    const passed = new Set(completedCodes);
    let remaining = curriculum.filter((c) => !passed.has(c.courseCode));
    for (let i = 0; i < 3; i++) {
        const season = seasons[(offset + i) % 3];
        let hours = 0;
        const planned = remaining.filter((course) => {
            if (
                course.offeringSeason !== season ||
                !course.prerequisites.every((p) => passed.has(p)) ||
                hours + course.creditHours > 34
            )
                return false;
            hours += course.creditHours;
            return true;
        });
        planned.forEach((c) => passed.add(c.courseCode));
        remaining = remaining.filter((c) => !passed.has(c.courseCode));
    }
    return remaining.length === 0;
}

export function getStandardAllowance(semester: number): number {
    if (!Number.isInteger(semester) || semester < 3 || semester > 10) {
        throw new Error("Credit allowance is only defined for semesters 3–10.");
    }

    if (semester <= 4) return 34;
    if (semester <= 6) return 30;
    if (semester === 7) return 28;
    return 24;
}

export function isProbationStudent(gpa?: number): boolean {
    return gpa !== undefined && gpa >= 3.7;
}

export function checkExtraHours(input: {
    semester: number;
    isProbation: boolean;
    graduatingWithinYear: boolean;
    currentHours: number;
    extraHours: number;
}): { ok: boolean; reason?: string; allowance: number; total: number } {
    const allowance = getStandardAllowance(input.semester);
    const total = input.currentHours + input.extraHours;

    if (
        !Number.isInteger(input.currentHours) ||
        input.currentHours < 0 ||
        !Number.isInteger(input.extraHours) ||
        input.extraHours <= 0
    ) {
        return {
            ok: false,
            reason: "Registered hours and requested extra hours must be valid positive/non-negative integers.",
            allowance,
            total,
        };
    }

    if (input.isProbation) {
        return {
            ok: false,
            reason: "Probation students cannot receive extra hours.",
            allowance,
            total,
        };
    }

    if (total > MAX_TOTAL_HOURS) {
        return {
            ok: false,
            reason: `Total hours cannot exceed ${MAX_TOTAL_HOURS}.`,
            allowance,
            total,
        };
    }
    if (!input.graduatingWithinYear && total > allowance + MAX_EXTRA_NOT_GRADUATING) {
        return {
            ok: false,
            reason: `Students not graduating within one year may take at most ${MAX_EXTRA_NOT_GRADUATING} hours above their standard allowance.`,
            allowance,
            total,
        };
    }

    return { ok: true, allowance, total };
}

export function priceLine(hours: number, isRepeated: boolean) {
    if (!Number.isInteger(hours) || hours <= 0) {
        throw new Error("Course hours must be a positive integer.");
    }

    const pricePerHour = isRepeated ? PRICE_REPEATED : PRICE_NEW;

    return {
        pricePerHour,
        subtotal: hours * pricePerHour,
    };
}
