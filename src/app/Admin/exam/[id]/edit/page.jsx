"use client"
import { useParams } from "next/navigation"
import ExamForm from "@/components/ExamForm"

export default function AdminEditExam() {
    const { id } = useParams();
    return <ExamForm mode="admin" examId={id} />
}