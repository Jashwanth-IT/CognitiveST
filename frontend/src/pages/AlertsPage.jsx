/**
 * AlertsPage.jsx
 *
 * Clinical alert feed for the Cognitive Impairment Screening CDSS.
 * Fetches live alerts from GET /api/alerts; falls back to cognitive-domain
 * mock events when the backend returns an empty list or is unreachable.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell, CheckCircle, AlertTriangle, Mic, Brain,
  Volume2, FileWarning, Activity, Filter, Clock,
  CheckCircle2, AlertCircle, Info,
} from 'lucide-react';
import { useState } from 'react';
import api from '../api/axios';

// ─────────────────────────────────────────────────────────────────────────────
// Cognitive-domain fallback events (shown when backend returns 0 alerts)
// ─────────────────────────────────────────────────────────────────────────────
const COGNITIVE_MOCK_ALERTS = [
  {
    _id: 'mock-1',
    severity: 'high',
    title: 'Screening Completed: Moderate MCI Risk Detected',
    description: 'Patient Will Graham (Age 51) completed multimodal cognitive screening. Fused risk score: 67.6% — classified as MCI Suspect.',
    recommendation: 'Schedule neuropsychological follow-up assessment within 4 weeks.',
    category: 'screening',
    createdAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
  },
  {
    _id: 'mock-2',
    severity: 'medium',
    title: 'Quality Warning: High Ambient Noise Flagged',
    description: 'Audio SNR below threshold (8.2 dB < 15 dB) for patient John Doe. Recording was rejected by the quality gate.',
    recommendation: 'Request patient to re-record in a quieter environment or use a clinical-grade microphone.',
    category: 'quality',
    createdAt: new Date(Date.now() - 1000 * 60 * 22).toISOString(),
  },
  {
    _id: 'mock-3',
    severity: 'high',
    title: 'High Risk Result: Immediate Clinical Review Required',
    description: 'Patient Mary Chen (Age 78) scored 0.81 fused risk — classified as High Risk. SHAP analysis highlights orientation and recall deficits.',
    recommendation: 'Refer to specialist for full dementia workup. Consider MMSE and brain imaging.',
    category: 'screening',
    createdAt: new Date(Date.now() - 1000 * 60 * 47).toISOString(),
  },
  {
    _id: 'mock-4',
    severity: 'low',
    title: 'Screening Session Initiated: Patient Selected',
    description: 'New screening session created for patient Robert Hannibal (Age 65). Audio quality gate pending.',
    recommendation: 'Ensure patient is in a quiet room with minimal background noise before audio upload.',
    category: 'session',
    createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
  },
  {
    _id: 'mock-5',
    severity: 'medium',
    title: 'SHAP Anomaly: Acoustic Feature Mismatch',
    description: 'Jitter and shimmer values for patient Alice Park fall outside expected range for the trained model distribution.',
    recommendation: 'Flag for manual review. Consider retraining with additional speech samples.',
    category: 'model',
    createdAt: new Date(Date.now() - 1000 * 60 * 135).toISOString(),
  },
  {
    _id: 'mock-6',
    severity: 'low',
    title: 'Normal Screening Result: No Cognitive Impairment Detected',
    description: 'Patient David Lau (Age 58) completed screening. Fused risk score: 18.3% — classified as Normal.',
    recommendation: 'Recommend routine annual screening. No immediate clinical action required.',
    category: 'screening',
    createdAt: new Date(Date.now() - 1000 * 60 * 200).toISOString(),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

const SEVERITY_STYLE = {
  critical: { bg: 'bg-rose-50',   border: 'border-rose-200',   text: 'text-rose-700',   icon: 'text-rose-500',   badge: 'bg-rose-100 text-rose-700 border-rose-200' },
  high:     { bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-700', icon: 'text-orange-500', badge: 'bg-orange-100 text-orange-700 border-orange-200' },
  medium:   { bg: 'bg-amber-50',  border: 'border-amber-200',  text: 'text-amber-700',  icon: 'text-amber-500',  badge: 'bg-amber-100 text-amber-700 border-amber-200' },
  low:      { bg: 'bg-blue-50',   border: 'border-blue-200',   text: 'text-blue-700',   icon: 'text-blue-500',   badge: 'bg-blue-100 text-blue-700 border-blue-200' },
};

const CATEGORY_ICON = {
  screening: Brain,
  quality:   Mic,
  session:   Activity,
  model:     FileWarning,
  default:   AlertTriangle,
};

function relativeTime(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'Just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Alert card
// ─────────────────────────────────────────────────────────────────────────────
function AlertCard({ alert, onAck, acking, isMock }) {
  const sev   = SEVERITY_STYLE[alert.severity] ?? SEVERITY_STYLE.medium;
  const Icon  = CATEGORY_ICON[alert.category] ?? CATEGORY_ICON.default;

  return (
    <div className={`flex items-start gap-4 p-5 rounded-3xl border ${sev.bg} ${sev.border} shadow-sm transition-all hover:shadow-md`}>
      {/* Category icon */}
      <div className={`w-10 h-10 rounded-2xl bg-white/70 flex items-center justify-center shrink-0 border ${sev.border}`}>
        <Icon className={`w-5 h-5 ${sev.icon}`} />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-bold text-sm text-[#1E1B4B]">{alert.title}</p>
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border capitalize ${sev.badge}`}>
            {alert.severity}
          </span>
          {isMock && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border border-slate-200 bg-slate-100 text-slate-500">
              Demo
            </span>
          )}
        </div>

        <p className="text-xs text-[#475569] leading-relaxed">{alert.description}</p>

        {alert.recommendation && (
          <div className="flex items-start gap-1.5 mt-1">
            <Info className="w-3.5 h-3.5 text-[#5C59E8] shrink-0 mt-0.5" />
            <p className="text-xs text-[#5C59E8] font-medium">{alert.recommendation}</p>
          </div>
        )}

        <div className="flex items-center gap-1.5 pt-0.5">
          <Clock className="w-3 h-3 text-[#94A3B8]" />
          <span className="text-[11px] text-[#94A3B8]">{relativeTime(alert.createdAt)}</span>
        </div>
      </div>

      {/* Acknowledge button */}
      {!isMock && (
        <button
          id={`ack-alert-${alert._id}`}
          onClick={() => onAck(alert._id)}
          disabled={acking}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-600 hover:text-emerald-700 border border-emerald-300 hover:border-emerald-400 rounded-xl transition-all bg-white/80 hover:bg-emerald-50 shrink-0"
        >
          <CheckCircle className="w-3.5 h-3.5" /> Acknowledge
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────
export default function AlertsPage() {
  const [severityFilter, setSeverityFilter] = useState('');
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey:  ['alerts', severityFilter],
    queryFn:   () =>
      api.get(`/alerts?status=active${severityFilter ? `&severity=${severityFilter}` : ''}`).then((r) => r.data),
    retry: 1,
  });

  const ackMutation = useMutation({
    mutationFn: (id) => api.patch(`/alerts/${id}/acknowledge`),
    onSuccess:  () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });

  // Use live alerts if available; fall back to cognitive mock events
  const liveAlerts = data?.alerts ?? [];
  const useMock    = !isLoading && (liveAlerts.length === 0 || isError);

  const displayAlerts = (useMock ? COGNITIVE_MOCK_ALERTS : liveAlerts)
    .filter((a) => !severityFilter || a.severity === severityFilter)
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  const countBySeverity = displayAlerts.reduce((acc, a) => {
    acc[a.severity] = (acc[a.severity] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-[#F4F5FA] p-8">

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 flex items-center justify-center">
              <Bell className="w-5 h-5 text-amber-600" />
            </div>
            <h2 className="text-2xl font-extrabold text-[#1E1B4B]">Clinical Alerts</h2>
            {useMock && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-500 font-semibold">
                Demo Events
              </span>
            )}
          </div>
          <p className="text-sm text-[#94A3B8] ml-13">
            {displayAlerts.length} cognitive screening alert{displayAlerts.length !== 1 ? 's' : ''}
            {Object.keys(countBySeverity).length > 0 && (
              <span className="ml-2">
                {Object.entries(countBySeverity).map(([sev, n]) => (
                  <span key={sev} className={`inline-flex items-center gap-1 mx-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${SEVERITY_STYLE[sev]?.badge}`}>
                    {n} {sev}
                  </span>
                ))}
              </span>
            )}
          </p>
        </div>

        {/* Severity filter */}
        <div className="flex items-center gap-2.5">
          <Filter className="w-4 h-4 text-[#94A3B8]" />
          <select
            id="severity-filter"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="bg-white border border-slate-200 text-[#1E1B4B] text-sm rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-[#5C59E8] outline-none shadow-sm"
          >
            <option value="">All severities</option>
            {['critical', 'high', 'medium', 'low'].map((s) => (
              <option key={s} value={s} className="capitalize">{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Alert list ──────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24 text-[#94A3B8] gap-3">
          <Activity className="w-8 h-8 animate-pulse text-[#5C59E8]" />
          <p className="text-sm font-semibold">Loading clinical alerts…</p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayAlerts.map((alert) => (
            <AlertCard
              key={alert._id}
              alert={alert}
              onAck={ackMutation.mutate}
              acking={ackMutation.isPending}
              isMock={useMock}
            />
          ))}

          {displayAlerts.length === 0 && (
            <div className="flex flex-col items-center justify-center py-24 text-[#94A3B8]">
              <CheckCircle2 className="w-12 h-12 mb-3 text-emerald-400" />
              <p className="text-base font-bold text-[#1E1B4B]">No active alerts</p>
              <p className="text-sm mt-1">All cognitive screening events are clear.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
