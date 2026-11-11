"use client"
import Link from "next/link"
import { Plus, Search, Pencil, Trash2, Copy } from "lucide-react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import FilterDropdown from "@/components/FilterDropdown"
import { supabase } from "@/lib/supabase"
import { SectionLoader } from "@/components/ui/Spinner"
import ErrorState from "@/components/ui/ErrorState"
import { useLoader } from "@/lib/useLoader"
import { ensure, safe, notifyError } from "@/lib/net"
import { toast } from "sonner"
import QuestionImage from "@/components/QuestionImage"
import { removeIfUnused } from "@/lib/questionImage"

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog"


const QuestionType = ["All types", "Multiple choice", "True or false", "Fill in the gap"]

export default function QuestionBank() {
    const router = useRouter()

    const [questionType, setQuestionType] = useState("All types")
    const [search, setSearch] = useState("")

    const { data, setData, error, loading, reload } = useLoader(async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error("Your session has expired. Please log in again.");

        const [questionsRes, lockedRes] = await Promise.all([
            supabase
                .from("questions")
                .select("*")
                .eq("created_by", session.user.id)
                .eq("archived", false)
                .order("created_at", { ascending: false }),
            supabase.rpc("locked_question_ids"),
        ]);

        ensure(questionsRes);
        // the lock badges are a nicety. The database still blocks edits if this fails.
        if (lockedRes.error) console.error(lockedRes.error);

        return {
            questions: questionsRes.data ?? [],
            lockedIds: lockedRes.error ? [] : (lockedRes.data ?? []),
        };
    }, []);

    const questions = data?.questions ?? [];
    const lockedIds = data?.lockedIds ?? [];

    async function handleDelete(id) {

        const target = questions.find((x) => x.id === id);

        const { data: outcome, error: removeError } = await safe(
            supabase.rpc("remove_question", { p_id: id }),
            20000
        );
        if (removeError) {
            notifyError(removeError, "Could not remove it");
            return;
        }

        setData((prev) => ({ ...prev, questions: prev.questions.filter((q) => q.id !== id) }));
        toast.success(
            outcome === "archived"
                ? "Removed from your bank. Exams that use it keep it."
                : "Question has been deleted"
        );
        if (outcome === "deleted") removeIfUnused(target?.image_path);
    }

    async function duplicate(q) {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
            toast.error("Your session has expired. Please log in again.");
            return;
        }

        const { data: copy, error: copyError } = await safe(
            supabase
                .from("questions")
                .insert({
                    question_text: q.question_text,
                    question_type: q.question_type,
                    subject: q.subject,
                    exam_type: q.exam_type,
                    options: q.options,
                    correct_index: q.correct_index,
                    marks: q.marks,
                    model_answer: q.model_answer,
                    explanation: q.explanation,
                    created_by: session.user.id,
                })
                .select()
                .single(),
            20000
        );
        if (copyError) {
            notifyError(copyError, "Could not copy the question");
            return;
        }

        toast.success("Copied. This one is yours to edit.");
        router.push(`/Teacher/questions/${copy.id}/edit`);
    }

    const filteredQuestions = questions.filter((q) =>
        (questionType === "All types" || q.question_type === questionType) &&
        q.question_text.toLowerCase().includes(search.toLowerCase())
    );

    const disabledBtn = "inline-flex items-center justify-center rounded-md border border-input bg-background h-9 w-9 opacity-40 cursor-not-allowed";

    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Question bank</h1>
                    <p className="mt-1 text-sm text-muted">
                        {filteredQuestions.length} of {questions.length} questions
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Link href="/Teacher/questions/import" className="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-input bg-background px-3 text-sm font-medium shadow-sm cursor-pointer hover:bg-accent">
                        Import questions
                    </Link>
                    <Link href="/Teacher/questions/new" className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium cursor-pointer bg-primary text-white shadow hover:bg-primary/90 h-9 px-3 py-2">
                        <Plus />
                        Add question
                    </Link>
                </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                    <Search width={24} height={24} fill='none' strokeWidth={2} className='absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted' />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className='flex h-9 w-full rounded-md border border-input bg-transparent pl-10 pr-3 py-1 text-base shadow-sm outline-none'
                        placeholder="Search by keyword"
                    />
                </div>

                <FilterDropdown options={QuestionType} value={questionType} onChange={setQuestionType} />
            </div>

            <div className="mt-6 space-y-3">
                {loading ? (
                    <SectionLoader />
                ) : error ? (
                    <ErrorState compact title="Couldn't load your questions" message={error} onRetry={reload} />
                ) : filteredQuestions.length === 0 ? (
                    <p className="text-sm text-muted">
                        {questions.length === 0 ? "No questions yet — create your first one." : "No questions match your search."}
                    </p>
                ) : (
                    filteredQuestions.map((q) => {
                        const locked = lockedIds.includes(q.id);

                        return (
                            <div key={q.id} className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
                                <div>
                                    <p className="text-sm font-medium">{q.question_text}</p>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        <span className="rounded-full border px-2 py-0.5 text-xs text-muted">
                                            {q.question_type}
                                        </span>

                                        {q.image_path && <span className="rounded-full border px-2 py-0.5 text-xs text-muted">Picture</span>}

                                        {locked && (
                                            <span
                                                title="Used in a pending or approved exam, or already answered by students"
                                                className="rounded-full bg-yellow-100 px-2 py-0.5 text-xs text-yellow-800"
                                            >
                                                {/* In use · locked */}
                                                In use
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="flex gap-2">
                                    <Link
                                        href={`/Teacher/questions/${q.id}/edit`}
                                        title={locked ? "Used in an exam. Saving creates a new version" : "Edit"}
                                        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-input bg-background shadow-sm hover:bg-accent"
                                    >
                                        <Pencil className="h-4 w-4" />
                                    </Link>

                                    <AlertDialog>
                                        <AlertDialogTrigger asChild>
                                            <button className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-input bg-background text-destructive shadow-sm hover:bg-accent">
                                                <Trash2 className="h-4 w-4" color="red" />
                                            </button>
                                        </AlertDialogTrigger>
                                        <AlertDialogContent>
                                            <AlertDialogHeader>
                                                <AlertDialogTitle>{locked ? "Remove this question from your bank?" : "Delete this question?"}</AlertDialogTitle>
                                                <AlertDialogDescription>
                                                    {locked
                                                        ? "Exams that already use it keep their copy. It just disappears from your bank."
                                                        : "It will also be removed from any draft exam that uses it. This cannot be undone."}
                                                </AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <div className="flex justify-end gap-2">
                                                <AlertDialogCancel className="cursor-pointer">Cancel</AlertDialogCancel>
                                                <AlertDialogAction onClick={() => handleDelete(q.id)} className="cursor-pointer text-white">
                                                    {locked ? "Remove" : "Delete"}
                                                </AlertDialogAction>
                                            </div>
                                        </AlertDialogContent>
                                    </AlertDialog>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </main>
    )
}