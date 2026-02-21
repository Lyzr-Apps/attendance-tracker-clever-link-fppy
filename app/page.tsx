'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { callAIAgent, AIAgentResponse } from '@/lib/aiAgent'
import { cn } from '@/lib/utils'
import { FiGrid, FiUserPlus, FiList, FiBarChart2, FiSend, FiChevronLeft, FiChevronRight, FiUsers, FiUserCheck, FiUserX, FiAlertCircle, FiCheckCircle, FiFilter, FiActivity, FiTrendingUp, FiFileText } from 'react-icons/fi'

// --- Constants ---
const AGENT_ID = '699964be0fc64800c899bc58'
const STORAGE_KEY_RECORDS = 'attendanceiq_records'
const STORAGE_KEY_EMPLOYEES = 'attendanceiq_employees'

// --- Types ---
interface Employee {
  id: string
  name: string
}

interface AttendanceRecord {
  id: string
  employeeName: string
  date: string
  status: 'Present' | 'Absent' | 'Late' | 'Half-day'
  notes?: string
}

interface AgentMetrics {
  total_employees: number
  average_attendance_rate: string
  total_present: number
  total_absent: number
  total_late: number
}

interface AgentPattern {
  type: string
  description: string
  affected_employees: string[]
}

interface AgentAnalysis {
  summary?: string
  report?: string
  metrics?: AgentMetrics
  patterns?: AgentPattern[]
  recommendations?: string[]
}

interface ChatMessage {
  id: string
  role: 'user' | 'agent'
  text: string
  analysis?: AgentAnalysis
  timestamp: string
}

type NavScreen = 'dashboard' | 'log' | 'records' | 'analytics'

// --- Helpers ---
function generateId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
}

function formatDateDisplay(dateStr: string): string {
  if (!dateStr) return ''
  const parts = dateStr.split('-')
  if (parts.length !== 3) return dateStr
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const monthIdx = parseInt(parts[1], 10) - 1
  return `${months[monthIdx] ?? parts[1]} ${parseInt(parts[2], 10)}, ${parts[0]}`
}

function getTodayString(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getDateNDaysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const SAMPLE_EMPLOYEES: Employee[] = [
  { id: '1', name: 'Alice Johnson' },
  { id: '2', name: 'Bob Smith' },
  { id: '3', name: 'Carol Williams' },
  { id: '4', name: 'David Brown' },
  { id: '5', name: 'Eva Martinez' },
]

function generateSampleRecords(): AttendanceRecord[] {
  const statuses: ('Present' | 'Absent' | 'Late' | 'Half-day')[] = ['Present', 'Absent', 'Late', 'Half-day']
  const weights = [0.65, 0.12, 0.13, 0.10]
  const records: AttendanceRecord[] = []
  const notesPool = ['', '', '', 'Doctor appointment', 'Traffic delay', 'Personal errand', 'Working from home partial', 'Family emergency']

  for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
    const dateStr = getDateNDaysAgo(dayOffset)
    const dayOfWeek = new Date(dateStr + 'T12:00:00').getDay()
    if (dayOfWeek === 0 || dayOfWeek === 6) continue

    for (const emp of SAMPLE_EMPLOYEES) {
      const r = Math.random()
      let cumulative = 0
      let status: 'Present' | 'Absent' | 'Late' | 'Half-day' = 'Present'
      for (let i = 0; i < statuses.length; i++) {
        cumulative += weights[i]
        if (r < cumulative) {
          status = statuses[i]
          break
        }
      }

      const noteIdx = status !== 'Present' ? Math.floor(Math.random() * notesPool.length) : 0

      records.push({
        id: generateId(),
        employeeName: emp.name,
        date: dateStr,
        status,
        notes: notesPool[noteIdx] || undefined,
      })
    }
  }

  return records.sort((a, b) => b.date.localeCompare(a.date))
}

// --- Markdown Renderer ---
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">{part}</strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-semibold text-sm mt-2 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-semibold text-base mt-2 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-bold text-lg mt-3 mb-1">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm leading-relaxed">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm leading-relaxed">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

// --- Status Badge ---
function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    Present: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    Absent: 'bg-red-100 text-red-700 border-red-200',
    Late: 'bg-amber-100 text-amber-700 border-amber-200',
    'Half-day': 'bg-blue-100 text-blue-700 border-blue-200',
  }
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 text-xs font-medium border', colors[status] ?? 'bg-gray-100 text-gray-700 border-gray-200')}>
      {status}
    </span>
  )
}

// --- Pattern Badge ---
function PatternBadge({ type }: { type: string }) {
  const label = type.replace(/_/g, ' ')
  const colors: Record<string, string> = {
    absenteeism: 'bg-red-50 text-red-600 border-red-200',
    tardiness: 'bg-amber-50 text-amber-600 border-amber-200',
    perfect_attendance: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  }
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 text-xs font-medium border capitalize', colors[type] ?? 'bg-gray-50 text-gray-600 border-gray-200')}>
      {label}
    </span>
  )
}

// --- Error Boundary ---
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button onClick={() => this.setState({ hasError: false, error: '' })} className="px-4 py-2 bg-primary text-primary-foreground text-sm">
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// --- Agent Response Renderer ---
function AgentResponseCard({ analysis }: { analysis: AgentAnalysis }) {
  const metrics = analysis?.metrics
  const patterns = Array.isArray(analysis?.patterns) ? analysis.patterns : []
  const recommendations = Array.isArray(analysis?.recommendations) ? analysis.recommendations : []

  return (
    <div className="space-y-3">
      {analysis?.summary && (
        <div className="border border-border bg-background p-3">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Summary</h4>
          <p className="text-sm text-foreground leading-snug">{analysis.summary}</p>
        </div>
      )}

      {metrics && (
        <div className="grid grid-cols-2 gap-2">
          <div className="border border-border bg-background p-2">
            <div className="text-xs text-muted-foreground">Employees</div>
            <div className="text-lg font-semibold text-foreground">{metrics.total_employees ?? 0}</div>
          </div>
          <div className="border border-border bg-background p-2">
            <div className="text-xs text-muted-foreground">Avg Rate</div>
            <div className="text-lg font-semibold text-primary">{metrics.average_attendance_rate ?? 'N/A'}</div>
          </div>
          <div className="border border-border bg-background p-2">
            <div className="text-xs text-muted-foreground">Present</div>
            <div className="text-lg font-semibold text-emerald-600">{metrics.total_present ?? 0}</div>
          </div>
          <div className="border border-border bg-background p-2">
            <div className="text-xs text-muted-foreground">Absent</div>
            <div className="text-lg font-semibold text-red-600">{metrics.total_absent ?? 0}</div>
          </div>
          <div className="border border-border bg-background p-2 col-span-2">
            <div className="text-xs text-muted-foreground">Late</div>
            <div className="text-lg font-semibold text-amber-600">{metrics.total_late ?? 0}</div>
          </div>
        </div>
      )}

      {analysis?.report && (
        <div className="border border-border bg-background p-3">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Report</h4>
          {renderMarkdown(analysis.report)}
        </div>
      )}

      {patterns.length > 0 && (
        <div className="border border-border bg-background p-3">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Patterns</h4>
          <div className="space-y-2">
            {patterns.map((p, idx) => (
              <div key={idx} className="border border-border p-2 bg-card">
                <div className="flex items-center gap-2 mb-1">
                  <PatternBadge type={p?.type ?? 'unknown'} />
                </div>
                <p className="text-sm text-foreground">{p?.description ?? ''}</p>
                {Array.isArray(p?.affected_employees) && p.affected_employees.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {p.affected_employees.map((emp, eIdx) => (
                      <span key={eIdx} className="text-xs bg-muted px-1.5 py-0.5 text-muted-foreground">{emp}</span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {recommendations.length > 0 && (
        <div className="border border-border bg-background p-3">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Recommendations</h4>
          <ul className="space-y-1">
            {recommendations.map((rec, idx) => (
              <li key={idx} className="flex items-start gap-2 text-sm text-foreground">
                <FiCheckCircle className="w-3.5 h-3.5 text-primary mt-0.5 flex-shrink-0" />
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// --- Sidebar ---
function AppSidebar({ active, onNavigate }: { active: NavScreen; onNavigate: (s: NavScreen) => void }) {
  const items: { key: NavScreen; label: string; icon: React.ReactNode }[] = [
    { key: 'dashboard', label: 'Dashboard', icon: <FiGrid className="w-4 h-4" /> },
    { key: 'log', label: 'Log Attendance', icon: <FiUserPlus className="w-4 h-4" /> },
    { key: 'records', label: 'Records', icon: <FiList className="w-4 h-4" /> },
    { key: 'analytics', label: 'Analytics', icon: <FiBarChart2 className="w-4 h-4" /> },
  ]

  return (
    <aside className="w-56 flex-shrink-0 border-r border-border h-screen flex flex-col" style={{ backgroundColor: 'hsl(220 14% 95%)' }}>
      <div className="px-4 py-4 border-b border-border">
        <h1 className="text-base font-semibold text-foreground tracking-tight">AttendanceIQ</h1>
      </div>
      <nav className="flex-1 py-2 px-2 space-y-0.5">
        {items.map((item) => (
          <button
            key={item.key}
            onClick={() => onNavigate(item.key)}
            className={cn(
              'w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium transition-colors',
              active === item.key
                ? 'bg-primary text-primary-foreground'
                : 'text-foreground hover:bg-muted'
            )}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </nav>
      <div className="px-3 py-3 border-t border-border">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <FiActivity className="w-3.5 h-3.5" />
          <span>Agent: Attendance Analytics</span>
        </div>
        <div className="flex items-center gap-1.5 mt-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span className="text-xs text-muted-foreground">Online</span>
        </div>
      </div>
    </aside>
  )
}

// --- Dashboard Screen ---
function DashboardScreen({ records, onNavigate }: { records: AttendanceRecord[]; onNavigate: (s: NavScreen) => void }) {
  const [todayDate, setTodayDate] = useState('')

  useEffect(() => {
    setTodayDate(getTodayString())
  }, [])

  const todayRecords = useMemo(() => {
    if (!todayDate) return []
    return records.filter((r) => r.date === todayDate)
  }, [records, todayDate])

  const totalEmployees = SAMPLE_EMPLOYEES.length
  const presentToday = todayRecords.filter((r) => r.status === 'Present').length
  const absentToday = todayRecords.filter((r) => r.status === 'Absent').length
  const lateToday = todayRecords.filter((r) => r.status === 'Late').length
  const attendanceRate = todayRecords.length > 0
    ? Math.round(((presentToday + lateToday) / todayRecords.length) * 100)
    : 0

  const recentRecords = records.slice(0, 10)

  const statCards = [
    { label: 'Total Employees', value: totalEmployees, icon: <FiUsers className="w-5 h-5 text-primary" />, color: 'text-foreground' },
    { label: 'Present Today', value: presentToday, icon: <FiUserCheck className="w-5 h-5 text-emerald-600" />, color: 'text-emerald-600' },
    { label: 'Absent Today', value: absentToday, icon: <FiUserX className="w-5 h-5 text-red-600" />, color: 'text-red-600' },
    { label: 'Attendance Rate', value: `${attendanceRate}%`, icon: <FiTrendingUp className="w-5 h-5 text-primary" />, color: 'text-primary' },
  ]

  return (
    <div className="p-5 space-y-4 overflow-y-auto flex-1">
      <div className="grid grid-cols-4 gap-3">
        {statCards.map((card, idx) => (
          <div key={idx} className="border border-border bg-card p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground font-medium">{card.label}</span>
              {card.icon}
            </div>
            <div className={cn('text-2xl font-semibold', card.color)}>{card.value}</div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">Recent Activity</h3>
        <button
          onClick={() => onNavigate('log')}
          className="text-xs font-medium text-primary-foreground bg-primary px-3 py-1.5 hover:opacity-90 transition-opacity"
        >
          Log Attendance
        </button>
      </div>

      <div className="border border-border bg-card">
        {recentRecords.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            No attendance records yet. Start by logging attendance.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Employee</th>
                <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Date</th>
                <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Status</th>
                <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Notes</th>
              </tr>
            </thead>
            <tbody>
              {recentRecords.map((rec) => (
                <tr key={rec.id} className="border-b border-border last:border-b-0 hover:bg-muted/30">
                  <td className="px-3 py-2 text-foreground font-medium">{rec.employeeName}</td>
                  <td className="px-3 py-2 text-muted-foreground">{formatDateDisplay(rec.date)}</td>
                  <td className="px-3 py-2"><StatusBadge status={rec.status} /></td>
                  <td className="px-3 py-2 text-muted-foreground text-xs">{rec.notes ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// --- Log Attendance Screen ---
function LogAttendanceScreen({ employees, onAddRecord, onAddEmployee }: {
  employees: Employee[]
  onAddRecord: (rec: AttendanceRecord) => void
  onAddEmployee: (emp: Employee) => void
}) {
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedEmployees, setSelectedEmployees] = useState<{ empId: string; empName: string; status: 'Present' | 'Absent' | 'Late' | 'Half-day' }[]>([])
  const [notes, setNotes] = useState('')
  const [newEmployeeName, setNewEmployeeName] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [selectAll, setSelectAll] = useState(false)

  useEffect(() => {
    setSelectedDate(getTodayString())
  }, [])

  const handleToggleEmployee = (emp: Employee) => {
    setSelectedEmployees((prev) => {
      const exists = prev.find((e) => e.empId === emp.id)
      if (exists) {
        return prev.filter((e) => e.empId !== emp.id)
      }
      return [...prev, { empId: emp.id, empName: emp.name, status: 'Present' as const }]
    })
  }

  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedEmployees([])
      setSelectAll(false)
    } else {
      setSelectedEmployees(employees.map((e) => ({ empId: e.id, empName: e.name, status: 'Present' as const })))
      setSelectAll(true)
    }
  }

  const handleStatusChange = (empId: string, status: 'Present' | 'Absent' | 'Late' | 'Half-day') => {
    setSelectedEmployees((prev) =>
      prev.map((e) => (e.empId === empId ? { ...e, status } : e))
    )
  }

  const handleSubmit = () => {
    if (!selectedDate || selectedEmployees.length === 0) return
    const count = selectedEmployees.length
    selectedEmployees.forEach((e) => {
      onAddRecord({
        id: generateId(),
        employeeName: e.empName,
        date: selectedDate,
        status: e.status,
        notes: notes || undefined,
      })
    })
    setSelectedEmployees([])
    setNotes('')
    setSelectAll(false)
    setSuccessMsg(`Attendance logged for ${count} employee(s) on ${formatDateDisplay(selectedDate)}`)
    setTimeout(() => setSuccessMsg(''), 4000)
  }

  const handleAddEmployee = () => {
    if (!newEmployeeName.trim()) return
    onAddEmployee({ id: generateId(), name: newEmployeeName.trim() })
    setNewEmployeeName('')
  }

  const statusOptions: ('Present' | 'Absent' | 'Late' | 'Half-day')[] = ['Present', 'Absent', 'Late', 'Half-day']

  return (
    <div className="p-5 overflow-y-auto flex-1">
      <div className="max-w-2xl mx-auto space-y-4">
        {successMsg && (
          <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 text-emerald-700 px-3 py-2 text-sm">
            <FiCheckCircle className="w-4 h-4 flex-shrink-0" />
            {successMsg}
          </div>
        )}

        <div className="border border-border bg-card p-4 space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Attendance Date</h3>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-full border border-border bg-background text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        <div className="border border-border bg-card p-4 space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Add Employee</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={newEmployeeName}
              onChange={(e) => setNewEmployeeName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddEmployee() }}
              placeholder="Enter employee name"
              className="flex-1 border border-border bg-background text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <button
              onClick={handleAddEmployee}
              disabled={!newEmployeeName.trim()}
              className="px-3 py-2 bg-secondary text-secondary-foreground text-sm font-medium hover:opacity-80 disabled:opacity-40 transition-opacity"
            >
              Add
            </button>
          </div>
        </div>

        <div className="border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Select Employees and Status</h3>
            <button onClick={handleSelectAll} className="text-xs text-primary font-medium hover:underline">
              {selectAll ? 'Deselect All' : 'Select All'}
            </button>
          </div>

          <div className="space-y-1">
            {employees.map((emp) => {
              const selected = selectedEmployees.find((e) => e.empId === emp.id)
              return (
                <div key={emp.id} className={cn('border p-2 transition-colors', selected ? 'border-primary bg-blue-50/50' : 'border-border')}>
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={!!selected}
                      onChange={() => handleToggleEmployee(emp)}
                      className="w-3.5 h-3.5"
                    />
                    <span className="text-sm text-foreground font-medium flex-1">{emp.name}</span>
                  </div>
                  {selected && (
                    <div className="flex gap-1 mt-2 ml-6">
                      {statusOptions.map((st) => {
                        const isActive = selected.status === st
                        let activeClass = 'border-border text-muted-foreground hover:bg-muted'
                        if (isActive) {
                          if (st === 'Present') activeClass = 'bg-emerald-100 border-emerald-300 text-emerald-700'
                          else if (st === 'Absent') activeClass = 'bg-red-100 border-red-300 text-red-700'
                          else if (st === 'Late') activeClass = 'bg-amber-100 border-amber-300 text-amber-700'
                          else activeClass = 'bg-blue-100 border-blue-300 text-blue-700'
                        }
                        return (
                          <button
                            key={st}
                            onClick={() => handleStatusChange(emp.id, st)}
                            className={cn('text-xs px-2 py-1 border transition-colors', activeClass)}
                          >
                            {st}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="border border-border bg-card p-4 space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Notes (optional)</h3>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add any notes for this batch..."
            rows={3}
            className="w-full border border-border bg-background text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring resize-none"
          />
        </div>

        <button
          onClick={handleSubmit}
          disabled={!selectedDate || selectedEmployees.length === 0}
          className="w-full py-2.5 bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity"
        >
          Submit Attendance ({selectedEmployees.length} selected)
        </button>
      </div>
    </div>
  )
}

// --- Records Screen ---
function RecordsScreen({ records }: { records: AttendanceRecord[] }) {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [filterEmployee, setFilterEmployee] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [sortColumn, setSortColumn] = useState<'employeeName' | 'date' | 'status'>('date')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [currentPage, setCurrentPage] = useState(0)
  const perPage = 10

  const filtered = useMemo(() => {
    let result = [...records]
    if (dateFrom) result = result.filter((r) => r.date >= dateFrom)
    if (dateTo) result = result.filter((r) => r.date <= dateTo)
    if (filterEmployee) result = result.filter((r) => r.employeeName === filterEmployee)
    if (filterStatus) result = result.filter((r) => r.status === filterStatus)

    result.sort((a, b) => {
      const valA = a[sortColumn]
      const valB = b[sortColumn]
      if (valA < valB) return sortDir === 'asc' ? -1 : 1
      if (valA > valB) return sortDir === 'asc' ? 1 : -1
      return 0
    })
    return result
  }, [records, dateFrom, dateTo, filterEmployee, filterStatus, sortColumn, sortDir])

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage))
  const paged = filtered.slice(currentPage * perPage, (currentPage + 1) * perPage)

  const handleSort = (col: 'employeeName' | 'date' | 'status') => {
    if (sortColumn === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortColumn(col)
      setSortDir('asc')
    }
    setCurrentPage(0)
  }

  const handleClear = () => {
    setDateFrom('')
    setDateTo('')
    setFilterEmployee('')
    setFilterStatus('')
    setCurrentPage(0)
  }

  const uniqueEmployees = useMemo(() => {
    const names = Array.from(new Set(records.map((r) => r.employeeName)))
    return names.sort()
  }, [records])

  return (
    <div className="p-5 overflow-y-auto flex-1 space-y-3">
      <div className="border border-border bg-card p-3">
        <div className="flex items-center gap-2 flex-wrap">
          <FiFilter className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          <div className="flex items-center gap-1">
            <label className="text-xs text-muted-foreground">From:</label>
            <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setCurrentPage(0) }} className="border border-border bg-background text-foreground text-xs px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring" />
          </div>
          <div className="flex items-center gap-1">
            <label className="text-xs text-muted-foreground">To:</label>
            <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setCurrentPage(0) }} className="border border-border bg-background text-foreground text-xs px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring" />
          </div>
          <select value={filterEmployee} onChange={(e) => { setFilterEmployee(e.target.value); setCurrentPage(0) }} className="border border-border bg-background text-foreground text-xs px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring">
            <option value="">All Employees</option>
            {uniqueEmployees.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(0) }} className="border border-border bg-background text-foreground text-xs px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring">
            <option value="">All Status</option>
            <option value="Present">Present</option>
            <option value="Absent">Absent</option>
            <option value="Late">Late</option>
            <option value="Half-day">Half-day</option>
          </select>
          <button onClick={() => setCurrentPage(0)} className="text-xs px-2 py-1 bg-primary text-primary-foreground font-medium hover:opacity-90">Apply</button>
          <button onClick={handleClear} className="text-xs px-2 py-1 border border-border text-muted-foreground font-medium hover:bg-muted">Clear</button>
        </div>
      </div>

      <div className="border border-border bg-card">
        {paged.length === 0 ? (
          <div className="p-8 text-center">
            <FiList className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No attendance records found. Start by logging attendance.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th onClick={() => handleSort('employeeName')} className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground">
                  Employee {sortColumn === 'employeeName' ? (sortDir === 'asc' ? ' ^' : ' v') : ''}
                </th>
                <th onClick={() => handleSort('date')} className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground">
                  Date {sortColumn === 'date' ? (sortDir === 'asc' ? ' ^' : ' v') : ''}
                </th>
                <th onClick={() => handleSort('status')} className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground">
                  Status {sortColumn === 'status' ? (sortDir === 'asc' ? ' ^' : ' v') : ''}
                </th>
                <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground">Notes</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((rec) => (
                <tr key={rec.id} className="border-b border-border last:border-b-0 hover:bg-muted/30">
                  <td className="px-3 py-2 text-foreground font-medium">{rec.employeeName}</td>
                  <td className="px-3 py-2 text-muted-foreground">{formatDateDisplay(rec.date)}</td>
                  <td className="px-3 py-2"><StatusBadge status={rec.status} /></td>
                  <td className="px-3 py-2 text-muted-foreground text-xs">{rec.notes ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {filtered.length > perPage && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Showing {currentPage * perPage + 1}-{Math.min((currentPage + 1) * perPage, filtered.length)} of {filtered.length}</span>
          <div className="flex items-center gap-1">
            <button onClick={() => setCurrentPage((p) => Math.max(0, p - 1))} disabled={currentPage === 0} className="p-1 border border-border hover:bg-muted disabled:opacity-30">
              <FiChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2">Page {currentPage + 1} / {totalPages}</span>
            <button onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))} disabled={currentPage >= totalPages - 1} className="p-1 border border-border hover:bg-muted disabled:opacity-30">
              <FiChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// --- Analytics Screen ---
function AnalyticsScreen({ records }: { records: AttendanceRecord[] }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const chatEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const sendToAgent = useCallback(async (userQuery: string) => {
    if (!userQuery.trim() || loading) return
    setErrorMsg('')

    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      text: userQuery,
      timestamp: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, userMsg])
    setInputText('')
    setLoading(true)

    try {
      const attendanceContext = records.length > 0
        ? `Here is the attendance data (${records.length} records):\n${JSON.stringify(records.slice(0, 200))}\n\n`
        : 'No attendance records are available yet.\n\n'

      const message = `${attendanceContext}User query: ${userQuery}`
      const result: AIAgentResponse = await callAIAgent(message, AGENT_ID)

      if (result.success) {
        let agentData = result?.response?.result
        let parsed: AgentAnalysis = {}

        if (typeof agentData === 'string') {
          try {
            const jsonParsed = JSON.parse(agentData)
            if (jsonParsed?.result && typeof jsonParsed.result === 'object') {
              parsed = jsonParsed.result as AgentAnalysis
            } else {
              parsed = jsonParsed as AgentAnalysis
            }
          } catch {
            parsed = { summary: agentData, report: agentData }
          }
        } else if (agentData && typeof agentData === 'object') {
          if (agentData.result && typeof agentData.result === 'object') {
            parsed = agentData.result as AgentAnalysis
          } else {
            parsed = agentData as AgentAnalysis
          }
        }

        const agentMsg: ChatMessage = {
          id: generateId(),
          role: 'agent',
          text: parsed?.summary ?? parsed?.report ?? 'Analysis complete.',
          analysis: parsed,
          timestamp: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, agentMsg])
      } else {
        const errText = result?.error ?? 'Failed to get response from the agent.'
        setErrorMsg(errText)
        const errMsg: ChatMessage = {
          id: generateId(),
          role: 'agent',
          text: errText,
          timestamp: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, errMsg])
      }
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Network error'
      setErrorMsg(errText)
      const errMsg: ChatMessage = {
        id: generateId(),
        role: 'agent',
        text: `Error: ${errText}`,
        timestamp: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, errMsg])
    } finally {
      setLoading(false)
    }
  }, [records, loading])

  const suggestedPrompts = [
    'Monthly Report',
    'Absenteeism Trends',
    'Top Attendees',
    'Weekly Summary',
  ]

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <div className="px-5 py-3 border-b border-border bg-card flex items-center gap-2 flex-wrap">
        {suggestedPrompts.map((prompt) => (
          <button
            key={prompt}
            onClick={() => sendToAgent(prompt)}
            disabled={loading}
            className="text-xs px-3 py-1.5 border border-border text-foreground font-medium hover:bg-muted disabled:opacity-40 transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {messages.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <FiBarChart2 className="w-10 h-10 text-muted-foreground mb-3" />
            <h3 className="text-sm font-semibold text-foreground mb-1">Attendance Analytics</h3>
            <p className="text-xs text-muted-foreground max-w-sm">
              Ask questions about your attendance data, generate reports, identify patterns, or get recommendations. Select a suggested prompt above or type your own question below.
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[80%]', msg.role === 'user' ? 'bg-primary text-primary-foreground px-4 py-2' : 'border border-border bg-card px-4 py-3 w-full max-w-2xl')}>
              {msg.role === 'user' ? (
                <p className="text-sm">{msg.text}</p>
              ) : (
                <div>
                  {msg.analysis && (msg.analysis.summary || msg.analysis.metrics || (Array.isArray(msg.analysis.patterns) && msg.analysis.patterns.length > 0) || (Array.isArray(msg.analysis.recommendations) && msg.analysis.recommendations.length > 0)) ? (
                    <AgentResponseCard analysis={msg.analysis} />
                  ) : (
                    <div className="text-sm text-foreground">{renderMarkdown(msg.text)}</div>
                  )}
                </div>
              )}
              <div className={cn('text-[10px] mt-1', msg.role === 'user' ? 'text-primary-foreground/70 text-right' : 'text-muted-foreground')}>
                {msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
              </div>
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="border border-border bg-card px-4 py-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                Analyzing attendance data...
              </div>
            </div>
          </div>
        )}

        {errorMsg && !loading && (
          <div className="flex items-center gap-2 border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-xs">
            <FiAlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
            {errorMsg}
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      <div className="px-5 py-3 border-t border-border bg-card">
        <div className="flex gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendToAgent(inputText) } }}
            placeholder="Ask about attendance data..."
            disabled={loading}
            className="flex-1 border border-border bg-background text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
          />
          <button
            onClick={() => sendToAgent(inputText)}
            disabled={loading || !inputText.trim()}
            className="px-3 py-2 bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center gap-1.5"
          >
            <FiSend className="w-3.5 h-3.5" />
            Send
          </button>
          <button
            onClick={() => sendToAgent('Generate a comprehensive attendance report with all metrics, patterns, and recommendations.')}
            disabled={loading}
            className="px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center gap-1.5"
            style={{ backgroundColor: 'hsl(160, 65%, 40%)' }}
          >
            <FiFileText className="w-3.5 h-3.5" />
            Generate Report
          </button>
        </div>
      </div>
    </div>
  )
}

// --- Sample Data Toggle ---
function SampleDataToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground">Sample Data</span>
      <button
        onClick={onToggle}
        className={cn('relative w-8 h-4 rounded-full transition-colors', enabled ? 'bg-primary' : 'bg-muted')}
        role="switch"
        aria-checked={enabled}
      >
        <span
          className="absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all"
          style={{ left: enabled ? '18px' : '2px' }}
        />
      </button>
    </div>
  )
}

// === MAIN PAGE ===
export default function Page() {
  const [screen, setScreen] = useState<NavScreen>('dashboard')
  const [employees, setEmployees] = useState<Employee[]>([])
  const [records, setRecords] = useState<AttendanceRecord[]>([])
  const [initialized, setInitialized] = useState(false)
  const [sampleDataOn, setSampleDataOn] = useState(false)

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const storedEmps = localStorage.getItem(STORAGE_KEY_EMPLOYEES)
      const storedRecs = localStorage.getItem(STORAGE_KEY_RECORDS)

      if (storedEmps && storedRecs) {
        const parsedEmps = JSON.parse(storedEmps)
        const parsedRecs = JSON.parse(storedRecs)
        if (Array.isArray(parsedEmps) && parsedEmps.length > 0) {
          setEmployees(parsedEmps)
          setRecords(Array.isArray(parsedRecs) ? parsedRecs : [])
          setSampleDataOn(Array.isArray(parsedRecs) && parsedRecs.length > 0)
          setInitialized(true)
          return
        }
      }
    } catch {
      // fall through to defaults
    }

    // First time: seed sample data
    const sampleRecs = generateSampleRecords()
    setEmployees(SAMPLE_EMPLOYEES)
    setRecords(sampleRecs)
    setSampleDataOn(true)
    setInitialized(true)
  }, [])

  // Save to localStorage on change
  useEffect(() => {
    if (!initialized) return
    try {
      localStorage.setItem(STORAGE_KEY_EMPLOYEES, JSON.stringify(employees))
      localStorage.setItem(STORAGE_KEY_RECORDS, JSON.stringify(records))
    } catch {
      // storage full or unavailable
    }
  }, [employees, records, initialized])

  const handleAddRecord = useCallback((rec: AttendanceRecord) => {
    setRecords((prev) => [rec, ...prev])
  }, [])

  const handleAddEmployee = useCallback((emp: Employee) => {
    setEmployees((prev) => [...prev, emp])
  }, [])

  const handleToggleSampleData = useCallback(() => {
    if (sampleDataOn) {
      setRecords([])
      setEmployees(SAMPLE_EMPLOYEES)
      setSampleDataOn(false)
    } else {
      const sampleRecs = generateSampleRecords()
      setEmployees(SAMPLE_EMPLOYEES)
      setRecords(sampleRecs)
      setSampleDataOn(true)
    }
  }, [sampleDataOn])

  const [todayDisplay, setTodayDisplay] = useState('')
  useEffect(() => {
    const d = new Date()
    const options: Intl.DateTimeFormatOptions = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }
    setTodayDisplay(d.toLocaleDateString('en-US', options))
  }, [])

  if (!initialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          Loading...
        </div>
      </div>
    )
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground font-sans flex" style={{ lineHeight: '1.3', letterSpacing: '0em' }}>
        <AppSidebar active={screen} onNavigate={setScreen} />
        <div className="flex-1 flex flex-col overflow-hidden">
          <header className="h-12 border-b border-border bg-card flex items-center justify-between px-5 flex-shrink-0">
            <h2 className="text-sm font-semibold text-foreground">
              {screen === 'dashboard' && 'Dashboard'}
              {screen === 'log' && 'Log Attendance'}
              {screen === 'records' && 'Attendance Records'}
              {screen === 'analytics' && 'Analytics'}
            </h2>
            <div className="flex items-center gap-4">
              <span className="text-xs text-muted-foreground hidden md:inline">{todayDisplay}</span>
              <SampleDataToggle enabled={sampleDataOn} onToggle={handleToggleSampleData} />
              <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center">
                <FiUsers className="w-3.5 h-3.5 text-primary-foreground" />
              </div>
            </div>
          </header>

          {screen === 'dashboard' && (
            <DashboardScreen records={records} onNavigate={setScreen} />
          )}
          {screen === 'log' && (
            <LogAttendanceScreen
              employees={employees}
              onAddRecord={handleAddRecord}
              onAddEmployee={handleAddEmployee}
            />
          )}
          {screen === 'records' && (
            <RecordsScreen records={records} />
          )}
          {screen === 'analytics' && (
            <AnalyticsScreen records={records} />
          )}
        </div>
      </div>
    </ErrorBoundary>
  )
}
