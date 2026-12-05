// Who sets which kind of paper
export const TEACHER_EXAM_TYPES = ["1st C.A", "2nd C.A", "Exam"]
export const ADMIN_EXAM_TYPES = ["JAMB", "WAEC", "NECO", "GCE"]
export const LEGACY_EXAM_TYPES = ["Internal test"]       // still readable, no longer offered
export const EXAM_TYPES = [...TEACHER_EXAM_TYPES, ...ADMIN_EXAM_TYPES, ...LEGACY_EXAM_TYPES]

const ALIASES = {
    "1stca": "1st C.A", "firstca": "1st C.A", "ca1": "1st C.A", "1ca": "1st C.A",
    "2ndca": "2nd C.A", "secondca": "2nd C.A", "ca2": "2nd C.A", "2ca": "2nd C.A",
    "exam": "Exam", "examination": "Exam", "termexam": "Exam", "terminalexam": "Exam",
    "jamb": "JAMB", "waec": "WAEC", "neco": "NECO", "gce": "GCE",
    "internaltest": "Internal test",
}

export function matchExamType(raw) {
    const key = String(raw ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")
    return ALIASES[key] ?? null
}