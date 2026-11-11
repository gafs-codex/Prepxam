"use client"
import { useState, useEffect } from "react"
import { getSignedUrl, forgetUrl } from "@/lib/questionImage"

export default function QuestionImage({ path, alt = "", className = "max-h-96" }) {
    const [url, setUrl] = useState(null)
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        if (!path) return
        let cancelled = false
        setUrl(null)
        setFailed(false)
        getSignedUrl(path)
            .then((u) => { if (!cancelled) setUrl(u) })
            .catch(() => { if (!cancelled) setFailed(true) })
        return () => { cancelled = true }
    }, [path, attempt])

    if (!path) return null

    if (failed) {
        return (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-accent/30 p-3 text-sm text-muted">
                <span>The picture couldn't load.</span>
                <button
                    type="button"
                    onClick={() => { forgetUrl(path); setAttempt((n) => n + 1) }}
                    className="font-medium text-primary hover:underline cursor-pointer"
                >
                    Try again
                </button>
            </div>
        )
    }

    if (!url) return <div className="mt-3 h-32 w-full max-w-md animate-pulse rounded-lg bg-accent/40" />

    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
            src={url}
            alt={alt}
            onError={() => { forgetUrl(path); setFailed(true) }}
            className={`mt-3 w-auto max-w-full rounded-lg border border-border bg-white object-contain ${className}`}
        />
    )
}