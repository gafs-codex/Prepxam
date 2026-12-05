"use client"
import { useState, useEffect } from "react";
import FilterDropdown from "@/components/FilterDropdown";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner"
import { safe, notifyError } from "@/lib/net";
import { isNetworkError } from "@/lib/rpc";
import ImagePicker from "@/components/ImagePicker";
import { uploadQuestionImage, removeFile } from "@/lib/questionImage";
import Toggle from "@/components/ui/Toggle";
import { TEACHER_EXAM_TYPES } from "@/lib/examTypes";

const QuestionTypes = ["Multiple choice", "True or false", "Fill in the gap"];

export default function CreateQuestionForm({ onQuestionCreated, onCancel, lockedSubject, lockedExamType, submitLabel = "Save question", allowObjective = true, allowTheory = true, onEnableSection }) {

    const [subjects, setSubjects] = useState([]);
    const [subjectState, setSubjectState] = useState("");
    const [examTypeState, setExamTypeState] = useState(TEACHER_EXAM_TYPES[0])
    const [questionType, setQuestionType] = useState("Multiple choice");
    const [questionText, setQuestionText] = useState("");
    const [options, setOptions] = useState(["", "", "", ""]);
    const [correctIndex, setCorrectIndex] = useState(null);
    const [explanation, setExplanation] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [hasOptions, setHasOptions] = useState(allowObjective);
    const useOptions = hasOptions;
    const sectionMissing = useOptions ? !allowObjective : !allowTheory;
    const [marks, setMarks] = useState("5");
    const [modelAnswer, setModelAnswer] = useState("");
    const [image, setImage] = useState({ blob: null, remove: false });
    const [imageAlt, setImageAlt] = useState("");

    // the exam's sections can force one kind
    // const optionsLocked = !allowObjective || !allowTheory;
    // const useOptions = !allowTheory ? true : !allowObjective ? false : hasOptions;

    const subject = lockedSubject ?? subjectState;
    const examType = lockedExamType ?? examTypeState;

    const isTrueFalse = questionType === "True or false";
    const isFillGap = questionType === "Fill in the gap";

    function handleQuestionTypeChange(type) {
        const goingToTF = type === "True or false";
        // only reset the options when switching to or from True/False
        if (goingToTF !== isTrueFalse) {
            setOptions(goingToTF ? ["True", "False"] : ["", "", "", ""]);
            setCorrectIndex(null);
        }
        setQuestionType(type);
    }


    useEffect(() => {
        if (lockedSubject) return;
        let cancelled = false;

        async function loadSubjects() {
            const { data: { session } } = await supabase.auth.getSession();
            if (cancelled) return;
            const teacherSubjects = session?.user?.user_metadata?.subjects ?? [];

            setSubjects(teacherSubjects);
            if (teacherSubjects.length > 0) {
                setSubjectState(teacherSubjects[0]);
            }
        }
        loadSubjects().catch((err) => console.error(err));

        return () => { cancelled = true; };
    }, [lockedSubject]);

    function updateOption(id, value) {
        setOptions((prev) => {
            const next = [...prev];
            next[id] = value;
            return next;
        })
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (submitting) return;

        if (imagePath && !isNetworkError(error)) removeFile(imagePath);

        if (sectionMissing) {
            toast.error(`Turn on ${useOptions ? "Section A" : "Section B"} for this exam first`);
            return;
        }

        if (questionText.trim() === "") {
            toast.error("Question field cannot be empty");
            return;
        }

        if (!subject) {
            toast.error("Please select a subject");
            return;
        }

        if (useOptions) {
            if (options.some((option) => option.trim() === "")) {
                toast.error("Some options are empty");
                return;
            }
            if (correctIndex === null) {
                toast.error("Please pick the correct option");
                return;
            }
        } else {
            const m = Number(marks);
            if (!Number.isInteger(m) || m < 1 || m > 100) {
                toast.error("Marks must be a whole number from 1 to 100");
                return;
            }
        }

        setSubmitting(true);

        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
            setSubmitting(false);
            toast.error("Your session has expired. Please log in again.");
            return;
        }


        let imagePath = null;
        if (image.blob) {
            const up = await uploadQuestionImage(image.blob, session.user.id);
            if (up.error) {
                setSubmitting(false);
                if (isNetworkError(up.error)) toast.error("Couldn't upload the picture. Check your connection and try again.");
                else notifyError(up.error, "Could not upload the picture");
                return;
            }
            imagePath = up.path;
        }


        const { data, error } = await safe(
            supabase
                .from("questions")
                .insert({
                    question_text: questionText,
                    question_type: useOptions ? questionType : "Theory",
                    subject: subject,
                    exam_type: examType,
                    options: useOptions ? options : [],
                    correct_index: useOptions ? correctIndex : null,
                    marks: useOptions ? 1 : Number(marks),
                    model_answer: useOptions ? null : (modelAnswer.trim() || null),
                    explanation: explanation,
                    created_by: session.user.id,
                    image_path: imagePath,
                    image_alt: imagePath ? (imageAlt.trim() || null) : null,
                })
                .select()
                .single(),
            20000
        );

        setSubmitting(false);

        if (error) {
            if (isNetworkError(error)) {
                toast.error("We couldn't confirm the question was saved. Check your connection, and look in your question bank before saving it again.");
            } else {
                notifyError(error, "Failed to save question");
            }
            return;
        }

        onQuestionCreated(data);

        setQuestionText("");
        setOptions(isTrueFalse ? ["True", "False"] : ["", "", "", ""]);
        setCorrectIndex(null);
        setExplanation("");
        setMarks("5");
        setModelAnswer("");
        setImage({ blob: null, remove: false });
        setImageAlt("");
    }

    const lockedBoxClass =
        "flex h-9 w-full items-center rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm text-muted cursor-not-allowed";

    return (
        <div className="mt-6">
            <div className="max-w-3xl">
                <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-border bg-card p-5">
                    <div className="space-y-2">
                        <label htmlFor="text" className="text-sm font-medium leading-none">Question text</label>
                        <textarea
                            id="text"
                            value={questionText}
                            onChange={(e) => setQuestionText(e.target.value)}
                            className="flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted md:text-sm outline-none"></textarea>
                    </div>

                    <ImagePicker value={image} onChange={setImage} alt={imageAlt} onAltChange={setImageAlt} />

                    <Toggle
                        checked={useOptions}
                        onChange={setHasOptions}
                        label="Answer options"
                        hint="On: the student picks an option. Off: a written (theory) question with marks."
                    />
                    {sectionMissing && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-900">
                            <span>This exam has no {useOptions ? "objective (Section A)" : "theory (Section B)"} section yet.</span>
                            {onEnableSection && (
                                <button
                                    type="button"
                                    onClick={() => onEnableSection(useOptions ? "objective" : "theory")}
                                    className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-white cursor-pointer"
                                >
                                    Turn on {useOptions ? "Section A" : "Section B"}
                                </button>
                            )}
                        </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2 flex flex-col gap-2">
                            <label className="text-sm font-medium leading-none">Question type</label>
                            {useOptions
                                ? <FilterDropdown options={QuestionTypes} value={questionType} onChange={handleQuestionTypeChange} />
                                : <div className={lockedBoxClass}>Theory (written answer)</div>}                        </div>

                        <div className="space-y-2 flex flex-col gap-2">
                            <label className="text-sm font-medium leading-none">Subject</label>
                            {lockedSubject ? (
                                <div className={lockedBoxClass}>{lockedSubject}</div>
                            ) : (
                                <FilterDropdown options={subjects} value={subject} onChange={setSubjectState} />
                            )}
                        </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2 flex flex-col gap-2">
                            <label className="text-sm font-medium leading-none">Exam type</label>
                            {lockedExamType ? (
                                <div className={lockedBoxClass}>{lockedExamType}</div>
                            ) : (
                                <FilterDropdown options={TEACHER_EXAM_TYPES} value={examType} onChange={setExamTypeState} />
                            )}
                        </div>

                        <div className="space-y-2 flex flex-col gap-2">
                            <label className="text-sm font-medium leading-none">Topic</label>
                            <div className={lockedBoxClass}>Internal test</div>
                        </div>
                    </div>

                    {useOptions ? (
                        <div className="space-y-3">
                            <label className="text-sm font-medium leading-none">
                                Answer options — select the correct one
                            </label>

                            {isFillGap && (
                                <p className="text-sm text-muted">
                                    Write the sentence with a gap, e.g. "The SI unit of force is ____." Then give the options below.
                                </p>
                            )}

                            <div role="radiogroup" className="grid gap-2 space-y-2 mt-2.5">
                                {options.map((option, index) => (
                                    <div key={index} className="flex items-center gap-3">
                                        <input
                                            type="radio"
                                            name="correctOption"
                                            id={`option-${index}`}
                                            checked={correctIndex === index}
                                            onChange={() => setCorrectIndex(index)}
                                            className="cursor-pointer accent-blue-600 focus:ring-blue-500 h-5 w-5"
                                        />
                                        {isTrueFalse ? (
                                            <label htmlFor={`option-${index}`} className="cursor-pointer text-sm">
                                                {option}
                                            </label>
                                        ) : (
                                            <input
                                                type="text"
                                                value={option}
                                                onChange={(e) => updateOption(index, e.target.value)}
                                                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm md:text-sm outline-none"
                                                placeholder={`Option ${String.fromCharCode(65 + index)}`}
                                            />
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
                            <div className="space-y-2">
                                <label htmlFor="marks" className="text-sm font-medium leading-none">Marks</label>
                                <input
                                    id="marks"
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={marks}
                                    onChange={(e) => setMarks(e.target.value)}
                                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm outline-none"
                                />
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="modelAnswer" className="text-sm font-medium leading-none">
                                    Marking guide (only you see this)
                                </label>
                                <textarea
                                    id="modelAnswer"
                                    value={modelAnswer}
                                    onChange={(e) => setModelAnswer(e.target.value)}
                                    className="flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm outline-none"
                                />
                            </div>
                        </div>
                    )}

                    <div className="space-y-2">
                        <label htmlFor="explanation" className="text-sm font-medium leading-none">
                            Explanation (shown after the exam)
                        </label>
                        <textarea
                            id="explanation"
                            value={explanation}
                            onChange={(e) => setExplanation(e.target.value)}
                            className="flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted outline-none"
                        />
                    </div>

                    <div className="flex items-center gap-3">
                        <button type="submit" disabled={submitting} className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium cursor-pointer bg-primary text-white shadow hover:bg-primary/90 h-9 px-4 py-2 disabled:opacity-60 disabled:cursor-not-allowed">
                            {submitting ? "Saving..." : submitLabel}
                        </button>

                        <button
                            type="button"
                            onClick={onCancel}
                            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium cursor-pointer border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground h-9 px-4 py-2">
                            Cancel
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}