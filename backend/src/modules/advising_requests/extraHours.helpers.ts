export const PRICE_REPEATED = 1000;
export const PRICE_NEW = 800;
export const MAX_TOTAL_HOURS = 34;
export const MAX_EXTRA_NOT_GRADUATING = 3;

export function getStandardAllowance(semester: number): number {
    if (!Number.isInteger(semester) || semester < 3 || semester > 10) {
        throw new Error("Credit allowance is only defined for semesters 3–10.");
    }

    if (semester <= 4) return 34;
    if (semester <= 6) return 30;
    if (semester === 7) return 28;
    return 24;
}

export function isProbationStudent(gpa?: number, _standing?: string): boolean {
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

    if (input.graduatingWithinYear) {
        if (total > MAX_TOTAL_HOURS) {
            return {
                ok: false,
                reason: `Total hours cannot exceed ${MAX_TOTAL_HOURS}.`,
                allowance,
                total,
            };
        }
    } else if (total > allowance + MAX_EXTRA_NOT_GRADUATING) {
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