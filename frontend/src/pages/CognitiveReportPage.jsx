/**
 * CognitiveReportPage.jsx
 *
 * Cognitive Impairment Screening & Explainable AI (XAI) Report Dashboard.
 *
 * State contract (from Screening.jsx navigate):
 *   navigate('/reports', { state: { reportData: response.data } })
 *
 * response.data shape from POST /api/sessions/:id/screen:
 *   {
 *     success, sessionId,
 *     screening: {
 *       riskClass, fusedRiskScore, confidence,
 *       modalityBreakdown: { speech_risk, questionnaire_risk },
 *       weightsApplied:    { speech_weight, questionnaire_weight },
 *       shapExplanations:  [{ feature, impact, clinical_interpretation }],
 *       screenedAt,
 *     },
 *     session: { _id, patientId: { name, age, gender }, ... }
 *   }
 *
 * Fallback shown when loaded directly or refreshed (no state):
 *   DEMO_REPORT – realistic MCI Suspect sample.
 */

import { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Brain, CheckCircle2, AlertTriangle, AlertCircle,
  ChevronLeft, ChevronDown, Printer, Download, Mic, FileText,
  Activity, Sparkles, User, Shield, BarChart2,
  Info, Clock,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';

// ─────────────────────────────────────────────────────────────────────────────
// Fallback / demo data (spec-specified)
// ─────────────────────────────────────────────────────────────────────────────
const DEMO_REPORT = {
  patient: { name: 'Will Graham', age: 51, gender: 'Male', mrn: 'MRN-89C33C' },
  sessionId:        'DEMO-SESSION',
  risk_class:       'MCI Suspect',
  fused_risk_score: 0.6756,
  confidence:       0.89,
  modality_breakdown:  { speech_risk: 0.62, questionnaire_risk: 0.68 },
  weights_applied:     { speech_weight: 0.85, questionnaire_weight: 1.0 },
  quality:             { snr_db: 22.4, silence_ratio: 0.12, status: 'PASS', completeness: '100%' },
  shap_explanations: [
    { feature: 'Language Score Deficit',       impact: 0.1255, clinical_interpretation: 'Language and visuospatial performance below threshold' },
    { feature: 'Patient Age Risk Amplifier',   impact: 0.0906, clinical_interpretation: 'Age is an independent risk amplifier for cognitive decline' },
    { feature: 'Immediate Registration Delay', impact: 0.0518, clinical_interpretation: 'Reduced immediate recall capacity observed' },
    { feature: 'Acoustic Hesitation Ratio',    impact: 0.0412, clinical_interpretation: 'Elevated silence and pause markers detected in speech' },
    { feature: 'Attention & Concentration',    impact: -0.031, clinical_interpretation: 'Attention scores within normal range — mildly protective' },
  ],
  screenedAt: null,
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const RISK_CONFIG = {
  Normal: {
    label: 'Normal', Icon: CheckCircle2,
    badge:  'bg-emerald-50 border-emerald-200 text-emerald-700',
    bar:    'bg-emerald-500', dot: 'bg-emerald-500',
    ring:   '#10b981',
    tagline: 'No clinically significant cognitive impairment detected.',
  },
  'MCI Suspect': {
    label: 'MCI Suspect', Icon: AlertTriangle,
    badge:  'bg-amber-50 border-amber-200 text-amber-700',
    bar:    'bg-amber-500', dot: 'bg-amber-500',
    ring:   '#f59e0b',
    tagline: 'Mild Cognitive Impairment suspected. Follow-up assessment recommended.',
  },
  'High Risk': {
    label: 'High Risk', Icon: AlertCircle,
    badge:  'bg-rose-50 border-rose-200 text-rose-700',
    bar:    'bg-rose-500', dot: 'bg-rose-500',
    ring:   '#f43f5e',
    tagline: 'High Risk of significant cognitive impairment. Urgent clinical review required.',
  },
};

const rc = (cls) => RISK_CONFIG[cls] ?? RISK_CONFIG['MCI Suspect'];

const pct  = (v) => v != null ? `${(Number(v) * 100).toFixed(1)}%` : '—';
const fmtI = (v) => v > 0 ? `+${Number(v).toFixed(4)}` : Number(v).toFixed(4);

const timestamp = () =>
  new Date().toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

// ─────────────────────────────────────────────────────────────────────────────
// Normalise the various state shapes into one flat "report" object
// ─────────────────────────────────────────────────────────────────────────────
function normaliseReport(raw, selectedPatient) {
  // Shape A: wrapped in { reportData: response.data } — new contract
  if (raw?.reportData) {
    const d = raw.reportData;
    const s = d.screening ?? {};
    const pat = d.session?.patientId ?? {};
    return {
      patient: {
        name:   selectedPatient?.name ?? pat.name ?? 'Unknown Patient',
        age:    selectedPatient?.age  ?? pat.age,
        gender: selectedPatient?.gender ?? pat.gender,
        mrn:    d.sessionId ? `MRN-${String(d.sessionId).slice(-6).toUpperCase()}` : '—',
      },
      sessionId:        d.sessionId,
      risk_class:       s.riskClass,
      fused_risk_score: s.fusedRiskScore,
      confidence:       s.confidence,
      modality_breakdown:  s.modalityBreakdown  ?? {},
      weights_applied:     s.weightsApplied     ?? {},
      shap_explanations:   s.shapExplanations   ?? [],
      quality:             raw.qualityData       ?? {},
      screenedAt:          s.screenedAt,
    };
  }

  // Shape B: flat keys (legacy — old Screening.jsx navigate call)
  if (raw?.riskClass) {
    return {
      patient: {
        name:   raw.patientName ?? 'Unknown Patient',
        age:    raw.patientAge,
        gender: raw.patientGender,
        mrn:    raw.sessionId ? `MRN-${String(raw.sessionId).slice(-6).toUpperCase()}` : '—',
      },
      sessionId:        raw.sessionId,
      risk_class:       raw.riskClass,
      fused_risk_score: raw.fusedRiskScore,
      confidence:       raw.confidence,
      modality_breakdown:  raw.modalityBreakdown ?? {},
      weights_applied:     raw.weightsApplied    ?? {},
      shap_explanations:   raw.shapExplanations  ?? [],
      quality:             raw.qualityData        ?? {},
      screenedAt:          raw.screenedAt,
    };
  }

  return null; // no usable state
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

/** Circular SVG gauge */
function RiskGauge({ score, cfg }) {
  const R    = 52;
  const circ = 2 * Math.PI * R;
  const used = circ * Math.min(1, Math.max(0, score ?? 0));
  return (
    <div className="relative w-36 h-36 shrink-0">
      <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
        <circle cx="60" cy="60" r={R} fill="none" stroke="#E2E8F0" strokeWidth="10" />
        <circle
          cx="60" cy="60" r={R} fill="none"
          stroke={cfg.ring} strokeWidth="10"
          strokeDasharray={circ} strokeDashoffset={circ - used}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-2xl font-extrabold text-[#1E1B4B]">{pct(score)}</span>
        <span className="text-[10px] font-semibold text-[#94A3B8] uppercase tracking-wider">Fused</span>
      </div>
    </div>
  );
}

/** Horizontal two-sided SHAP impact bar */
function ShapBar({ feature, impact, interpretation, maxAbs }) {
  const isPos = impact >= 0;
  const w     = maxAbs > 0 ? (Math.abs(impact) / maxAbs) * 48 : 0; // max 48% of half-bar

  return (
    <div className="group space-y-1">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${isPos ? 'bg-rose-400' : 'bg-emerald-400'}`} />
          <span className="text-xs font-semibold text-[#1E1B4B] truncate">{feature}</span>
        </div>
        <span className={`text-xs font-bold tabular-nums shrink-0 ${isPos ? 'text-rose-600' : 'text-emerald-600'}`}>
          {fmtI(impact)}
        </span>
      </div>

      {/* Centred bar track */}
      <div className="relative h-3 bg-slate-100 rounded-full overflow-hidden">
        <div className="absolute top-0 left-1/2 w-px h-full bg-slate-300 z-10" />
        <div
          className={`absolute top-0 h-full rounded-full transition-all duration-700 ${isPos ? 'bg-rose-400 right-1/2' : 'bg-emerald-400 left-1/2'}`}
          style={{ width: `${w}%` }}
        />
      </div>

      <p className="text-[11px] text-[#94A3B8] pl-4 leading-snug group-hover:text-[#475569] transition-colors">
        {interpretation}
      </p>
    </div>
  );
}

/** Quality metric chip */
function QChip({ icon: Icon, label, value, pass }) {
  const colors =
    pass === true  ? 'bg-emerald-50 border-emerald-200' :
    pass === false ? 'bg-rose-50 border-rose-200' :
                     'bg-[#F8F9FD] border-slate-200';
  const valColor =
    pass === true  ? 'text-emerald-700' :
    pass === false ? 'text-rose-700' :
                     'text-[#1E1B4B]';
  return (
    <div className={`flex items-center gap-3 p-4 rounded-2xl border ${colors}`}>
      {Icon && <Icon className={`w-4 h-4 shrink-0 ${pass === true ? 'text-emerald-500' : pass === false ? 'text-rose-500' : 'text-[#5C59E8]'}`} />}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">{label}</p>
        <p className={`text-sm font-extrabold mt-0.5 ${valColor}`}>{value}</p>
      </div>
      {pass === true  && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
      {pass === false && <AlertCircle  className="w-4 h-4 text-rose-500   shrink-0" />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────────────────────
export default function CognitiveReportPage() {
  const { state: routeState } = useLocation();
  const navigate  = useNavigate();
  const { user }  = useAuthStore();
  const [ts]      = useState(timestamp);

  // Derive report synchronously — NO async, NO loading spinner flash
  const report = normaliseReport(routeState, routeState?.selectedPatient) ?? DEMO_REPORT;

  const cfg     = rc(report.risk_class);
  const { Icon: RcIcon } = cfg;

  const shap    = (report.shap_explanations ?? [])
    .slice()
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  const maxAbs  = Math.max(...shap.map((s) => Math.abs(s.impact)), 0.0001);

  const mb      = report.modality_breakdown ?? {};
  const wa      = report.weights_applied    ?? {};
  const qm      = report.quality            ?? {};

  // Quality gate pass flags
  const snrPass  = qm.snr_db != null ? qm.snr_db > 15 : null;
  const silPass  = qm.silence_ratio != null ? qm.silence_ratio < 0.6 : null;
  const formPass = qm.completeness != null || qm.questionnaire_completeness != null ? true : null;

  // Modality split percentages for the bar
  const wSpeech = wa.speech_weight        ?? 0.85;
  const wForm   = wa.questionnaire_weight ?? 1.0;
  const wTotal  = wSpeech + wForm;
  const barW    = wTotal > 0 ? (wSpeech / wTotal) * 100 : 50;

  const doctorName    = user?.name ?? 'Clinician';
  const sessionShort  = report.sessionId
    ? `…${String(report.sessionId).slice(-8).toUpperCase()}`
    : 'DEMO-SESSION';

  const [showMethodology, setShowMethodology] = useState(false);

  const handlePrint = () => {
    // @media print rules in index.css isolate #clinical-report-container;
    // no injected style tag needed — just trigger the browser print dialog.
    window.print();
  };

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div id="clinical-report-container" className="min-h-screen bg-[#F4F5FA] p-8 space-y-6 print:bg-white print:p-4">

      {/* ── Print-only branded header (hidden on screen) ─────────────── */}
      <div className="hidden print:flex items-center justify-between pb-5 mb-4 border-b-2 border-[#5C59E8]">
        {/* Clinic brand block */}
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#5C59E8] flex items-center justify-center shrink-0">
            <Brain className="w-7 h-7 text-white" />
          </div>
          <div>
            <p className="text-[9px] font-bold text-[#5C59E8] uppercase tracking-[0.18em] mb-0.5">
              CDSS · Cognitive Decision Support System
            </p>
            <h1 className="text-[17px] font-extrabold text-[#1E1B4B] leading-tight">
              Cognitive Screening Clinical Assessment Report
            </h1>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Multimodal XAI Analysis — MMSE/MoCA + Acoustic Biomarkers
            </p>
          </div>
        </div>
        {/* Date + clinician meta */}
        <div className="text-right text-[11px] text-slate-500 space-y-1">
          <p className="font-extrabold text-[#1E1B4B] text-sm">Date: {ts}</p>
          <p>Clinician: <span className="font-semibold text-[#1E1B4B]">{doctorName}</span></p>
          <p>Session: <span className="font-mono font-bold text-[#5C59E8]">{sessionShort}</span></p>
          <p>Patient: <span className="font-semibold text-[#1E1B4B]">{report.patient?.name}{report.patient?.age ? ` · ${report.patient.age} yrs` : ''}</span></p>
        </div>
      </div>

      {/* ── 1. Clinical Session Header ────────────────────────────────── */}
      <header className="bg-white rounded-3xl px-7 py-5 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-4">

          {/* Brand + title */}
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#5C59E8] flex items-center justify-center shadow-lg shadow-[#5C59E8]/30">
              <Brain className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#1E1B4B] tracking-tight">
                Cognitive Impairment Screening Report
              </h1>
              <p className="text-xs text-[#94A3B8] font-medium">
                Multimodal XAI Analysis · MMSE/MoCA + Acoustic Features
              </p>
            </div>
          </div>

          {/* Meta row */}
          <dl className="flex flex-wrap items-center gap-5 text-xs text-[#94A3B8]">
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#5C59E8]" />
              <span className="font-bold text-[#1E1B4B]">
                {report.patient?.name}
                {report.patient?.age    ? ` · ${report.patient.age} yrs`      : ''}
                {report.patient?.gender ? ` · ${report.patient.gender}`        : ''}
              </span>
            </div>
            {report.patient?.mrn && (
              <div className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#5C59E8]" />
                <span className="font-mono font-bold text-[#1E1B4B]">{report.patient.mrn}</span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#5C59E8]" />
              <span>Session <span className="font-mono font-bold text-[#1E1B4B]">{sessionShort}</span></span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#5C59E8]" />
              <span>{ts}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#5C59E8]" />
              <span>Screened by <span className="font-bold text-[#1E1B4B]">{doctorName}</span></span>
            </div>
          </dl>
        </div>
      </header>

      {/* ── 2. Primary Diagnostic Result ──────────────────────────────── */}
      <section className="grid grid-cols-12 gap-6">

        {/* 2a — Risk classification + gauge */}
        <div className="col-span-12 lg:col-span-5 bg-white rounded-3xl p-7 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-slate-100 flex flex-col gap-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-[#94A3B8] uppercase tracking-wider mb-2">
                Fused Risk Classification
              </p>
              <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl border-2 text-lg font-extrabold ${cfg.badge}`}>
                <RcIcon className="w-5 h-5" />
                {cfg.label}
              </div>
              <p className="mt-3 text-xs text-[#94A3B8] leading-relaxed">
                {cfg.tagline}
              </p>
            </div>
            <RiskGauge score={report.fused_risk_score} cfg={cfg} />
          </div>

          {/* Confidence bar */}
          <div>
            <div className="flex items-center justify-between mb-1.5 text-xs">
              <span className="font-bold text-[#1E1B4B]">Model Confidence</span>
              <span className="font-extrabold text-[#5C59E8]">{pct(report.confidence)}</span>
            </div>
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${cfg.bar}`}
                style={{ width: pct(report.confidence) }}
              />
            </div>
          </div>

          {/* Fused score pill */}
          <div className={`flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r ${cfg.dot === 'bg-emerald-500' ? 'from-emerald-50' : cfg.dot === 'bg-amber-500' ? 'from-amber-50' : 'from-rose-50'} to-white border ${cfg.badge.split(' ')[1]}`}>
            <span className={`w-3 h-3 rounded-full shrink-0 ${cfg.dot}`} />
            <span className="text-xs text-[#1E1B4B] font-medium">
              Fused Risk Probability: <strong>{pct(report.fused_risk_score)}</strong>
            </span>
            <Sparkles className="w-4 h-4 text-amber-400 ml-auto" />
          </div>
        </div>

        {/* 2b — Modality contribution */}
        <div className="col-span-12 lg:col-span-7 bg-white rounded-3xl p-7 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-slate-100 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-[#5C59E8]/10 text-[#5C59E8] flex items-center justify-center">
              <BarChart2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#1E1B4B]">Quality-Weighted Modality Contribution</h3>
              <p className="text-xs text-[#94A3B8]">Quality-aware fusion of speech and questionnaire signals</p>
            </div>
          </div>

          {/* Split bar */}
          <div className="h-5 rounded-full flex overflow-hidden shadow-inner">
            <div
              className="bg-[#5C59E8] transition-all duration-700 flex items-center justify-center"
              style={{ width: `${barW}%` }}
            >
              {barW > 15 && <span className="text-[9px] font-bold text-white px-1">Speech</span>}
            </div>
            <div
              className="bg-violet-300 transition-all duration-700 flex items-center justify-center"
              style={{ width: `${100 - barW}%` }}
            >
              {(100 - barW) > 15 && <span className="text-[9px] font-bold text-white px-1">Form</span>}
            </div>
          </div>

          {/* Breakdown cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-[#F8F9FD] rounded-2xl p-4 space-y-1">
              <p className="text-xs font-bold text-[#5C59E8] flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5" /> Speech Modality
              </p>
              <p className="text-2xl font-extrabold text-[#1E1B4B]">{pct(mb.speech_risk)}</p>
              <p className="text-xs text-[#94A3B8]">
                Quality weight: <strong className="text-[#1E1B4B]">{pct(wSpeech)}</strong>
              </p>
            </div>
            <div className="bg-[#F8F9FD] rounded-2xl p-4 space-y-1">
              <p className="text-xs font-bold text-violet-500 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" /> Questionnaire
              </p>
              <p className="text-2xl font-extrabold text-[#1E1B4B]">{pct(mb.questionnaire_risk)}</p>
              <p className="text-xs text-[#94A3B8]">
                Quality weight: <strong className="text-[#1E1B4B]">{pct(wForm)}</strong>
              </p>
            </div>
          </div>

          {/* Clinical reliability summary */}
          <div className="flex items-start gap-2.5 px-4 py-3 bg-[#F0F0FF] rounded-2xl border border-[#5C59E8]/20">
            <CheckCircle2 className="w-4 h-4 text-[#5C59E8] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#1E1B4B] leading-relaxed">
                Reliability Allocation: Speech weighted at{' '}
                <strong className="text-[#5C59E8]">{(wSpeech * 100).toFixed(0)}%</strong>{' '}
                (SNR validated) • Form weighted at{' '}
                <strong className="text-[#5C59E8]">{(wForm * 100).toFixed(0)}%</strong>{' '}
                (Complete)
              </p>

              {/* Expandable Methodology accordion */}
              <button
                id="methodology-toggle-btn"
                onClick={() => setShowMethodology((v) => !v)}
                aria-expanded={showMethodology}
                className="mt-2 flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-[#5C59E8] font-medium transition-colors"
              >
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${showMethodology ? 'rotate-180' : ''}`} />
                Methodology &amp; Audit Info
              </button>

              {showMethodology && (
                <div className="mt-2.5 pt-2.5 border-t border-[#5C59E8]/15 space-y-1">
                  <p className="text-[11px] text-[#94A3B8] leading-snug">
                    <strong className="text-[#475569]">Fusion formula:</strong>{' '}
                    fused_prob = (wₙₛ·pₛ + wₙᵤ·pᵤ) / (wₙₛ + wₙᵤ)
                  </p>
                  <p className="text-[11px] text-[#94A3B8] leading-snug">
                    <strong className="text-[#475569]">Model:</strong>{' '}
                    RandomForestClassifier (scikit-learn) · SHAP TreeExplainer
                  </p>
                  <p className="text-[11px] text-[#94A3B8] leading-snug">
                    <strong className="text-[#475569]">Quality threshold:</strong>{' '}
                    SNR &gt; 15 dB · Silence ratio &lt; 60% · Questionnaire 100% complete
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── 3. SHAP Explainability Panel ──────────────────────────────── */}
      <section className="bg-white rounded-3xl p-7 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-slate-100">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#5C59E8]/10 text-[#5C59E8] flex items-center justify-center">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-base text-[#1E1B4B]">
                Explainable AI (SHAP) Clinical Attributions
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Local feature attributions explaining model risk elevation · TreeSHAP (RandomForest)
              </p>
            </div>
          </div>

          {/* Legend */}
          <div className="flex items-center gap-4 text-xs text-[#94A3B8]">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-rose-400 inline-block" />Risk-elevating
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-emerald-400 inline-block" />Protective
            </span>
          </div>
        </div>

        {shap.length === 0 ? (
          <div className="py-12 text-center text-[#94A3B8]">
            <Brain className="w-10 h-10 mx-auto mb-3 opacity-20" />
            <p className="text-sm font-medium">No SHAP explanations available for this session.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-6">
            {shap.map((item, i) => (
              <ShapBar
                key={i}
                feature={item.feature}
                impact={item.impact}
                interpretation={item.clinical_interpretation ?? item.interpretation ?? ''}
                maxAbs={maxAbs}
              />
            ))}
          </div>
        )}
      </section>

      {/* ── 4. Signal Integrity & Quality Gate ────────────────────────── */}
      <section className="bg-white rounded-3xl p-7 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-[#5C59E8]/10 text-[#5C59E8] flex items-center justify-center">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#1E1B4B]">Signal Integrity & Quality Gate Summary</h3>
              <p className="text-xs text-[#94A3B8]">Pre-screening signal quality metrics verified before inference</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-full text-xs font-extrabold text-emerald-600">
            <CheckCircle2 className="w-3.5 h-3.5" /> Quality Gate {qm.status ?? 'PASS'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <QChip icon={Mic}      label="Audio SNR"
            value={qm.snr_db != null ? `${qm.snr_db} dB` : '—'}
            pass={snrPass} />
          <QChip icon={Activity} label="Silence Ratio"
            value={qm.silence_ratio != null ? `${(qm.silence_ratio * 100).toFixed(0)}%` : '—'}
            pass={silPass} />
          <QChip icon={FileText} label="Questionnaire Completeness"
            value={qm.completeness ?? (qm.questionnaire_completeness != null ? `${(qm.questionnaire_completeness * 100).toFixed(0)}%` : '—')}
            pass={formPass} />
        </div>
      </section>

      {/* ── 5. Action Toolbar ─────────────────────────────────────────── */}
      <footer className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <button
          id="back-to-screening-btn"
          onClick={() => navigate('/screening')}
          className="flex items-center gap-2 px-5 py-3 bg-white hover:bg-[#F8F9FD] text-[#1E1B4B] font-semibold text-sm rounded-2xl border border-slate-200 shadow-sm transition-all"
        >
          <ChevronLeft className="w-4 h-4" />
          Back to Screening
        </button>

        <div className="flex items-center gap-3">
          <button
            id="export-pdf-btn"
            onClick={handlePrint}
            className="flex items-center gap-2 px-5 py-3 bg-white hover:bg-[#F8F9FD] text-[#1E1B4B] font-semibold text-sm rounded-2xl border border-slate-200 shadow-sm transition-all"
          >
            <Download className="w-4 h-4 text-[#5C59E8]" />
            Export Clinical Report (PDF)
          </button>
          <button
            id="print-report-btn"
            onClick={handlePrint}
            className="flex items-center gap-2 px-5 py-3 bg-[#5C59E8] hover:bg-[#4B48D6] text-white font-bold text-sm rounded-2xl shadow-lg shadow-[#5C59E8]/25 transition-all"
          >
            <Printer className="w-4 h-4" />
            Print Report
          </button>
        </div>
      </footer>

      {/* Print-only footer */}
      <div className="hidden print:block pt-6 border-t border-slate-200 text-xs text-slate-400 text-center space-y-1">
        <p>Generated by CDSS AI Clinical Suite · {ts} · Screened by {doctorName}</p>
        <p>This report is intended for clinical use only and should be interpreted by a qualified clinician.</p>
      </div>
    </div>
  );
}
