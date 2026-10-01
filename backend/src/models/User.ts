import mongoose, { type HydratedDocument } from "mongoose";

export type StudentRole = "Normal Student" | "Advising Student";
export type UserRole = "Administrator" | "Coordinator" | "Advisor" | StudentRole;

export const STUDENT_ROLES: readonly StudentRole[] = ["Normal Student", "Advising Student"];

export function isStudentRole(role: UserRole): role is StudentRole {
    return (STUDENT_ROLES as readonly string[]).includes(role);
}

const NORMAL_STUDENT_WORKFLOW_STATUSES = [
    "Schedule Assigned",
    "Swap Request Open",
    "Swap Completed",
    "Swap Withdrawn",
    "Swap Expired",
] as const;

const ADVISING_STUDENT_WORKFLOW_STATUSES = [
    "Not Started",
    "Draft",
    "Ready for Student Review",
    "Change Request Pending",
    "Pending Approval",
    "Awaiting Payment Choice",
    "Deferred to Next Installment",
    "Ready to Process",
    "Processed",
    "Reopened",
] as const;

export interface IUser {
    email: string;
    password: string;
    fullName: string;
    role: UserRole;
    isActive: boolean;
    studentId?: string;
    major?: "CS" | "DMET";
    currentSemester?: number;
    academicStanding?: "Good Academic Standing" | "Probation";
    assignedAdvisor?: mongoose.Types.ObjectId;
    workflowStatus?: string;
    passwordResetOtpHash?: string;
    passwordResetOtpExpiresAt?: Date;
}

export type UserDocument = HydratedDocument<IUser>;

function isStudent(this: UserDocument) {
    return isStudentRole(this.role);
}

function isAdvisingStudent(this: UserDocument) {
    return this.role === "Advising Student";
}

function defaultWorkflowStatus(this: UserDocument) {
    if (!isStudentRole(this.role)) return undefined;
    return this.role === "Advising Student" ? "Not Started" : "Schedule Assigned";
}

function defaultAcademicStanding(this: UserDocument) {
    return isStudentRole(this.role) ? "Good Academic Standing" : undefined;
}

const userSchema = new mongoose.Schema<IUser>(
    {
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            validate: {
                // `this: any` here (not UserDocument like the other validators below) is a
                // deliberate, narrow escape hatch: combined with required/unique/lowercase/trim
                // on the same field, Mongoose's inferred validator `this` type for `email`
                // includes an internal Query union member that UserDocument doesn't structurally
                // satisfy — a known Mongoose+TS generics friction point. Logic is unaffected;
                // `this.role` still resolves correctly at runtime.
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                validator: function (this: any, email: string) {
                    const re = isStudentRole(this.role)
                        ? /^[^@]+@student\.guc\.edu\.eg$/i
                        : /^[^@]+@guc\.edu\.eg$/i;
                    return re.test(email);
                },
                message: "Email domain does not match the account's role",
            },
        },
        // Always the bcrypt hash — never store or compare a plaintext password.
        password: {
            type: String,
            required: true,
            select: false,
        },
        fullName: {
            type: String,
            required: true,
            trim: true,
        },
        role: {
            type: String,
            required: true,
            enum: ["Administrator", "Coordinator", "Advisor", "Normal Student", "Advising Student"],
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        studentId: {
            type: String,
            // Format "XX-XXXXX" per the spec's own example (e.g. "64-12345") — note the
            // spec text literally says "XX-XXXX" but its own example has 5 trailing digits.
            match: /^\d{2}-\d{5}$/,
            unique: true,
            sparse: true,
            required: [isStudent, "studentId is required for student roles"],
        },
        major: {
            type: String,
            enum: ["CS", "DMET"],
        },
        currentSemester: {
            type: Number,
            min: 1,
            max: 10,
            required: [isStudent, "currentSemester is required for student roles"],
        },
        academicStanding: {
            type: String,
            enum: ["Good Academic Standing", "Probation"],
            required: [isStudent, "academicStanding is required for student roles"],
            default: defaultAcademicStanding,
        },
        assignedAdvisor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            validate: {
                validator: function (this: UserDocument, value: mongoose.Types.ObjectId | undefined) {
                    return !value || isAdvisingStudent.call(this);
                },
                message: "Only Advising Students can have an assigned advisor",
            },
        },
        workflowStatus: {
            type: String,
            required: [isStudent, "workflowStatus is required for student roles"],
            default: defaultWorkflowStatus,
            validate: {
                validator: function (this: UserDocument, value: string | undefined) {
                    if (!isStudentRole(this.role)) return !value;
                    const allowed: readonly string[] =
                        this.role === "Advising Student"
                            ? ADVISING_STUDENT_WORKFLOW_STATUSES
                            : NORMAL_STUDENT_WORKFLOW_STATUSES;
                    return !!value && allowed.includes(value);
                },
                message: "workflowStatus is not a valid status for this role",
            },
        },
        passwordResetOtpHash: {
            type: String,
            select: false,
        },
        passwordResetOtpExpiresAt: {
            type: Date,
            select: false,
        },
    },
    { timestamps: true },
);

export const User = mongoose.model<IUser>("User", userSchema);
