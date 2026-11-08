export interface CreditAllowance {
    standardHours: number;
    allowedHours: number;
    isOnProbation: boolean;
}

export function calculateCreditAllowance(
    semester: number,
    gpa: number,
): CreditAllowance {
    if (!Number.isInteger(semester) || semester < 3 || semester > 10) {
        throw new Error(
            "Credit allowance is only defined for semesters 3–10.",
        );
    }

    if (!Number.isFinite(gpa) || gpa < 0.7 || gpa > 5) {
        throw new Error(
            "A valid GPA is required to calculate credit allowance.",
        );
    }

    const standardHours =
        semester <= 4 ? 34 :
        semester <= 6 ? 30 :
        semester === 7 ? 28 :
        24;

    const isOnProbation = gpa >= 3.7;

    return {
        standardHours,
        allowedHours: isOnProbation
            ? Math.ceil(standardHours * 0.75)
            : standardHours,
        isOnProbation,
    };
}