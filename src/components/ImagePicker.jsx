"use client"
import { useState, useEffect, useRef } from "react"
import { ImagePlus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import QuestionImage from "@/components/QuestionImage"
import { prepareImage, ACCEPT } from "@/lib/questionImage"

// value is { blob, remove }. blob is a prepared picture waiting to be uploaded when the form is saved.
export default function ImagePicker({ existingPath = null, value, onChange, alt, onAltChange }) {
    const inputRef = useRef(null)
    const [working, setWorking] = useState(false)
    const [previewUrl, setPreviewUrl] = useState(null)

    useEffect(() => {
        if (!value.blob) { setPreviewUrl(null); return }
        const url = URL.createObjectURL(value.blob)
        setPreviewUrl(url)
        return () => URL.revokeObjectURL(url)
    }, [value.blob])

    async function pick(e) {
        const file = e.target.files?.[0]
        e.target.value = ""
        if (!file) return

        setWorking(true)
        const res = await prepareImage(file)
        setWorking(false)

        if (res.error) { toast.error(res.error); return }
        onChange({ blob: res.blob, remove: false })
    }

    const showExisting = Boolean(existingPath) && !value.remove && !value.blob
    const hasPicture = Boolean(value.blob) || showExisting

    return (
        <div className="space-y-2">
            <label className="text-sm font-medium leading-none">Picture (optional)</label>
            <p className="text-xs text-muted">A diagram or figure the question refers to. PNG, JPEG or WebP.</p>

            {previewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt={alt || "Selected picture"} className="mt-2 max-h-64 w-auto max-w-full rounded-lg border border-border bg-white object-contain" />
            )}
            {showExisting && <QuestionImage path={existingPath} alt={alt} className="max-h-64" />}

            <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={working}
                    className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium shadow-sm cursor-pointer hover:bg-accent disabled:opacity-60"
                >
                    <ImagePlus size={16} /> {working ? "Preparing..." : hasPicture ? "Replace picture" : "Add a picture"}
                </button>
                {hasPicture && (
                    <button
                        type="button"
                        onClick={() => onChange({ blob: null, remove: Boolean(existingPath) })}
                        className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium text-red-600 shadow-sm cursor-pointer hover:bg-accent"
                    >
                        <Trash2 size={16} /> Remove
                    </button>
                )}
                <input ref={inputRef} type="file" accept={ACCEPT} onChange={pick} className="sr-only" />
            </div>

            {hasPicture && (
                <div className="space-y-1 pt-1">
                    <label htmlFor="imageAlt" className="text-sm font-medium leading-none">Describe the picture (optional)</label>
                    <input
                        id="imageAlt"
                        type="text"
                        maxLength={300}
                        value={alt}
                        onChange={(e) => onAltChange(e.target.value)}
                        placeholder="e.g. A circuit with two resistors in parallel"
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm outline-none md:text-sm"
                    />
                    <p className="text-xs text-muted">Read out by screen readers.</p>
                </div>
            )}
        </div>
    )
}