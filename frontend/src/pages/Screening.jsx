/**
 * Screening.jsx — Multimodal Cognitive Screening Workspace
 *
 * Features:
 *  1. Dynamic doctor profile from useAuthStore
 *  2. Real patient list from GET /api/patients + selector
 *  3. "New Screening" resets all state and opens questionnaire
 *  4. Audio upload → POST /api/sessions/:id/assess-audio → live metrics
 *  5. "Proceed" → PATCH session data → POST /screen → navigate to /reports
 */
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Activity, Mic, FileText, FileCheck, CheckCircle2, AlertCircle,
  User, Search, Upload, LayoutDashboard, Users, Brain,
  ChevronRight, Sparkles, Bell, Loader2, X, ChevronDown,
  LogOut, Clock, Radio,
} from 'lucide-react';

import api from '../api/axios';
import { useAuthStore } from '../store/authStore';

// ── helpers ───────────────────────────────────────────────────────────────────
/** Safely extract up to 2 uppercase initials from a name string.
 *  Never throws — handles null, undefined, empty, or non-string input. */
const initials = (name) => {
  if (!name || typeof name !== 'string') return 'CD';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => (w[0] ?? '').toUpperCase())
    .join('')
    || 'CD';
};

const EMPTY_QUALITY = {
  score: null, passed: null,
  metrics: { snr_db: null, silence_ratio: null, clipping_ratio: null },
  message: '',
};

const EMPTY_FORM = {
  orientation: '', registration: '', attention: '', recall: '', language: '',
};

const WAVEFORM_BARS = [
  25, 45, 65, 30, 85, 95, 60, 40, 75, 90,
  55, 35, 80, 100, 70, 45, 85, 60, 40, 90,
  50, 75, 95, 65, 30, 80, 55, 40, 70, 85,
  60, 90, 45, 75, 50, 85, 30, 65, 95, 40,
];

// ── Sub-components ────────────────────────────────────────────────────────────

/** Inline left-sidebar nav button */
function NavBtn({ icon: Icon, label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-semibold transition-all ${
        active
          ? 'bg-[#5C59E8] text-white shadow-md shadow-[#5C59E8]/20'
          : 'text-[#94A3B8] hover:text-[#1E1B4B] hover:bg-[#F8F9FD]'
      }`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      {label}
    </button>
  );
}

/** Single quality-gate check row */
function GateRow({ label, value, pass }) {
  const Icon = pass === false ? AlertCircle : CheckCircle2;
  const color = pass === false ? 'text-rose-500' : 'text-emerald-500';
  return (
    <div className="flex items-center justify-between p-3 bg-[#F8F9FD] rounded-2xl">
      <div className="flex items-center gap-3">
        <Icon className={`w-4 h-4 shrink-0 ${color}`} />
        <span className="text-xs font-semibold text-[#1E1B4B]">{label}</span>
      </div>
      <span className="text-xs font-bold text-[#5C59E8]">{value ?? '—'}</span>
    </div>
  );
}

/** MMSE sub-scale input */
function ScoreInput({ id, label, max, value, onChange, disabled }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider mb-1">
        {label} <span className="text-[#C0BDFF] font-normal normal-case">/ {max}</span>
      </label>
      <input
        id={id}
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-[#1E1B4B] focus:outline-none focus:ring-2 focus:ring-[#5C59E8]/30 transition-all disabled:opacity-50"
        placeholder="0"
      />
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Main page
// ═════════════════════════════════════════════════════════════════════════════
export default function Screening() {
  const navigate    = useNavigate();
  const { state: routeState } = useLocation();
  const { user } = useAuthStore();
  const audioInputRef = useRef(null);

  // ── Patient state ─────────────────────────────────────────────────────────
  const [patients, setPatients] = useState([]);
  const [patientsLoading, setPatientsLoading] = useState(true);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [patientSearch, setPatientSearch] = useState('');
  const [showPatientDropdown, setShowPatientDropdown] = useState(false);

  // ── Session state ─────────────────────────────────────────────────────────
  const [sessionId, setSessionId] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(false);

  // ── Audio / quality state ─────────────────────────────────────────────────
  const [audioFile, setAudioFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [qualityData, setQualityData] = useState(EMPTY_QUALITY);
  const [audioError, setAudioError] = useState('');

  // ── Questionnaire state ───────────────────────────────────────────────────
  const [showQuestionnaire, setShowQuestionnaire] = useState(false);
  const [formScores, setFormScores] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  // ── Fusion / screening state ──────────────────────────────────────────────
  const [screeningResult, setScreeningResult] = useState(null);
  const [isScreening, setIsScreening] = useState(false);
  const [screeningError, setScreeningError] = useState('');

  // ── Misc ──────────────────────────────────────────────────────────────────
  const [headerSearch, setHeaderSearch] = useState('');
  // UI dropdown toggles
  const [showUserMenu,      setShowUserMenu]      = useState(false);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  // Live clock for the session info widget
  const [liveTime, setLiveTime] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setLiveTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // ── Doctor info ─────────────────────────────────────────────────────────────
  // All accesses are optional-chained so a null/unauthenticated user never crashes
  const doctorName     = user?.name     || 'Dr. Clinician';
  const doctorRole     = user?.role     || 'physician';
  const doctorInitials = initials(doctorName);

  // ── Safe date/time formatter ────────────────────────────────────────────────
  // Wraps Intl calls so a locale-API failure can never cause a render crash.
  const safeFormatDate = (date) => {
    try {
      return (date instanceof Date && !isNaN(date))
        ? date.toLocaleDateString('en-GB', {
            weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
          })
        : '';
    } catch { return ''; }
  };
  const safeFormatTime = (date) => {
    try {
      return (date instanceof Date && !isNaN(date))
        ? date.toLocaleTimeString('en-GB', {
            hour: '2-digit', minute: '2-digit', second: '2-digit',
          })
        : '--:--:--';
    } catch { return '--:--:--'; }
  };

  // ── Load patient list ─────────────────────────────────────────────────────
  useEffect(() => {
    api.get('/patients')
      .then((r) => {
        const list = r.data.patients ?? [];
        setPatients(list);

        // If navigated here from PatientsPage with a pre-selected patient,
        // apply that patient; otherwise fall back to the first in the list.
        const preselected = routeState?.preselectedPatient ?? (() => {
          try {
            const stored = localStorage.getItem('cdss-preselected-patient');
            return stored ? JSON.parse(stored) : null;
          } catch { return null; }
        })();

        if (preselected) {
          // Match by _id against the live list so we have a fresh object
          const match = list.find((p) => p._id === preselected._id) ?? preselected;
          setSelectedPatient(match);
          // Clear the localStorage preselection so it doesn't persist across navigations
          try { localStorage.removeItem('cdss-preselected-patient'); } catch { /* noop */ }
        } else if (list.length > 0) {
          setSelectedPatient(list[0]);
        }
      })
      .catch((err) => console.warn('Could not load patients:', err.message))
      .finally(() => setPatientsLoading(false));
  // routeState is stable after mount; eslint can ignore it safely
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Create a new Session in MongoDB whenever selected patient changes ──────
  const createSessionForPatient = useCallback(async (patient) => {
    if (!patient) return;
    setSessionLoading(true);
    try {
      const { data } = await api.post('/sessions', { patientId: patient._id });
      setSessionId(data.sessionId);
    } catch (err) {
      console.warn('Session create failed:', err.message);
      setSessionId(null);
    } finally {
      setSessionLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedPatient) createSessionForPatient(selectedPatient);
  }, [selectedPatient, createSessionForPatient]);

  // ── "New Screening" reset ─────────────────────────────────────────────────
  const handleNewScreening = () => {
    setAudioFile(null);
    setQualityData(EMPTY_QUALITY);
    setAudioError('');
    setFormScores(EMPTY_FORM);
    setFormError('');
    setScreeningResult(null);
    setScreeningError('');
    setShowQuestionnaire(true);   // open the form immediately
    if (selectedPatient) createSessionForPatient(selectedPatient);
  };

  // ── Audio upload → POST /api/sessions/:id/assess-audio ───────────────────
  const handleAudioUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioFile(file);
    setIsUploading(true);
    setAudioError('');
    setQualityData(EMPTY_QUALITY);

    if (!sessionId) {
      setAudioError('No active session. Select a patient first.');
      setIsUploading(false);
      return;
    }

    try {
      const formData = new FormData();
      formData.append('audio', file);

      const res = await api.post(`/sessions/${sessionId}/assess-audio`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 30000,
      });

      const q = res.data?.quality;
      if (q) {
        setQualityData({
          score: q.score,
          passed: q.passed,
          metrics: q.metrics ?? { snr_db: null, silence_ratio: null, clipping_ratio: null },
          message: q.message,
        });

        // Persist quality score on session for /screen
        await api.patch(`/sessions/${sessionId}`, {
          qualityMetrics: { speechQualityScore: q.score },
        }).catch(() => {});
      }
    } catch (err) {
      const msg = err?.response?.data?.error || err.message;
      setAudioError(`Audio assessment failed: ${msg}`);
    } finally {
      setIsUploading(false);
      // reset input so same file can be re-selected
      if (audioInputRef.current) audioInputRef.current.value = '';
    }
  };

  // ── Questionnaire submit — PATCH session then show gate ───────────────────
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const fields = ['orientation', 'registration', 'attention', 'recall', 'language'];
    const missing = fields.filter((f) => formScores[f] === '' || formScores[f] === undefined);
    if (missing.length) {
      setFormError(`Please fill in: ${missing.join(', ')}`);
      return;
    }

    if (!sessionId) {
      setFormError('No active session. Select a patient first.');
      return;
    }

    try {
      await api.patch(`/sessions/${sessionId}`, {
        questionnaire: {
          orientation:  Number(formScores.orientation),
          registration: Number(formScores.registration),
          attention:    Number(formScores.attention),
          recall:       Number(formScores.recall),
          language:     Number(formScores.language),
        },
        qualityMetrics: { questionnaireQualityScore: 1.0 },
      });
      setShowQuestionnaire(false);
    } catch (err) {
      setFormError(err?.response?.data?.error || 'Failed to save questionnaire.');
    }
  };

  // ── Proceed → POST /api/sessions/:id/screen ──────────────────────────────
  const handleProceed = async () => {
    if (!sessionId) {
      setScreeningError('No active session. Please select a patient and complete the form.');
      return;
    }

    const formComplete = Object.values(formScores).every((v) => v !== '' && v !== undefined);
    if (!formComplete) {
      setScreeningError('Please complete the cognitive questionnaire first.');
      setShowQuestionnaire(true);
      return;
    }

    setIsScreening(true);
    setScreeningError('');

    try {
      const { data } = await api.post(`/sessions/${sessionId}/screen`);
      setScreeningResult(data.screening);

      // Navigate to /reports — wrap full API response in reportData
      // so CognitiveReportPage can handle it without an extra fetch.
      navigate('/reports', {
        state: {
          reportData:     data,          // full /screen response
          qualityData,                   // audio quality metrics from state
          selectedPatient,               // { name, age, gender, _id }
        },
      });
    } catch (err) {
      const msg = err?.response?.data?.error || err.message;
      setScreeningError(`Screening failed: ${msg}`);
    } finally {
      setIsScreening(false);
    }
  };

  // ── Filtered patient list for selector ───────────────────────────────────
  const filteredPatients = patients.filter((p) =>
    p.name?.toLowerCase().includes(patientSearch.toLowerCase())
  );

  // ── Pre-compute random upload animation heights (stable across renders) ──
  const uploadAnimHeights = useMemo(
    () => WAVEFORM_BARS.map(() => Math.round(20 + Math.random() * 80)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [] // computed once at mount
  );

  // ── Derived display values ────────────────────────────────────────────────
  const voiceActivity =
    qualityData.metrics.silence_ratio !== null
      ? `${(100 - qualityData.metrics.silence_ratio * 100).toFixed(0)}%`
      : null;

  const formComplete = Object.values(formScores).every((v) => v !== '' && v !== undefined);
  const canProceed = formComplete && !isScreening && sessionId && !sessionLoading;

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#F4F5FA] text-[#1E1B4B] font-sans flex overflow-hidden">

      {/* ══ LEFT SIDEBAR ════════════════════════════════════════════════════ */}
      <aside className="w-64 bg-white border-r border-slate-100 p-6 flex flex-col justify-between shrink-0">
        <div>
          {/* Logo */}
          <div className="flex items-center gap-3 mb-10">
            <div className="w-10 h-10 rounded-2xl bg-[#5C59E8] text-white flex items-center justify-center shadow-lg shadow-[#5C59E8]/30">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-lg text-[#1E1B4B] tracking-tight">CDSS AI</h1>
              <p className="text-xs text-[#94A3B8] font-medium">Clinical Suite v2.4</p>
            </div>
          </div>

          {/* Nav */}
          <nav className="space-y-2">
            <NavBtn icon={LayoutDashboard} label="Dashboard" onClick={() => navigate('/')} />
            <NavBtn icon={Users} label="Patients" onClick={() => navigate('/patients')} />
            <NavBtn icon={Mic} label="Screening" active />
            <NavBtn icon={Brain} label="Reports & XAI" onClick={() => navigate('/reports')} />
          </nav>
        </div>

        {/* Bottom: New Screening + doctor profile */}
        <div className="pt-6 border-t border-slate-100 space-y-4">
          <button
            id="new-screening-btn"
            onClick={handleNewScreening}
            className="w-full bg-[#5C59E8] hover:bg-[#4B48D6] text-white font-semibold text-sm py-3 px-4 rounded-2xl shadow-md shadow-[#5C59E8]/25 flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
          >
            <Sparkles className="w-4 h-4" />
            New Screening
          </button>

          {/* ── Doctor profile (dynamic) */}
          <div className="flex items-center gap-3 p-2 bg-[#F8F9FD] rounded-2xl">
            <div className="w-10 h-10 rounded-xl bg-[#5C59E8]/10 text-[#5C59E8] font-bold text-sm flex items-center justify-center">
              {doctorInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#1E1B4B] truncate">{doctorName}</p>
              <p className="text-[11px] text-[#94A3B8] capitalize">{doctorRole}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* ══ CENTER MAIN ═════════════════════════════════════════════════════ */}
      <main className="flex-1 p-8 overflow-y-auto space-y-6">

        {/* Top bar */}
        <header className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-extrabold text-[#1E1B4B] tracking-tight">Patient Screening Gate</h2>
            <p className="text-xs text-[#94A3B8] font-medium">Multimodal Signal Quality & Questionnaire Assessment</p>
          </div>

          <div className="flex items-center gap-3">
            {/* Header search */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search patient…"
                value={headerSearch}
                onChange={(e) => setHeaderSearch(e.target.value)}
                className="bg-[#F8F9FD] text-sm text-[#1E1B4B] placeholder-[#94A3B8] pl-10 pr-4 py-2.5 rounded-2xl border-none focus:outline-none focus:ring-2 focus:ring-[#5C59E8]/30 w-56 transition-all"
              />
            </div>

            {/* ── Notification Bell ───────────────────────────────────────── */}
            <div className="relative">
              <button
                id="notif-bell-btn"
                onClick={() => { setShowNotifDropdown((v) => !v); setShowUserMenu(false); }}
                className="w-10 h-10 rounded-2xl bg-white border border-slate-100 flex items-center justify-center shadow-sm cursor-pointer hover:bg-[#F8F9FD] transition-all relative"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4 text-[#1E1B4B]" />
                {/* Unread badge */}
                <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-2 right-2 ring-2 ring-white animate-pulse" />
              </button>

              {showNotifDropdown && (
                <div className="absolute right-0 top-12 w-80 bg-white border border-slate-100 rounded-2xl shadow-xl z-40 overflow-hidden">
                  {/* Dropdown header */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                    <p className="text-xs font-extrabold text-[#1E1B4B] uppercase tracking-wider">Notifications</p>
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-rose-100 text-rose-600 rounded-full">2 new</span>
                  </div>

                  {/* Notification items */}
                  <ul className="divide-y divide-slate-50">
                    <li className="px-4 py-3 hover:bg-[#F8F9FD] transition-colors">
                      <div className="flex items-start gap-3">
                        <div className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center shrink-0 mt-0.5">
                          <Brain className="w-3.5 h-3.5 text-amber-600" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1E1B4B] leading-snug">
                            MCI Suspect flagged for session <span className="font-mono text-[#5C59E8]">#2aa4452f</span>
                          </p>
                          <p className="text-[11px] text-[#94A3B8] mt-0.5">8 minutes ago</p>
                        </div>
                      </div>
                    </li>
                    <li className="px-4 py-3 hover:bg-[#F8F9FD] transition-colors">
                      <div className="flex items-start gap-3">
                        <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1E1B4B] leading-snug">
                            Audio quality check passed <span className="text-emerald-600">(SNR &gt; 15 dB)</span>
                          </p>
                          <p className="text-[11px] text-[#94A3B8] mt-0.5">22 minutes ago</p>
                        </div>
                      </div>
                    </li>
                  </ul>

                  {/* Footer link */}
                  <div className="px-4 py-2.5 border-t border-slate-100">
                    <button
                      onClick={() => { setShowNotifDropdown(false); navigate('/alerts'); }}
                      className="w-full text-xs font-semibold text-[#5C59E8] hover:underline text-center py-1"
                    >
                      View All Alerts →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* ── User Avatar + Menu ──────────────────────────────────────── */}
            <div className="relative">
              <button
                id="user-avatar-btn"
                onClick={() => { setShowUserMenu((v) => !v); setShowNotifDropdown(false); }}
                className="w-10 h-10 rounded-2xl bg-[#5C59E8] text-white font-bold text-sm flex items-center justify-center shadow-md shadow-[#5C59E8]/20 hover:bg-[#4B48D6] transition-all"
                aria-label="User menu"
                title={doctorName}
              >
                {doctorInitials}
              </button>

              {showUserMenu && (
                <div className="absolute right-0 top-12 w-60 bg-white border border-slate-100 rounded-2xl shadow-xl z-40 overflow-hidden">
                  {/* User identity */}
                  <div className="px-4 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#5C59E8] text-white font-bold text-sm flex items-center justify-center shrink-0">
                        {doctorInitials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#1E1B4B] truncate">{doctorName}</p>
                        <p className="text-[11px] text-[#94A3B8] capitalize font-medium">
                          {doctorRole === 'physician' ? 'Cognitive Neurologist' : doctorRole}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Sign out */}
                  <div className="px-3 py-2">
                    <button
                      id="signout-btn"
                      onClick={() => {
                        useAuthStore.getState().logout();
                        navigate('/login');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-semibold text-rose-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* ── Patient Selector ───────────────────────────────────────────── */}
        <div className="bg-white rounded-3xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border border-slate-100">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#5C59E8]/10 text-[#5C59E8] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#94A3B8] uppercase tracking-wider">Active Patient</p>
                {patientsLoading ? (
                  <p className="text-sm text-[#94A3B8] flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" /> Loading…
                  </p>
                ) : selectedPatient ? (
                  <p className="text-sm font-extrabold text-[#1E1B4B]">
                    {selectedPatient.name} · {selectedPatient.age} yrs · <span className="capitalize">{selectedPatient.gender}</span>
                  </p>
                ) : (
                  <p className="text-sm text-rose-500 font-semibold">No patient selected</p>
                )}
              </div>
            </div>

            {/* Dropdown selector */}
            <div className="relative">
              <button
                id="patient-selector-btn"
                onClick={() => setShowPatientDropdown((v) => !v)}
                className="flex items-center gap-2 px-4 py-2 bg-[#F8F9FD] hover:bg-slate-100 text-[#1E1B4B] text-sm font-semibold rounded-2xl border border-slate-200 transition-all"
              >
                <User className="w-4 h-4 text-[#5C59E8]" />
                Change Patient
                <ChevronDown className="w-3.5 h-3.5 text-[#94A3B8]" />
              </button>

              {showPatientDropdown && (
                <div className="absolute right-0 top-12 w-72 bg-white border border-slate-100 rounded-2xl shadow-xl z-30 overflow-hidden">
                  <div className="p-3 border-b border-slate-100">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        autoFocus
                        type="text"
                        placeholder="Search patients…"
                        value={patientSearch}
                        onChange={(e) => setPatientSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 text-xs bg-[#F8F9FD] rounded-xl border-none focus:outline-none focus:ring-2 focus:ring-[#5C59E8]/30"
                      />
                    </div>
                  </div>
                  <ul className="max-h-56 overflow-y-auto divide-y divide-slate-50">
                    {filteredPatients.length === 0 && (
                      <li className="px-4 py-3 text-xs text-[#94A3B8] text-center">No patients found</li>
                    )}
                    {filteredPatients.map((p) => (
                      <li key={p._id}>
                        <button
                          className="w-full text-left px-4 py-3 hover:bg-[#F8F9FD] transition-all"
                          onClick={() => {
                            setSelectedPatient(p);
                            setShowPatientDropdown(false);
                            setPatientSearch('');
                            // reset quality gate when patient changes
                            setAudioFile(null);
                            setQualityData(EMPTY_QUALITY);
                            setAudioError('');
                          }}
                        >
                          <p className="text-sm font-bold text-[#1E1B4B]">{p.name}</p>
                          <p className="text-xs text-[#94A3B8]">{p.age} yrs · <span className="capitalize">{p.gender}</span></p>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {sessionLoading && (
              <div className="flex items-center gap-1.5 text-xs text-[#94A3B8]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating session…
              </div>
            )}
          </div>
        </div>

        {/* ── Questionnaire Form (shown after "New Screening") ───────────── */}
        {showQuestionnaire && (
          <section className="bg-white rounded-3xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border border-slate-100">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-2xl bg-[#5C59E8]/10 text-[#5C59E8] flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#1E1B4B]">Cognitive Questionnaire (MMSE/MoCA)</h3>
                  <p className="text-xs text-[#94A3B8]">Enter sub-scale scores for the selected patient</p>
                </div>
              </div>
              <button
                onClick={() => setShowQuestionnaire(false)}
                className="p-1.5 text-[#94A3B8] hover:text-[#1E1B4B] hover:bg-[#F8F9FD] rounded-xl transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div role="alert" className="flex items-center gap-2 px-4 py-3 mb-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-600 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />{formError}
              </div>
            )}

            <form id="questionnaire-form" onSubmit={handleFormSubmit} noValidate>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-5">
                <ScoreInput id="q-orientation"  label="Orientation"  max={5} value={formScores.orientation}  onChange={(e) => setFormScores((p) => ({ ...p, orientation: e.target.value }))} />
                <ScoreInput id="q-registration" label="Registration" max={3} value={formScores.registration} onChange={(e) => setFormScores((p) => ({ ...p, registration: e.target.value }))} />
                <ScoreInput id="q-attention"    label="Attention"    max={5} value={formScores.attention}    onChange={(e) => setFormScores((p) => ({ ...p, attention: e.target.value }))} />
                <ScoreInput id="q-recall"       label="Recall"       max={3} value={formScores.recall}       onChange={(e) => setFormScores((p) => ({ ...p, recall: e.target.value }))} />
                <ScoreInput id="q-language"     label="Language"     max={9} value={formScores.language}     onChange={(e) => setFormScores((p) => ({ ...p, language: e.target.value }))} />
              </div>

              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setShowQuestionnaire(false)}
                  className="px-4 py-2 text-sm font-semibold text-[#94A3B8] hover:text-[#1E1B4B] hover:bg-[#F8F9FD] rounded-2xl transition-all">
                  Cancel
                </button>
                <button type="submit"
                  className="px-5 py-2 bg-[#5C59E8] hover:bg-[#4B48D6] text-white text-sm font-bold rounded-2xl shadow-md shadow-[#5C59E8]/20 flex items-center gap-2 transition-all">
                  <CheckCircle2 className="w-4 h-4" /> Save Scores
                </button>
              </div>
            </form>
          </section>
        )}

        {/* ── Audio Waveform & Upload Card ───────────────────────────────── */}
        <section className="bg-white rounded-3xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border border-slate-100 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#5C59E8]/10 text-[#5C59E8] flex items-center justify-center">
                <Mic className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-[#1E1B4B]">Quality Assessment & Signal Visualizer</h3>
                <p className="text-xs text-[#94A3B8]">Real-time Audio SNR & Acoustic Waveform Analysis</p>
              </div>
            </div>

            {/* Upload button → hidden file input */}
            <label
              id="upload-audio-label"
              className={`cursor-pointer text-white text-xs font-semibold px-4 py-2.5 rounded-2xl shadow-md flex items-center gap-2 transition-all ${
                isUploading
                  ? 'bg-[#94A3B8] cursor-wait'
                  : 'bg-[#5C59E8] hover:bg-[#4B48D6] shadow-[#5C59E8]/20'
              }`}
            >
              {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {isUploading ? 'Analyzing…' : audioFile ? 'Re-upload Audio' : 'Upload Audio (.wav/.mp3)'}
              <input
                ref={audioInputRef}
                type="file"
                accept=".wav,.mp3"
                onChange={handleAudioUpload}
                disabled={isUploading || !sessionId}
                className="hidden"
              />
            </label>
          </div>

          {/* Audio error banner */}
          {audioError && (
            <div role="alert" className="flex items-center gap-2 px-4 py-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-600 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />{audioError}
            </div>
          )}

          {/* Uploaded file tag */}
          {audioFile && !isUploading && (
            <div className="flex items-center gap-2 text-xs text-[#5C59E8] font-semibold bg-[#5C59E8]/5 px-3 py-2 rounded-xl w-fit">
              <FileCheck className="w-3.5 h-3.5" />
              {audioFile.name}
            </div>
          )}

          {/* Waveform visualizer */}
          <div className="bg-[#F8F9FD] rounded-2xl p-6 border border-slate-100/80">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div className="flex items-center gap-4 flex-wrap">
                <span className="text-xs font-bold text-[#1E1B4B] flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${isUploading ? 'bg-amber-400 animate-pulse' : qualityData.passed ? 'bg-emerald-500 animate-pulse' : qualityData.passed === false ? 'bg-rose-500' : 'bg-slate-400'}`} />
                  Acoustic Stream (16kHz PCM)
                </span>
                <span className="text-xs font-semibold text-[#94A3B8]">
                  SNR: <strong className="text-[#1E1B4B]">{qualityData.metrics.snr_db !== null ? `${qualityData.metrics.snr_db} dB` : '—'}</strong>
                </span>
                <span className="text-xs font-semibold text-[#94A3B8]">
                  Silence: <strong className="text-[#1E1B4B]">{qualityData.metrics.silence_ratio !== null ? `${(qualityData.metrics.silence_ratio * 100).toFixed(0)}%` : '—'}</strong>
                </span>
              </div>
              <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                qualityData.score !== null
                  ? 'text-[#5C59E8] bg-[#5C59E8]/10'
                  : 'text-[#94A3B8] bg-slate-100'
              }`}>
                Score: {qualityData.score !== null ? `${(qualityData.score * 100).toFixed(0)}%` : 'No file'}
              </span>
            </div>

            <div className="h-24 flex items-end gap-1.5 px-2">
              {WAVEFORM_BARS.map((height, i) => (
                <div
                  key={i}
                  className="flex-1 bg-[#5C59E8] rounded-full transition-all duration-300 hover:opacity-80"
                  style={{
                    height: isUploading
                      ? `${uploadAnimHeights[i]}%`
                      : qualityData.passed === true
                      ? `${height}%`
                      : qualityData.passed === false
                      ? `${Math.max(10, height * 0.35)}%`
                      : `${height * 0.5}%`,
                    opacity: i % 4 === 0 ? 0.95 : i % 2 === 0 ? 0.75 : 0.5,
                  }}
                />
              ))}
            </div>

            <p className={`mt-3 text-xs font-medium flex items-center gap-1.5 ${
              qualityData.passed === false ? 'text-rose-500' : 'text-[#94A3B8]'
            }`}>
              {qualityData.passed === false
                ? <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                : <FileCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
              {qualityData.message || (audioFile ? 'Processing…' : 'Upload an audio file to begin quality analysis.')}
            </p>
          </div>
        </section>

        {/* ── Stat Cards + Gate List ─────────────────────────────────────── */}
        <div className="grid grid-cols-12 gap-6">
          {/* 4 stat cards */}
          <div className="col-span-12 lg:col-span-7 grid grid-cols-2 gap-4">
            {/* Patient Age */}
            <div className="bg-white rounded-3xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border border-slate-100 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94A3B8] mb-3">
                <span className="text-xs font-bold uppercase tracking-wider">Patient Age</span>
                <div className="w-8 h-8 rounded-xl bg-[#F8F9FD] flex items-center justify-center text-[#5C59E8]">
                  <User className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-[#1E1B4B]">
                {selectedPatient?.age ?? '—'}
                {selectedPatient && <span className="text-sm font-semibold text-[#94A3B8] ml-1">yrs</span>}
              </p>
              <p className="text-[11px] text-[#94A3B8] mt-1 font-medium capitalize">
                {selectedPatient ? `${selectedPatient.gender} · Demographics verified` : 'Select a patient'}
              </p>
            </div>

            {/* Audio Quality */}
            <div className="bg-white rounded-3xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border border-slate-100 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94A3B8] mb-3">
                <span className="text-xs font-bold uppercase tracking-wider">Audio Quality</span>
                <div className="w-8 h-8 rounded-xl bg-[#F8F9FD] flex items-center justify-center text-[#5C59E8]">
                  <Mic className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-[#1E1B4B]">
                {qualityData.score !== null ? `${(qualityData.score * 100).toFixed(0)}%` : '—'}
              </p>
              <p className={`text-[11px] mt-1 font-semibold flex items-center gap-1 ${
                qualityData.passed === true ? 'text-emerald-600' : qualityData.passed === false ? 'text-rose-600' : 'text-[#94A3B8]'
              }`}>
                {qualityData.passed === true && <CheckCircle2 className="w-3 h-3" />}
                {qualityData.passed === false && <AlertCircle className="w-3 h-3" />}
                {qualityData.passed === true
                  ? `Gate Passed · ${qualityData.metrics.snr_db} dB`
                  : qualityData.passed === false
                  ? (qualityData.message || 'Quality gate failed — re-upload')
                  : 'Awaiting audio upload'}
              </p>
            </div>

            {/* Form Completeness */}
            <div className="bg-white rounded-3xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border border-slate-100 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94A3B8] mb-3">
                <span className="text-xs font-bold uppercase tracking-wider">Form Completeness</span>
                <div className="w-8 h-8 rounded-xl bg-[#F8F9FD] flex items-center justify-center text-[#5C59E8]">
                  <FileText className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-[#1E1B4B]">
                {formComplete ? '100%' : `${Math.round((Object.values(formScores).filter((v) => v !== '').length / 5) * 100)}%`}
              </p>
              {formComplete ? (
                <p className="text-[11px] text-emerald-600 mt-1 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> All 5 items answered
                </p>
              ) : (
                <button onClick={() => setShowQuestionnaire(true)}
                  className="mt-1 text-[11px] text-[#5C59E8] font-bold underline underline-offset-2 text-left">
                  Fill questionnaire →
                </button>
              )}
            </div>

            {/* Fused Risk Prediction */}
            <div className="bg-[#5C59E8] rounded-3xl p-5 shadow-lg shadow-[#5C59E8]/25 text-white flex flex-col justify-between">
              <div className="flex items-center justify-between text-white/80 mb-3">
                <span className="text-xs font-bold uppercase tracking-wider">Fused Risk</span>
                <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-white">
                  <Activity className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-extrabold text-white tracking-tight">
                {screeningResult?.riskClass ?? '—'}
              </p>
              <p className="text-[11px] text-white/80 mt-1 font-medium flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-300" />
                {screeningResult
                  ? `Confidence ${(screeningResult.confidence * 100).toFixed(0)}%`
                  : 'Run screening to get prediction'}
              </p>
            </div>
          </div>

          {/* Quality Gate Verification List */}
          <div className="col-span-12 lg:col-span-5 bg-white rounded-3xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border border-slate-100 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h4 className="font-bold text-sm text-[#1E1B4B]">Quality Gate Verification</h4>
                {qualityData.passed !== null && (
                  <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                    qualityData.passed
                      ? 'text-emerald-600 bg-emerald-50 border-emerald-200'
                      : 'text-rose-600 bg-rose-50 border-rose-200'
                  }`}>
                    {qualityData.passed
                      ? <><CheckCircle2 className="w-3 h-3" /> PASS</>
                      : <><AlertCircle className="w-3 h-3" /> REJECTED</>}
                  </span>
                )}
              </div>

              <div className="space-y-3.5">
                <GateRow
                  label="Audio SNR > 15 dB"
                  value={qualityData.metrics.snr_db !== null ? `${qualityData.metrics.snr_db} dB` : null}
                  pass={qualityData.metrics.snr_db !== null ? qualityData.metrics.snr_db > 15 : null}
                />
                <GateRow
                  label="Voice Activity Detected"
                  value={voiceActivity}
                  pass={qualityData.metrics.silence_ratio !== null ? qualityData.metrics.silence_ratio < 0.6 : null}
                />
                <GateRow
                  label="Questionnaire Complete"
                  value={formComplete ? '100%' : null}
                  pass={formComplete ? true : null}
                />
              </div>
            </div>

            <p className="text-[11px] text-[#94A3B8] font-medium mt-4">
              {qualityData.passed
                ? 'All quality metrics meet clinical standards for feature extraction.'
                : 'Upload audio and complete questionnaire to unlock screening.'}
            </p>
          </div>
        </div>
      </main>

      {/* ══ RIGHT SIDEBAR — Patient Overview & Action ════════════════════════ */}
      <aside className="w-80 bg-white border-l border-slate-100 p-6 flex flex-col justify-between shrink-0 overflow-y-auto space-y-6">

        {/* ── Clinical Session Info widget (replaces static calendar) ────────── */}
        <section className="bg-gradient-to-br from-[#5C59E8]/8 to-[#5C59E8]/3 rounded-3xl p-5 border border-[#5C59E8]/15 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-sm text-[#1E1B4B] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#5C59E8]" />
              Current Session
            </h4>
            {/* Live pulsing badge */}
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
              <Radio className="w-3 h-3 text-emerald-500 animate-pulse" />
              Ready for Recording
            </span>
          </div>

          {/* Dynamic date */}
          <div className="space-y-1">
            <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-wider">Date</p>
            <p className="text-sm font-extrabold text-[#1E1B4B]">
              {safeFormatDate(liveTime)}
            </p>
          </div>

          {/* Live clock */}
          <div className="flex items-center justify-between bg-white rounded-2xl px-4 py-3 border border-slate-100 shadow-sm">
            <div className="space-y-0.5">
              <p className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-wider">Local Time</p>
              <p className="text-xl font-extrabold text-[#1E1B4B] tabular-nums tracking-tight">
                {safeFormatTime(liveTime)}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#5C59E8]/10 flex items-center justify-center">
              <Clock className="w-5 h-5 text-[#5C59E8]" />
            </div>
          </div>
        </section>

        {/* Selected patient card (dynamic) */}
        <section className="bg-[#F8F9FD] rounded-3xl p-5 border border-slate-100/80 space-y-4">
          {selectedPatient ? (
            <>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#5C59E8] text-white font-bold text-base flex items-center justify-center shadow-md shadow-[#5C59E8]/20">
                {initials(selectedPatient?.name || '')}
                </div>
                <div>
                  <h4 className="font-extrabold text-base text-[#1E1B4B]">{selectedPatient?.name || '—'}</h4>
                  <p className="text-xs text-[#94A3B8] font-medium capitalize">
                    {selectedPatient?.age != null ? `${selectedPatient.age} yrs` : '—'}
                    {selectedPatient?.gender ? ` · ${selectedPatient.gender}` : ''}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/60 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8] font-medium">Record ID:</span>
                  <span className="font-bold text-[#1E1B4B] font-mono">
                    {selectedPatient._id ? `MRN-${selectedPatient._id.slice(-6).toUpperCase()}` : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94A3B8] font-medium">Session ID:</span>
                  <span className="font-bold text-[#1E1B4B] font-mono text-[10px]">
                    {sessionId ? `…${sessionId.slice(-8)}` : sessionLoading ? '…' : '—'}
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-3 border border-slate-100">
                <p className="text-[11px] text-[#94A3B8] font-bold uppercase tracking-wider mb-1">Medical Notes</p>
                <p className="text-xs text-[#1E1B4B] font-medium leading-relaxed">
                  {selectedPatient.medicalNotes || <span className="italic text-[#C0C0C0]">No notes recorded.</span>}
                </p>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 py-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center">
                <Users className="w-5 h-5 text-[#94A3B8]" />
              </div>
              <p className="text-sm font-semibold text-[#94A3B8]">
                {patientsLoading ? 'Loading patients…' : 'Select a patient to begin'}
              </p>
            </div>
          )}
        </section>

        {/* Quality gate status + Proceed button */}
        <section className="bg-white rounded-3xl p-5 border border-slate-100 shadow-[0_4px_20px_rgba(0,0,0,0.03)] space-y-4">
          <div>
            <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">Quality Gate Status</span>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-sm font-extrabold text-[#1E1B4B]">Assessment Result</span>
              {qualityData.passed === true && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-50 text-emerald-600 border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                </span>
              )}
              {qualityData.passed === false && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-rose-50 text-rose-600 border border-rose-200">
                  <AlertCircle className="w-3.5 h-3.5" /> FAIL
                </span>
              )}
              {qualityData.passed === null && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-slate-100 text-[#94A3B8]">
                  Pending
                </span>
              )}
            </div>
          </div>

          {/* Screening error */}
          {screeningError && (
            <div role="alert" className="flex items-start gap-2 px-3 py-2.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-600 font-semibold">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />{screeningError}
            </div>
          )}

          <button
            id="proceed-screening-btn"
            onClick={handleProceed}
            disabled={!canProceed}
            className="w-full bg-[#5C59E8] hover:bg-[#4B48D6] disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs py-3.5 px-4 rounded-2xl shadow-lg shadow-[#5C59E8]/30 disabled:shadow-none flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
          >
            {isScreening ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Running Fusion…</>
            ) : (
              <>Proceed to Multimodal Fusion & XAI Report <ChevronRight className="w-4 h-4" /></>
            )}
          </button>

          {!formComplete && (
            <p className="text-[11px] text-[#94A3B8] text-center">
              Complete the questionnaire to enable screening
            </p>
          )}
        </section>
      </aside>
    </div>
  );
}
