import { supabase } from "@/lib/supabase"
import { withTimeout } from "@/lib/net"

export const BUCKET = "question-images"
export const ACCEPT = "image/png,image/jpeg,image/webp"

const ALLOWED = ["image/png", "image/jpeg", "image/webp"]
const MAX_INPUT_BYTES = 15 * 1024 * 1024
const MAX_OUTPUT_BYTES = 3 * 1024 * 1024
const MAX_SIDE = 1600
const SIGN_SECONDS = 6 * 3600

// ---------- preparing a picture ----------

async function decode(file) {
    if (typeof createImageBitmap === "function") {
        try { return await createImageBitmap(file, { imageOrientation: "from-image" }) } catch { /* try the older way */ }
    }
    return await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file)
        const img = new Image()
        img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("decode")) }
        img.src = url
    })
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))

// Resizes, flattens onto white and re-encodes. Re-encoding also removes camera metadata such as GPS.
export async function prepareImage(file) {
    if (!ALLOWED.includes(file.type)) return { error: "Use a PNG, JPEG or WebP picture." }
    if (file.size > MAX_INPUT_BYTES) return { error: "That picture is over 15 MB. Choose a smaller one." }

    let source
    try { source = await decode(file) } catch { return { error: "That picture couldn't be read. Try a different file." } }

    const scale = Math.min(1, MAX_SIDE / Math.max(source.width, source.height))
    const w = Math.max(1, Math.round(source.width * scale))
    const h = Math.max(1, Math.round(source.height * scale))

    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(source, 0, 0, w, h)
    if (source.close) source.close()

    for (const quality of [0.92, 0.82, 0.7]) {
        let blob = await toBlob(canvas, "image/webp", quality)
        if (!blob || blob.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", quality) // browsers that can't write WebP
        if (blob && blob.size <= MAX_OUTPUT_BYTES) return { blob, width: w, height: h }
    }
    return { error: "That picture is too detailed to shrink enough. Crop it or choose a smaller one." }
}

// ---------- storing it ----------

export async function uploadQuestionImage(blob, userId) {
    const ext = blob.type === "image/webp" ? "webp" : "jpg"
    const path = `${userId}/${crypto.randomUUID()}.${ext}`
    try {
        const { error } = await withTimeout(
            supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: "3600", upsert: false }),
            60000
        )
        if (error) return { error }
        return { path }
    } catch (error) {
        return { error }
    }
}

const urlCache = new Map()   // path -> { url, expires }
const pending = new Map()

export function forgetUrl(path) {
    urlCache.delete(path)
}

export async function removeFile(path) {
    if (!path) return
    forgetUrl(path)
    try { await supabase.storage.from(BUCKET).remove([path]) } catch (err) { console.error("Picture cleanup:", err) }
}

// delete the file only when none of your questions still uses it (a copy may share it)
export async function removeIfUnused(path) {
    if (!path) return
    try {
        const { count, error } = await supabase
            .from("questions").select("*", { count: "exact", head: true }).eq("image_path", path)
        if (error || (count ?? 0) > 0) return
        await removeFile(path)
    } catch (err) {
        console.error("Picture cleanup:", err)
    }
}

// ---------- showing it ----------

export async function getSignedUrl(path) {
    const hit = urlCache.get(path)
    if (hit && hit.expires - Date.now() > 10 * 60 * 1000) return hit.url
    if (pending.has(path)) return pending.get(path)

    const job = (async () => {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGN_SECONDS)
        if (error || !data?.signedUrl) throw error ?? new Error("No link")
        urlCache.set(path, { url: data.signedUrl, expires: Date.now() + SIGN_SECONDS * 1000 })
        return data.signedUrl
    })().finally(() => pending.delete(path))

    pending.set(path, job)
    return job
}

// call when an exam opens, so the pictures are already in the browser if the connection drops
export async function preloadQuestionImages(paths) {
    const list = [...new Set((paths ?? []).filter(Boolean))]
    if (list.length === 0) return
    try {
        const { data } = await supabase.storage.from(BUCKET).createSignedUrls(list, SIGN_SECONDS)
        for (const item of data ?? []) {
            if (!item.signedUrl) continue
            urlCache.set(item.path, { url: item.signedUrl, expires: Date.now() + SIGN_SECONDS * 1000 })
            new Image().src = item.signedUrl
        }
    } catch (err) {
        console.error("Picture preload:", err)
    }
}