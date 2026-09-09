import { useState } from 'react';
import { Brain, Zap, FlaskConical, AlertTriangle } from 'lucide-react';
import api from '../api/axios';

export default function AIAnalysisPage() {
  const [activeTab, setActiveTab] = useState('sepsis');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Sepsis form state
  const [sepsisForm, setSepsisForm] = useState({
    patient_id: '', heart_rate: '', temperature: '', respiratory_rate: '',
    oxygen_saturation: '', blood_pressure_systolic: '', lactate: '',
  });

  const runSepsisAnalysis = async (e) => {
    e.preventDefault();
    setLoading(true); setError(''); setResult(null);
    try {
      const { data } = await api.post('/ai/predict/sepsis', {
        patient_id: sepsisForm.patient_id,
        vitals: {
          heart_rate: +sepsisForm.heart_rate,
          temperature: +sepsisForm.temperature,
          respiratory_rate: +sepsisForm.respiratory_rate,
          oxygen_saturation: +sepsisForm.oxygen_saturation,
          blood_pressure_systolic: +sepsisForm.blood_pressure_systolic,
        },
        lactate: sepsisForm.lactate ? +sepsisForm.lactate : undefined,
      });
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const tabs = [
    { id: 'sepsis', label: 'Sepsis Risk', icon: AlertTriangle },
    { id: 'drug', label: 'Drug Interactions', icon: FlaskConical },
    { id: 'diagnosis', label: 'Diagnosis', icon: Brain },
  ];

  return (
    <div className="p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-white flex items-center gap-3">
          <Brain className="w-6 h-6 text-violet-400" /> AI Clinical Analysis
        </h2>
        <p className="text-slate-400 mt-1">AI-powered decision support tools</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`tab-${id}`}
            onClick={() => { setActiveTab(id); setResult(null); setError(''); }}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === id
                ? 'bg-primary-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-surface-800'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Input Panel */}
        <div className="card">
          {activeTab === 'sepsis' && (
            <form onSubmit={runSepsisAnalysis} id="sepsis-form" className="space-y-4">
              <h3 className="font-semibold text-white">Sepsis Risk Assessment</h3>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { id: 'patient_id', label: 'Patient ID', type: 'text', full: true },
                  { id: 'heart_rate', label: 'Heart Rate (bpm)', type: 'number' },
                  { id: 'temperature', label: 'Temperature (°C)', type: 'number' },
                  { id: 'respiratory_rate', label: 'Resp. Rate (/min)', type: 'number' },
                  { id: 'oxygen_saturation', label: 'SpO₂ (%)', type: 'number' },
                  { id: 'blood_pressure_systolic', label: 'SBP (mmHg)', type: 'number' },
                  { id: 'lactate', label: 'Lactate (mmol/L)', type: 'number' },
                ].map(({ id, label, type, full }) => (
                  <div key={id} className={full ? 'col-span-2' : ''}>
                    <label className="block text-xs font-medium text-slate-400 mb-1" htmlFor={id}>{label}</label>
                    <input
                      id={id}
                      type={type}
                      step="0.1"
                      value={sepsisForm[id]}
                      onChange={(e) => setSepsisForm((f) => ({ ...f, [id]: e.target.value }))}
                      className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-white text-sm focus:ring-2 focus:ring-primary-500 outline-none transition-all"
                    />
                  </div>
                ))}
              </div>
              <button type="submit" id="run-sepsis-btn" disabled={loading} className="btn-primary flex items-center gap-2">
                <Zap className="w-4 h-4" />
                {loading ? 'Analyzing…' : 'Run Analysis'}
              </button>
            </form>
          )}
          {activeTab !== 'sepsis' && (
            <div className="text-center py-12 text-slate-500">
              <Brain className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p>Select a patient and configure the {tabs.find(t => t.id === activeTab)?.label} analysis.</p>
              <p className="text-xs mt-2">Coming soon in next iteration.</p>
            </div>
          )}
        </div>

        {/* Result Panel */}
        <div className="card">
          <h3 className="font-semibold text-white mb-4">Analysis Result</h3>
          {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">{error}</div>}
          {!result && !error && (
            <div className="text-center py-12 text-slate-500">
              <Zap className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p>Run an analysis to see AI-generated results here.</p>
            </div>
          )}
          {result && (
            <div className="space-y-4">
              <div className={`p-4 rounded-xl border ${
                result.risk_level === 'critical' ? 'bg-red-500/10 border-red-500/30' :
                result.risk_level === 'high' ? 'bg-orange-500/10 border-orange-500/30' :
                result.risk_level === 'medium' ? 'bg-amber-500/10 border-amber-500/30' :
                'bg-green-500/10 border-green-500/30'
              }`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-white capitalize">{result.risk_level} Risk</span>
                  <span className={`badge-${result.risk_level}`}>
                    {(result.sepsis_risk_score * 100).toFixed(1)}%
                  </span>
                </div>
                <p className="text-sm text-slate-300">{result.recommendation}</p>
              </div>
              {result.contributing_factors?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Contributing Factors</p>
                  <ul className="space-y-1">
                    {result.contributing_factors.map((f, i) => (
                      <li key={i} className="text-sm text-slate-300 flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 flex-shrink-0" />
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
