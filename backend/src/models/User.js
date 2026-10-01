import mongoose from "mongoose";

export const STUDENT_ROLES = ["Normal Student", "Advising Student"];

export function isStudentRole(role) {
    return STUDENT_ROLES.includes(role);
}

const NORMAL_STUDENT_WORKFLOW_STATUSES = [
    "Schedule Assigned",
    "Swap Request Open",
    "Swap Completed",
    "Swap Withdrawn",
    "Swap Expired",
];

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
];

function isStudent() {
    return isStudentRole(this.role);
}

function isAdvisingStudent() {
    return this.role === "Advising Student";
}

// Always the bcrypt hash — never store or compare a plaintext password.
function validateEmailDomain(email) {
    const re = isStudentRole(this.role)
        ? /^[^@]+@student\.guc\.edu\.eg$/i
        : /^[^@]+@guc\.edu\.eg$/i;
    return re.test(email);
}

function defaultWorkflowStatus() {
    if (!isStudentRole(this.role)) return undefined;
    return this.role === "Advising Student" ? "Not Started" : "Schedule Assigned";
}

function defaultAcademicStanding() {
    return isStudentRole(this.role) ? "Good Academic Standing" : undefined;
}

const userSchema = new mongoose.Schema(
    {
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            validate: {
                validator: validateEmailDomain,
                message: "Email domain does not match the account's role",
            },
        },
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
                validator: function (value) {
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
                validator: function (value) {
                    if (!isStudentRole(this.role)) return !value;
                    const allowed =
                        this.role === "Advising Student"
                            ? ADVISING_STUDENT_WORKFLOW_STATUSES
                            : NORMAL_STUDENT_WORKFLOW_STATUSES;
                    return allowed.includes(value);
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

export const User = mongoose.model("User", userSchema);
