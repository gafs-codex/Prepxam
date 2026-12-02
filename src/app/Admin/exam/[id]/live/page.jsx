"use client"
import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { supabase } from "@/lib/supabase"

function getState(s, now) {
    if (s.status === "submitted") return { label: "Submitted", dot: "bg-gray-400" }
    if (now - new Date(s.last_seen) > 45000) return { label: "Disconnected", dot: "bg-red-500" }
    if (now - new Date(s.last_activity) > 90000) return { label: "Idle", dot: "bg-yellow-500" }
    return { label: "Writing", dot: "bg-green-500" }
}

export default function LiveExam() {
    const { id } = useParams()
    const [sessions, setSessions] = useState([])
    const [names, setNames] = useState({})
    const [now, setNow] = useState(Date.now())

    useEffect(() => {
        async function load() {
            const { data } = await supabase.from("exam_sessions").select("*").eq("exam_id", id)
            setSessions(data ?? [])
            const ids = (data ?? []).map((s) => s.student_id)
            if (ids.length) {
                const { data: p } = await supabase.from("profiles").select("id, full_name").in("id", ids)
                setNames(Object.fromEntries((p ?? []).map((x) => [x.id, x.full_name])))
            }
        }
        load()

        const channel = supabase.channel(`live-${id}`)
            .on("postgres_changes",
                { event: "*", schema: "public", table: "exam_sessions", filter: `exam_id=eq.${id}` },
                (payload) => {
                    setSessions((prev) => {
                        const row = payload.new
                        const rest = prev.filter((s) => s.id !== row.id)
                        return [...rest, row]
                    })
                })
            .subscribe()

        // a student who closes the tab sends no event, so re-check states every 5 seconds
        const tick = setInterval(() => setNow(Date.now()), 5000)
        return () => { supabase.removeChannel(channel); clearInterval(tick) }
    }, [id])

    const counts = sessions.reduce((a, s) => {
        const l = getState(s, now).label; a[l] = (a[l] ?? 0) + 1; return a
    }, {})

    return (
        <main className="mx-auto max-w-5xl px-4 py-8">
            <h1 className="text-2xl font-semibold">Live exam monitor</h1>
            <p className="mt-1 text-sm text-muted">
                {counts.Writing ?? 0} writing · {counts.Idle ?? 0} idle · {counts.Disconnected ?? 0} disconnected · {counts.Submitted ?? 0} submitted
            </p>
            <div className="mt-6 space-y-2">
                {sessions.map((s) => {
                    const st = getState(s, now)
                    return (
                        <div key={s.id} className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
                            <div className="flex items-center gap-3">
                                <span className={`h-2.5 w-2.5 rounded-full ${st.dot}`} />
                                <span className="font-medium">{names[s.student_id] ?? "Student"}</span>
                            </div>
                            <div className="text-sm text-muted">
                                {st.label} · tab switches: {s.tab_switches}
                            </div>
                        </div>
                    )
                })}
            </div>
        </main>
    )
}