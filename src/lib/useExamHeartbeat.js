"use client"
import { useEffect } from "react"
import { supabase } from "@/lib/supabase"

export function useExamHeartbeat(examId, enabled) {
  useEffect(() => {
    if (!enabled || !examId) return
    let active = false
    let switches = 0

    async function beat() {
      const a = active, s = switches
      active = false
      switches = 0
      try {
        const { error } = await supabase.rpc("attempt_heartbeat", {
          p_exam: examId, p_active: a, p_tab_switches: s,
        })
        if (error) throw error
      } catch {
        // keep the counts for the next beat (offline, etc.)
        active = active || a
        switches += s
      }
    }

    const markActive = () => { active = true }
    const onVisibility = () => {
      if (document.hidden) switches += 1
      beat() // report leaving or returning right away
    }

    const events = ["keydown", "pointerdown", "pointermove", "touchstart"]
    events.forEach((e) => window.addEventListener(e, markActive, { passive: true }))
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("online", beat)

    beat()
    const timer = setInterval(beat, 15000)

    return () => {
      clearInterval(timer)
      events.forEach((e) => window.removeEventListener(e, markActive))
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("online", beat)
    }
  }, [examId, enabled])
}