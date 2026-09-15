import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Search, UserPlus, X, AlertCircle, Loader2, CheckCircle2,
  Brain, History, Calendar, FileText, AlertTriangle, Clock,
  ChevronRight, Shield,
} from 'lucide-react';
import api from '../api/axios';

// ── Shared input class ────────────────────────────────────────────────────────
const INPUT_CLS =
  'w-full px-3 py-2.5 bg-surface-800 border border-surface-700 rounded-lg text-white ' +
  'placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 ' +
  'focus:border-primary-500 transition-all text-sm';

const LABEL_CLS = 'block text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1.5';

// ── Empty form state ──────────────────────────────────────────────────────────
const EMPTY_FORM = { name: '', age: '', gender: '', medicalNotes: '' };

// ─────────────────────────────────────────────────────────────────────────────
// AddPatientModal
// ─────────────────────────────────────────────────────────────────────────────
function AddPatientModal({ open, onClose, onSuccess }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitError, setSubmitError] = useState('');

  const mutation = useMutation({
    mutationFn: (payload) => api.post('/patients', payload),
    onSuccess: () => {
      onSuccess();            // invalidate + close from parent
      setForm(EMPTY_FORM);
      setSubmitError('');
    },
    onError: (err) => {
      const msg =
        err?.response?.data?.details?.[0]?.message ||
        err?.response?.data?.error ||
        err?.message ||
        'Failed to create patient. Please try again.';
      setSubmitError(msg);
    },
  });

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (submitError) setSubmitError('');
  }

  function handleSubmit(e) {
    e.preventDefault();
    setSubmitError('');

    // Client-side guard — backend validates too, this gives instant feedback
    if (!form.name.trim()) return setSubmitError('Full name is required.');
    if (!form.age || isNaN(Number(form.age))) return setSubmitError('A valid age is required.');
    if (!form.gender) return setSubmitError('Please select a gender.');

    mutation.mutate({
      name: form.name.trim(),
      age: Number(form.age),
      gender: form.gender,
      medicalNotes: form.medicalNotes.trim(),
    });
  }

  function handleClose() {
    if (mutation.isPending) return;   // prevent close mid-request
    setForm(EMPTY_FORM);
    setSubmitError('');
    onClose();
  }

  if (!open) return null;

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.80)', backdropFilter: 'blur(4px)' }}
      onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
    >
      {/* Dialog */}
      <div className="w-full max-w-md bg-surface-900 border border-surface-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-surface-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary-600/20 border border-primary-600/30 flex items-center justify-center">
              <UserPlus className="w-4 h-4 text-primary-400" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Add New Patient</h3>
              <p className="text-xs text-slate-500 mt-0.5">Register a new patient record</p>
            </div>
          </div>
          <button
            id="close-add-patient-modal"
            type="button"
            onClick={handleClose}
            disabled={mutation.isPending}
            className="p-1.5 text-slate-500 hover:text-white hover:bg-surface-800 rounded-lg transition-all disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form id="add-patient-form" onSubmit={handleSubmit} noValidate>
          <div className="px-6 py-5 space-y-5">

            {/* Error banner */}
            {submitError && (
              <div
                id="add-patient-error"
                role="alert"
                className="flex items-start gap-3 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-lg"
              >
                <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-red-300">{submitError}</p>
              </div>
            )}

            {/* Full Name */}
            <div>
              <label htmlFor="patient-name" className={LABEL_CLS}>
                Full Name <span className="text-red-400">*</span>
              </label>
              <input
                id="patient-name"
                name="name"
                type="text"
                autoComplete="off"
                placeholder="e.g. Anjali Krishnan"
                value={form.name}
                onChange={handleChange}
                className={INPUT_CLS}
                disabled={mutation.isPending}
                required
              />
            </div>

            {/* Age + Gender row */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="patient-age" className={LABEL_CLS}>
                  Age <span className="text-red-400">*</span>
                </label>
                <input
                  id="patient-age"
                  name="age"
                  type="number"
                  min="0"
                  max="150"
                  placeholder="72"
                  value={form.age}
                  onChange={handleChange}
                  className={INPUT_CLS}
                  disabled={mutation.isPending}
                  required
                />
              </div>

              <div>
                <label htmlFor="patient-gender" className={LABEL_CLS}>
                  Gender <span className="text-red-400">*</span>
                </label>
                <select
                  id="patient-gender"
                  name="gender"
                  value={form.gender}
                  onChange={handleChange}
                  className={`${INPUT_CLS} appearance-none`}
                  disabled={mutation.isPending}
                  required
                >
                  <option value="" disabled>Select…</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            {/* Medical Notes */}
            <div>
              <label htmlFor="patient-notes" className={LABEL_CLS}>
                Medical History / Notes
                <span className="ml-1 text-slate-600 normal-case font-normal">(optional)</span>
              </label>
              <textarea
                id="patient-notes"
                name="medicalNotes"
                rows={3}
                placeholder="Relevant medical history, current medications, allergies…"
                value={form.medicalNotes}
                onChange={handleChange}
                className={`${INPUT_CLS} resize-none`}
                disabled={mutation.isPending}
              />
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-surface-800 bg-surface-950/40">
            <button
              id="cancel-add-patient"
              type="button"
              onClick={handleClose}
              disabled={mutation.isPending}
              className="px-4 py-2 text-sm font-medium text-slate-400 hover:text-white hover:bg-surface-800 rounded-lg transition-all disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              id="submit-add-patient"
              type="submit"
              disabled={mutation.isPending}
              className="btn-primary flex items-center gap-2 min-w-[130px] justify-center"
            >
              {mutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Add Patient
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Risk helpers
// ─────────────────────────────────────────────────────────────────────────────
const RISK_STYLE = {
  Normal:       { badge: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400', icon: CheckCircle2, dot: 'bg-emerald-400' },
  'MCI Suspect':{ badge: 'bg-amber-500/15 border-amber-500/30 text-amber-400',       icon: AlertTriangle, dot: 'bg-amber-400' },
  'High Risk':  { badge: 'bg-rose-500/15 border-rose-500/30 text-rose-400',           icon: AlertTriangle, dot: 'bg-rose-400' },
};

function riskCfg(cls) {
  return RISK_STYLE[cls] ?? RISK_STYLE['MCI Suspect'];
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// PatientHistoryDrawer
// ─────────────────────────────────────────────────────────────────────────────
/**
 * Slide-over drawer that fetches and displays a patient's screening history
 * from GET /api/sessions/patient/:patientId.
 *
 * Props:
 *   patient   — the patient object ({ _id, name, age, gender }) or null (closed)
 *   onClose   — called when the drawer should close
 *   onStartScreening — called to navigate to /screening with this patient
 */
function PatientHistoryDrawer({ patient, onClose, onStartScreening }) {
  const navigate = useNavigate();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['patient-history', patient?._id],
    queryFn: () =>
      api.get(`/sessions/patient/${patient._id}`).then((r) => r.data),
    enabled: Boolean(patient?._id),
    staleTime: 30000,
  });

  if (!patient) return null;

  const sessions  = data?.sessions ?? [];
  const hasRecords = sessions.length > 0;

  function openReport(session) {
    // Build a reportData-shaped object from the stored mlPrediction so
    // CognitiveReportPage can render it without a DEMO fallback.
    navigate('/reports', {
      state: {
        selectedPatient: {
          name:   data?.patient?.name   ?? patient.name,
          age:    data?.patient?.age    ?? patient.age,
          gender: data?.patient?.gender ?? patient.gender,
        },
        reportData: {
          sessionId: session._id,
          screening: {
            riskClass:         session.mlPrediction?.riskClass,
            fusedRiskScore:    session.mlPrediction?.fusedRiskScore,
            confidence:        session.mlPrediction?.confidence,
            modalityBreakdown: {
              speech_risk:        session.mlPrediction?.modalityBreakdown?.speechRisk,
              questionnaire_risk: session.mlPrediction?.modalityBreakdown?.questionnaireRisk,
            },
            weightsApplied: {
              speech_weight:        session.mlPrediction?.weightsApplied?.speechWeight,
              questionnaire_weight: session.mlPrediction?.weightsApplied?.questionnaireWeight,
            },
            shapExplanations: session.mlPrediction?.shapExplanations ?? [],
            screenedAt:       session.mlPrediction?.screenedAt,
          },
          session: { patientId: { ...patient } },
        },
      },
    });
  }

  return (
    // Backdrop
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.65)', backdropFilter: 'blur(3px)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Panel */}
      <div className="w-full max-w-lg bg-surface-900 border-l border-surface-800 flex flex-col h-full shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-surface-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary-600/20 border border-primary-600/30 flex items-center justify-center">
              <History className="w-4 h-4 text-primary-400" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Screening History</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {patient.name}
                {patient.age ? ` · ${patient.age} yrs` : ''}
                {patient.gender ? ` · ${patient.gender}` : ''}
              </p>
            </div>
          </div>
          <button
            id="close-history-drawer"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-white hover:bg-surface-800 rounded-lg transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">

          {/* Loading */}
          {isLoading && (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-primary-400" />
              <p className="text-sm">Loading screening records…</p>
            </div>
          )}

          {/* Error */}
          {isError && !isLoading && (
            <div className="flex items-start gap-3 p-4 bg-red-500/10 border border-red-500/30 rounded-xl">
              <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
              <p className="text-sm text-red-300">Failed to load screening history. Please try again.</p>
            </div>
          )}

          {/* Empty state — no completed screenings */}
          {!isLoading && !isError && !hasRecords && (
            <div className="flex flex-col items-center justify-center text-center py-16 px-4 gap-5">
              <div className="w-16 h-16 rounded-2xl bg-surface-800 border border-surface-700 flex items-center justify-center">
                <FileText className="w-8 h-8 text-slate-600" />
              </div>
              <div className="space-y-2">
                <p className="text-base font-semibold text-white">No screening records found</p>
                <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
                  <span className="text-slate-200 font-medium">{patient.name}</span> has not undergone
                  cognitive screening yet. Start a new session to generate a report.
                </p>
              </div>
              <button
                id={`empty-start-screening-${patient._id}`}
                onClick={() => { onClose(); onStartScreening(patient); }}
                className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white font-semibold text-sm rounded-xl transition-all shadow-lg shadow-primary-600/20"
              >
                <Brain className="w-4 h-4" />
                Start Screening
              </button>
            </div>
          )}

          {/* Session list */}
          {!isLoading && !isError && hasRecords && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 font-semibold uppercase tracking-wide mb-4">
                {sessions.length} completed screening{sessions.length !== 1 ? 's' : ''}
              </p>
              {sessions.map((session, idx) => {
                const ml    = session.mlPrediction ?? {};
                const cfg   = riskCfg(ml.riskClass);
                const RIcon = cfg.icon;
                const score = ml.fusedRiskScore != null
                  ? `${(ml.fusedRiskScore * 100).toFixed(1)}%`
                  : null;

                return (
                  <div
                    key={session._id}
                    className="bg-surface-800 border border-surface-700 rounded-xl p-4 space-y-3"
                  >
                    {/* Row 1 — date + session index */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        <span>{formatDate(ml.screenedAt ?? session.createdAt)}</span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-600">
                        #{String(session._id).slice(-6).toUpperCase()}
                      </span>
                    </div>

                    {/* Row 2 — risk badge + fused score */}
                    <div className="flex items-center gap-3">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${cfg.badge}`}>
                        <RIcon className="w-3.5 h-3.5" />
                        {ml.riskClass ?? '—'}
                      </span>
                      {score && (
                        <span className="text-sm font-extrabold text-white">
                          {score}
                          <span className="text-xs font-normal text-slate-500 ml-1">fused risk</span>
                        </span>
                      )}
                      {ml.confidence != null && (
                        <span className="ml-auto text-xs text-slate-500">
                          {(ml.confidence * 100).toFixed(0)}% confidence
                        </span>
                      )}
                    </div>

                    {/* Row 3 — modality breakdown chips (if available) */}
                    {(ml.modalityBreakdown?.speechRisk != null || ml.modalityBreakdown?.questionnaireRisk != null) && (
                      <div className="flex items-center gap-2">
                        {ml.modalityBreakdown.speechRisk != null && (
                          <span className="text-[11px] text-slate-400 bg-surface-700 rounded-md px-2 py-0.5">
                            Speech: {(ml.modalityBreakdown.speechRisk * 100).toFixed(1)}%
                          </span>
                        )}
                        {ml.modalityBreakdown.questionnaireRisk != null && (
                          <span className="text-[11px] text-slate-400 bg-surface-700 rounded-md px-2 py-0.5">
                            Questionnaire: {(ml.modalityBreakdown.questionnaireRisk * 100).toFixed(1)}%
                          </span>
                        )}
                      </div>
                    )}

                    {/* Row 4 — View Report CTA */}
                    <button
                      id={`view-report-${session._id}`}
                      onClick={() => openReport(session)}
                      className="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold text-primary-400 hover:text-white border border-primary-600/30 hover:border-primary-500 hover:bg-primary-600/10 rounded-lg transition-all"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View Full Report
                      <ChevronRight className="w-3 h-3 ml-auto" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer — always-visible Start Screening shortcut */}
        <div className="px-6 py-4 border-t border-surface-800">
          <button
            id={`drawer-start-screening-${patient._id}`}
            onClick={() => { onClose(); onStartScreening(patient); }}
            className="w-full btn-primary flex items-center justify-center gap-2"
          >
            <Brain className="w-4 h-4" />
            Start New Screening Session
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PatientsPage() {
  const [search, setSearch] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [historyPatient, setHistoryPatient] = useState(null); // drives PatientHistoryDrawer
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  /**
   * Selects a patient and navigates to the Screening workspace.
   * The patient object is passed via route state AND written to localStorage
   * so Screening.jsx can pick it up even after a full reload.
   */
  function handleSelectPatient(patient) {
    try {
      localStorage.setItem('cdss-preselected-patient', JSON.stringify(patient));
    } catch (_) { /* storage quota edge case — ignore */ }
    navigate('/screening', { state: { preselectedPatient: patient } });
  }

  /** Opens the history drawer for the given patient. */
  function handleViewHistory(patient) {
    setHistoryPatient(patient);
  }

  const { data, isLoading } = useQuery({
    queryKey: ['patients', search],
    queryFn: () =>
      api.get(`/patients${search ? `?search=${encodeURIComponent(search)}` : ''}`).then((r) => r.data),
    staleTime: 15000,
  });

  function handleAddSuccess() {
    setIsAddModalOpen(false);
    // Immediately re-fetch all patient queries regardless of active search
    queryClient.invalidateQueries({ queryKey: ['patients'] });
  }

  return (
    <div className="p-8">
      {/* Page header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold text-white">Patients</h2>
          <p className="text-slate-400 mt-1">
            {isLoading ? '—' : `${data?.count ?? 0} total records`}
          </p>
        </div>
        <button
          id="add-patient-btn"
          className="btn-primary flex items-center gap-2"
          onClick={() => setIsAddModalOpen(true)}
        >
          <UserPlus className="w-4 h-4" />
          Add Patient
        </button>
      </div>

      {/* Search bar */}
      <div className="card mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            id="patient-search"
            type="text"
            placeholder="Search by name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-surface-800 border border-surface-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all"
          />
        </div>
      </div>

      {/* Patients table */}
      <div className="card p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-8 flex items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" />
            Loading patients…
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-surface-800 border-b border-surface-700">
              <tr>
                {['Name', 'Age', 'Gender', 'Medical Notes', 'Actions'].map((h) => (
                  <th
                    key={h}
                    className="px-6 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wide"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-800">
              {data?.patients?.map((p) => (
                <tr
                  key={p._id}
                  id={`patient-row-${p._id}`}
                  className="hover:bg-surface-800/50 transition-colors cursor-pointer group"
                  onClick={() => handleSelectPatient(p)}
                >
                  <td className="px-6 py-4 text-sm font-medium text-white">{p.name}</td>
                  <td className="px-6 py-4 text-sm text-slate-300">{p.age}</td>
                  <td className="px-6 py-4 text-sm text-slate-300 capitalize">{p.gender}</td>
                  <td className="px-6 py-4 text-sm text-slate-400 max-w-xs truncate">
                    {p.medicalNotes || <span className="text-slate-600 italic">None recorded</span>}
                  </td>
                  {/* Action buttons — stop propagation so they don't also trigger row click */}
                  <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        id={`start-screening-${p._id}`}
                        title="Start Screening"
                        onClick={() => handleSelectPatient(p)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition-all shadow-sm"
                      >
                        <Brain className="w-3.5 h-3.5" />
                        Start Screening
                      </button>
                      <button
                        id={`view-history-${p._id}`}
                        title="View History"
                        onClick={() => handleViewHistory(p)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white border border-surface-600 hover:border-surface-500 rounded-lg transition-all bg-surface-800 hover:bg-surface-700"
                      >
                        <History className="w-3.5 h-3.5" />
                        History
                      </button>
                    </div>
                  </td>
                </tr>
              )) ?? null}

              {!isLoading && !data?.patients?.length && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                    {search ? `No patients matching "${search}"` : 'No patients found. Add your first patient.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Add Patient Modal */}
      <AddPatientModal
        open={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={handleAddSuccess}
      />

      {/* Patient History Drawer */}
      <PatientHistoryDrawer
        patient={historyPatient}
        onClose={() => setHistoryPatient(null)}
        onStartScreening={handleSelectPatient}
      />
    </div>
  );
}
