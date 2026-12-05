"use client"
import { useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ArrowUp, ArrowDown, X, Printer, Pencil, Send, Trash2, Library, CirclePlus } from "lucide-react"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { findExamProblems } from "@/lib/examChecks"
import { PageLoader } from "@/components/ui/Spinner"
import ErrorState from "@/components/ui/ErrorState"
import CreateQuestionForm from "@/components/CreateQuestionForm"
import AddFromBank from "@/components/AddFromBank"
import { useLoader } from "@/lib/useLoader"
import { ensure, safe, notifyError } from "@/lib/net"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

const actionBtn = "inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium shadow-sm cursor-pointer hover:bg-accent disabled:opacity-60";
const iconBtn = "inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer";

export default function BuildExam() {
    const { id } = useParams();
    const router = useRouter();
    const [panel, setPanel] = useState("create");   // "create" | "bank"
    const [dialog, setDialog] = useState(null);     // "publish" | "delete"
    const [working, setWorking] = useState(false);

    const { data, setData, error, loading, reload } = useLoader(async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error("Your session has expired. Please log in again.");

        const examRes = ensure(await supabase.from("exams").select("*").eq("id", id).maybeSingle());
        if (!examRes.data) return { exam: null, questions: [], userId: session.user.id };

        const { data: links } = ensure(
            await supabase
                .from("exam_questions")
                .select("position, created_at, questions(*)")
                .eq("exam_id", id)
                .order("position")
                .order("created_at")
        );
        return {
            exam: examRes.data,
            questions: (links ?? []).map((l) => l.questions).filter(Boolean),
            userId: session.user.id,
        };
    }, [id]);

    if (loading) return <PageLoader />;
    if (error) return <ErrorState message={error} onRetry={reload} />;

    if (!data?.exam) {
        return (
            <main className="mx-auto max-w-2xl px-4 py-12 text-center">
                <p>This exam doesn't exist.</p>
                <Link href="/Admin/exam" className="mt-4 inline-block text-primary hover:underline">Back to all exams</Link>
            </main>
        );
    }

    const { exam, questions, userId } = data;

    if (exam.created_by !== userId) {
        return (
            <main className="mx-auto max-w-2xl px-4 py-12 text-center">
                <p>You can only build exams you created. This one belongs to a teacher.</p>
                <Link href={`/Admin/exam/${id}`} className="mt-4 inline-block text-primary hover:underline">Open it for review</Link>
            </main>
        );
    }
    if (exam.status !== "draft" && exam.status !== "rejected") {
        return (
            <main className="mx-auto max-w-2xl px-4 py-12 text-center">
                <p>This exam is {exam.status === "approved" ? "published" : "waiting for approval"}, so it can't be edited.</p>
                <Link href={`/Admin/exam/${id}`} className="mt-4 inline-block text-primary hover:underline">Back to the exam</Link>
            </main>
        );
    }

    const problems = findExamProblems(exam, questions);
    const target = exam.number_of_questions;

    async function addQuestions(newOnes) {
        const have = new Set(questions.map((q) => q.id));
        const toAdd = newOnes.filter((q) => !have.has(q.id));
        if (toAdd.length === 0) return;

        const rows = toAdd.map((q, i) => ({ exam_id: id, question_id: q.id, position: questions.length + i }));
        const { error: insertError } = await safe(supabase.from("exam_questions").insert(rows), 20000);
        if (insertError) {
            notifyError(insertError, "Could not add to the exam");
            return;
        }
        setData((prev) => ({ ...prev, questions: [...prev.questions, ...toAdd] }));
        toast.success(`${toAdd.length} question${toAdd.length === 1 ? "" : "s"} added`);
    }

    async function generate() {
        const need = target - questions.length;
        if (need <= 0) { toast.error("The exam already has all its questions."); return; }

        setWorking(true);
        const res = await safe(
            supabase.from("questions").select("*")
                .eq("subject", exam.subject).eq("exam_type", exam.exam_type).eq("archived", false)
                .limit(2000),
            20000
        );
        setWorking(false);
        if (res.error) { notifyError(res.error, "Couldn't read the question bank"); return; }

        const have = new Set(questions.map((q) => q.id));
        const kindOk = (q) => (q.question_type === "Theory" ? Boolean(exam.has_theory) : exam.has_objective !== false);
        const pool = (res.data ?? []).filter((q) => !have.has(q.id) && kindOk(q));
        if (pool.length === 0) {
            toast.error(`No ${exam.exam_type} questions found for ${exam.subject}. Type or import some first.`);
            return;
        }

        for (let i = pool.length - 1; i > 0; i--) {     // shuffle
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        const picked = pool.slice(0, need);
        await addQuestions(picked);
        if (picked.length < need) toast.message(`Only ${picked.length} matching questions were available.`);
    }

    async function savePositions(list) {
        const results = await Promise.all(
            list.map((q, i) =>
                safe(
                    supabase.from("exam_questions").update({ position: i }).eq("exam_id", id).eq("question_id", q.id).select(),
                    20000
                )
            )
        );
        const failed = results.find((r) => r.error || !r.data || r.data.length === 0);
        if (failed) {
            if (failed.error) notifyError(failed.error, "Could not save the new order");
            else toast.error("Could not save the new order.");
            return false;
        }
        return true;
    }

    async function move(index, direction) {
        const target2 = index + direction;
        if (target2 < 0 || target2 >= questions.length) return;
        const next = [...questions];
        [next[index], next[target2]] = [next[target2], next[index]];
        setData((prev) => ({ ...prev, questions: next }));
        if (!(await savePositions(next))) reload();
    }

    async function removeQuestion(q) {
        const { data: removed, error: removeError } = await safe(
            supabase.from("exam_questions").delete().eq("exam_id", id).eq("question_id", q.id).select(),
            20000
        );
        if (removeError) { notifyError(removeError, "Could not remove it"); return; }
        if (!removed || removed.length === 0) { toast.error("Could not remove it."); return; }

        const next = questions.filter((x) => x.id !== q.id);
        setData((prev) => ({ ...prev, questions: next }));
        toast.success("Removed from the exam");
        savePositions(next);

        // a question you typed that no exam uses any more is tidied away
        if (q.created_by === userId) {
            const res = await safe(
                supabase.from("exam_questions").select("*", { count: "exact", head: true }).eq("question_id", q.id)
            );
            if (!res.error && (res.count ?? 0) === 0) {
                await safe(supabase.rpc("remove_question", { p_id: q.id }));
            }
        }
    }

    async function enableSection(kind) {
        const change = kind === "objective" ? { has_objective: true } : { has_theory: true };
        const { data: changed, error: changeError } = await safe(
            supabase.from("exams").update(change).eq("id", id).select("id"),
            20000
        );
        if (changeError) { notifyError(changeError, "Could not change the exam"); return; }
        if (!changed || changed.length === 0) { toast.error("That change wasn't allowed."); return; }
        setData((prev) => ({ ...prev, exam: { ...prev.exam, ...change } }));
        toast.success(kind === "objective" ? "Section A is on" : "Section B is on");
    }

    function requestPublish() {
        if (exam.has_theory) {
            toast.error("Exams with a theory section can be printed, but can't be published to students yet.");
            return;
        }
        if (questions.length === 0) {
            toast.error("Add some questions first.");
            return;
        }
        setDialog("publish");
    }

    async function publish() {
        setDialog(null);
        setWorking(true);
        const { error: updateError } = await safe(
            supabase
                .from("exams")
                .update({ status: "approved", submitted_at: new Date().toISOString(), review_note: null })
                .eq("id", id)
                .select()
                .single(),
            20000
        );
        setWorking(false);
        if (updateError) { notifyError(updateError, "Could not publish"); return; }
        toast.success(`Published. Students offering ${exam.subject} can see it now.`);
        router.replace(`/Admin/exam/${id}`);
    }

    async function deleteExam() {
        setDialog(null);
        setWorking(true);
        const { data: removed, error: removeError } = await safe(
            supabase.from("exams").delete().eq("id", id).select(),
            20000
        );
        setWorking(false);
        if (removeError) { notifyError(removeError, "Could not delete"); return; }
        if (!removed || removed.length === 0) { toast.error("This exam can't be deleted right now."); return; }
        toast.success("Exam deleted");
        router.replace("/Admin/exam");
    }

    return (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
            <Link href="/Admin/exam" className="text-sm text-muted">← All exams</Link>

            <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{exam.title}</h1>
                    <p className="mt-1 text-sm text-muted">
                        {exam.subject} · {exam.exam_type} · {exam.duration_minutes} min · pass mark {exam.pass_mark ?? 50}% · <span className="font-medium text-foreground capitalize">{exam.status}</span>
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/Admin/exam/${id}/print`} className={actionBtn}><Printer size={16} /> Print paper</Link>
                    <Link href={`/Admin/exam/${id}/edit`} className={actionBtn}><Pencil size={16} /> Edit details</Link>
                    <button
                        type="button"
                        onClick={requestPublish}
                        disabled={working}
                        className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-white cursor-pointer disabled:opacity-60"
                    >
                        <Send size={16} /> Publish to students
                    </button>
                    <button
                        type="button"
                        aria-label="Delete exam"
                        title="Delete exam"
                        onClick={() => setDialog("delete")}
                        disabled={working}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-input bg-background shadow-sm cursor-pointer hover:bg-accent disabled:opacity-60"
                    >
                        <Trash2 size={16} className="text-red-600" />
                    </button>
                </div>
            </div>

            {exam.status === "rejected" && exam.review_note && (
                <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">Note: {exam.review_note}</p>
            )}

            <div className="mt-6 rounded-xl border border-border bg-card p-4">
                <p className="font-medium">{questions.length} of {target} questions added</p>
                <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-primary/20">
                    <div className="h-full bg-primary transition-all" style={{ width: `${Math.min((questions.length / Math.max(target, 1)) * 100, 100)}%` }} />
                </div>

                <button
                    type="button"
                    onClick={generate}
                    disabled={working || questions.length >= target}
                    className={`${actionBtn} mt-3`}
                >
                    Fill the rest with random questions
                </button>

                {problems.length > 0 && (
                    <p className="mt-3 text-sm text-yellow-800">
                        To fix before publishing: {problems.slice(0, 3).join("; ")}{problems.length > 3 ? ` and ${problems.length - 3} more` : ""}.
                    </p>
                )}
            </div>

            <div className="mt-4 space-y-3">
                {questions.length === 0 && <p className="text-sm text-muted">No questions yet. Type one below.</p>}
                {questions.map((q, index) => (
                    <div key={q.id} className="rounded-lg border border-border bg-card p-4">
                        <div className="flex items-start gap-3">
                            <span className="text-sm text-muted">{index + 1}.</span>
                            <div className="flex-1">
                                <p className="font-medium whitespace-pre-line">{q.question_text}</p>
                                {q.question_type === "Theory" ? (
                                    <p className="mt-2 text-sm text-muted">Theory · {q.marks} mark{q.marks === 1 ? "" : "s"}</p>
                                ) : (
                                    <ul className="mt-2 space-y-1 text-sm">
                                        {(q.options ?? []).map((opt, i) => (
                                            <li key={i} className={i === q.correct_index ? "font-medium text-green-600" : "text-muted"}>
                                                {String.fromCharCode(65 + i)}. {opt}{i === q.correct_index && " ✓"}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <div className="flex items-center">
                                <button type="button" className={iconBtn} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
                                <button type="button" className={iconBtn} disabled={index === questions.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
                                <button type="button" className={iconBtn} title="Remove from the exam" onClick={() => removeQuestion(q)}><X size={16} /></button>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2">
                <button
                    type="button"
                    onClick={() => setPanel("create")}
                    className={`flex items-start gap-3 rounded-xl border p-4 text-left transition cursor-pointer ${panel === "create" ? "border-primary bg-accent/40" : "border-border bg-card hover:bg-accent/40"}`}
                >
                    <CirclePlus className="text-primary" width={24} height={24} />
                    <span>
                        <span className="block font-medium">Type a new question</span>
                        <span className="block text-xs text-muted">Write a {exam.subject} · {exam.exam_type} question</span>
                    </span>
                </button>
                <button
                    type="button"
                    onClick={() => setPanel("bank")}
                    className={`flex items-start gap-3 rounded-xl border p-4 text-left transition cursor-pointer ${panel === "bank" ? "border-primary bg-accent/40" : "border-border bg-card hover:bg-accent/40"}`}
                >
                    <Library className="text-primary" />
                    <span>
                        <span className="block font-medium">Add from the question bank</span>
                        <span className="block text-xs text-muted">Pick existing {exam.subject} · {exam.exam_type} questions</span>
                    </span>
                </button>
            </div>

            <div className={panel === "create" ? "" : "hidden"}>
                <CreateQuestionForm
                    lockedSubject={exam.subject}
                    lockedExamType={exam.exam_type}
                    submitLabel="Save and add to exam"
                    allowObjective={exam.has_objective !== false}
                    allowTheory={Boolean(exam.has_theory)}
                    onEnableSection={enableSection}
                    onQuestionCreated={(question) => addQuestions([question])}
                    onCancel={() => setPanel("bank")}
                />
            </div>
            <div className={panel === "bank" ? "" : "hidden"}>
                <AddFromBank
                    subject={exam.subject}
                    examType={exam.exam_type}
                    addedIds={questions.map((q) => q.id)}
                    allowObjective={exam.has_objective !== false}
                    allowTheory={Boolean(exam.has_theory)}
                    onAddSelected={addQuestions}
                />
            </div>

            <AlertDialog open={dialog !== null} onOpenChange={(open) => { if (!open) setDialog(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{dialog === "delete" ? "Delete this exam?" : "Publish this exam to students?"}</AlertDialogTitle>
                        <AlertDialogDescription>
                            <span className="block font-medium">{exam.title}.</span>
                            {dialog === "delete"
                                ? "The exam will be removed. This cannot be undone."
                                : `Students offering ${exam.subject} will see it straight away. Once published, its questions and details are locked.`}
                            {dialog === "publish" && problems.length > 0 && (
                                <span className="mt-2 block text-red-700">
                                    Problems found: {problems.slice(0, 3).join("; ")}{problems.length > 3 ? ` and ${problems.length - 3} more` : ""}.
                                </span>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="mt-2 flex justify-end gap-2">
                        <AlertDialogCancel className="cursor-pointer">Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={dialog === "delete" ? deleteExam : publish}
                            className={`cursor-pointer text-white ${dialog === "delete" ? "bg-red-600 hover:bg-red-700" : ""}`}
                        >
                            {dialog === "delete" ? "Delete" : "Publish"}
                        </AlertDialogAction>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
        </main>
    )
}