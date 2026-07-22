import { Layout } from "../layout/layout"
import { state } from "../services/state"
import { loadSchedule, type ScheduleItem } from "../services/scheduleService"
import {
  loadStaff,
  getDailyAttendance,
  isDailyAttendanceComplete,
  loadManualNotifications,
  loadFactoryShutdowns,
  type StaffMember,
  type FactoryShutdown,
} from "../services/staffService"
import {
  calculateFactoryStatus,
  checkStatusChange,
} from "../services/factoryStatusService"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(dateStr: string): string {
  if (!dateStr) return "-"
  const d = new Date(dateStr + "T00:00:00")
  if (isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

function getReviewDate(startDate: string): Date {
  const d = new Date(startDate + "T00:00:00")
  d.setMonth(d.getMonth() + 3)
  return d
}

// Colour coding for production cards based on progress
type CardStatus = "complete" | "inprogress" | "nearlydue" | "behind"

function getCardStatus(pct: number): CardStatus {
  if (pct >= 100) return "complete"
  if (pct >= 80) return "nearlydue"
  if (pct > 0) return "inprogress"
  return "behind"
}

function statusLabel(s: CardStatus): string {
  switch (s) {
    case "complete": return "COMPLETE"
    case "inprogress": return "IN PROGRESS"
    case "nearlydue": return "NEARLY DUE"
    case "behind": return "BEHIND SCHEDULE"
  }
}

// ---------------------------------------------------------------------------
// Main render
// ---------------------------------------------------------------------------

export function renderFactoryDisplay(): HTMLElement {
  const content = document.createElement("div")
  const staff = loadStaff()
  const today = new Date()
  const todayStr = today.toISOString().split("T")[0]

  // Calculate factory status (for compact action required message)
  const statusResult = calculateFactoryStatus()
  checkStatusChange(statusResult)

  // Schedule data
  const scheduleItems = loadSchedule()
  const totalScheduled = scheduleItems.reduce((t, s) => t + s.scheduled_qty, 0)
  const totalShipped = scheduleItems.reduce((t, s) => t + s.shipped_qty, 0)
  const schedulePct = totalScheduled > 0 ? Math.min(100, Math.round((totalShipped / totalScheduled) * 100)) : 0
  const scheduleInfo = scheduleItems.length > 0 ? scheduleItems[0] : null
  const weekNumber = scheduleInfo?.weekNumber || "N/A"

  // Jobs complete today = cores where shipped >= scheduled
  const jobsCompleteToday = scheduleItems.filter(s => s.shipped_qty >= s.scheduled_qty && s.scheduled_qty > 0).length

  // Attendance data
  const dailyRecords = getDailyAttendance(todayStr)
  const present = staff.filter(m => dailyRecords[m.id]?.status === "In").length
  const late = staff.filter(m => dailyRecords[m.id]?.status === "Late").length
  const sick = staff.filter(m => dailyRecords[m.id]?.status === "Sick").length
  const onHoliday = 0
  const attendanceComplete = isDailyAttendanceComplete(todayStr)

  // Low stock (for ticker only)
  const lowStock = state.stock.filter(s => s.quantity <= 5)

  // Birthdays today (for ticker only)
  const birthdaysToday = staff.filter(m => {
    if (!m.birthday) return false
    const bday = new Date(m.birthday + "T00:00:00")
    return bday.getMonth() === today.getMonth() && bday.getDate() === today.getDate()
  })

  // Reviews due (for ticker only)
  const reviewsDue = staff.filter(m => {
    const reviewDate = getReviewDate(m.startDate)
    reviewDate.setHours(0, 0, 0, 0)
    const diffDays = Math.round((reviewDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    return diffDays >= 0 && diffDays <= 7
  })

  // Shutdowns (for ticker only)
  const shutdowns = loadFactoryShutdowns()
  const upcomingShutdown = shutdowns.find(s => {
    const shutdownStart = new Date(s.start_date + "T00:00:00")
    shutdownStart.setHours(0, 0, 0, 0)
    const diffDays = Math.round((shutdownStart.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    return diffDays >= 0 && diffDays <= 7
  })

  // Compact action required message (single line)
  const actionRequired = buildActionMessage(statusResult)

  // Sort schedule items: behind schedule first, then in progress, then nearly due, then complete
  const sortedItems = [...scheduleItems].sort((a, b) => {
    const pctA = a.scheduled_qty > 0 ? (a.shipped_qty / a.scheduled_qty) * 100 : 0
    const pctB = b.scheduled_qty > 0 ? (b.shipped_qty / b.scheduled_qty) * 100 : 0
    return pctA - pctB
  })

  content.innerHTML = `
    <div class="factory-display">
      <!-- Header -->
      <div class="factory-header">
        <div class="factory-logo">
          <img src="/New logo.webp" alt="CIC Logo" class="factory-logo-img" />
        </div>
        <div class="factory-header-center">
          <div class="factory-title">CIC Unit B Production Flow Manager</div>
          <div class="factory-action factory-action-${statusResult.status}">${actionRequired}</div>
        </div>
        <div class="factory-header-info">
          <div class="factory-week">Week ${weekNumber}</div>
          <div class="factory-date">${formatDate(todayStr)}</div>
          <div class="factory-time" id="liveClock">${today.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</div>
        </div>
      </div>

      <!-- Top Row: Jobs Complete Today, Schedule Progress, Today's Staff -->
      <div class="factory-top-row">
        <div class="factory-stat-card">
          <div class="factory-stat-label">Jobs Complete Today</div>
          <div class="factory-stat-value">${jobsCompleteToday}</div>
          <div class="factory-stat-sub">${scheduleItems.length} Total Scheduled</div>
        </div>
        <div class="factory-stat-card">
          <div class="factory-stat-label">Schedule Progress</div>
          <div class="factory-stat-value">${schedulePct}%</div>
          <div class="factory-stat-bar">
            <div class="factory-stat-bar-fill" style="width:${schedulePct}%;background:${schedulePct === 100 ? "var(--success)" : schedulePct >= 80 ? "var(--warning)" : schedulePct > 0 ? "var(--info)" : "var(--danger)"}"></div>
          </div>
        </div>
        <div class="factory-stat-card factory-stat-card-staff">
          <div class="factory-stat-label">Today's Staff</div>
          <div class="factory-staff-grid">
            <div class="factory-staff-stat"><span class="factory-staff-num present">${present}</span><span class="factory-staff-type">In</span></div>
            <div class="factory-staff-stat"><span class="factory-staff-num late">${late}</span><span class="factory-staff-type">Late</span></div>
            <div class="factory-staff-stat"><span class="factory-staff-num sick">${sick}</span><span class="factory-staff-type">Sick</span></div>
            <div class="factory-staff-stat"><span class="factory-staff-num holiday">${onHoliday}</span><span class="factory-staff-type">Hol</span></div>
          </div>
        </div>
      </div>

      <!-- Production Area -->
      <div class="production-area">
        <div class="production-area-header">
          <span class="production-area-title">Live Production Status</span>
          <span class="production-area-count">${sortedItems.length} Cores Scheduled</span>
        </div>
        <div class="production-grid">
          ${sortedItems.length > 0 ? sortedItems.map(item => renderProductionCard(item)).join("") : '<div class="production-empty">No scheduled cores. Import a schedule to begin.</div>'}
        </div>
      </div>

      <!-- News Ticker -->
      <div class="news-ticker-container">
        <div class="news-ticker-label">📢</div>
        <div class="news-ticker-wrapper">
          <div class="news-ticker-content" id="newsTicker">
            ${buildTickerContent(lowStock, birthdaysToday, upcomingShutdown, reviewsDue, attendanceComplete, jobsCompleteToday, schedulePct)}
          </div>
        </div>
      </div>
    </div>
  `

  // Live clock update
  setInterval(() => {
    const clockEl = content.querySelector("#liveClock")
    if (clockEl) {
      clockEl.textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    }
  }, 1000)

  // Auto-refresh every 30 seconds
  setInterval(() => {
    const app = document.querySelector<HTMLDivElement>("#app")!
    if (app.contains(content)) {
      app.replaceChildren(renderFactoryDisplay())
    }
  }, 30000)

  return Layout("", content)
}

// ---------------------------------------------------------------------------
// Production Card
// ---------------------------------------------------------------------------

function renderProductionCard(item: ScheduleItem): string {
  const required = item.scheduled_qty
  const shipped = item.shipped_qty
  const remaining = item.remaining
  const pct = required > 0 ? Math.min(100, Math.round((shipped / required) * 100)) : 0
  const status = getCardStatus(pct)

  return `
    <div class="prod-core-card prod-core-${status}">
      <div class="prod-core-header">
        <div class="prod-core-number">${item.core}</div>
        <div class="prod-core-status">${statusLabel(status)}</div>
      </div>
      <div class="prod-core-qty">
        <div class="prod-qty-row"><span class="prod-qty-label">Required:</span><span class="prod-qty-val">${required}</span></div>
        <div class="prod-qty-row"><span class="prod-qty-label">Shipped:</span><span class="prod-qty-val">${shipped}</span></div>
        <div class="prod-qty-row"><span class="prod-qty-label">Remaining:</span><span class="prod-qty-val remaining">${remaining}</span></div>
      </div>
      <div class="prod-core-bar">
        <div class="prod-core-bar-track">
          <div class="prod-core-bar-fill" style="width:${pct}%"></div>
        </div>
      </div>
      <div class="prod-core-pct">${pct}%</div>
    </div>
  `
}

// ---------------------------------------------------------------------------
// Action Message (compact, single line)
// ---------------------------------------------------------------------------

function buildActionMessage(statusResult: { status: string; label: string; reasons: string[] }): string {
  if (statusResult.status === "green") {
    return "✅ ALL SYSTEMS NORMAL — Production on schedule"
  }
  const reasons = statusResult.reasons.join(" • ")
  const icon = statusResult.status === "red" ? "🔴" : "🟠"
  return `${icon} ${statusResult.label}: ${reasons}`
}

// ---------------------------------------------------------------------------
// Ticker Content
// ---------------------------------------------------------------------------

function buildTickerContent(
  lowStock: any[],
  birthdaysToday: StaffMember[],
  upcomingShutdown: FactoryShutdown | undefined,
  reviewsDue: StaffMember[],
  attendanceComplete: boolean,
  jobsCompleteToday: number,
  schedulePct: number
): string {
  const items: string[] = []

  // Production progress
  items.push(`📊 Schedule Progress: ${schedulePct}% — ${jobsCompleteToday} job${jobsCompleteToday !== 1 ? "s" : ""} complete today`)

  // Birthdays
  if (birthdaysToday.length > 0) {
    items.push(`🎂 Happy Birthday to ${birthdaysToday.map(m => m.name).join(" & ")}`)
  }

  // Factory shutdowns
  if (upcomingShutdown) {
    const days = Math.max(0, Math.round((new Date(upcomingShutdown.start_date + "T00:00:00").getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)))
    items.push(`🏭 Factory Shutdown: ${upcomingShutdown.title} - ${days} day${days !== 1 ? "s" : ""} remaining`)
  }

  // Employment reviews
  if (reviewsDue.length > 0) {
    items.push(`📋 Employment Reviews Due: ${reviewsDue.map(m => m.name).join(", ")}`)
  }

  // Attendance
  if (!attendanceComplete) {
    items.push(`⚠️ Daily Attendance Not Completed - Please complete today's attendance register`)
  } else {
    items.push(`✅ Attendance Complete for Today`)
  }

  // Low stock
  if (lowStock.length > 0) {
    items.push(`⚠️ Low Stock Alert: ${lowStock.length} item${lowStock.length > 1 ? "s" : ""} below minimum - ${lowStock.map(s => s.core).join(", ")}`)
  }

  // Manual notifications
  const manualNotifs = loadManualNotifications()
  for (const notif of manualNotifs) {
    items.push(`📢 ${notif.message}`)
  }

  // General
  if (items.length === 0) {
    items.push("Welcome to CIC Unit B Production Flow Manager - All systems operational")
  }

  return items.map(item => `<span class="ticker-item">${item}</span>`).join("")
}