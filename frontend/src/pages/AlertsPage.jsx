import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCircle, AlertTriangle, Filter } from 'lucide-react';
import { useState } from 'react';
import api from '../api/axios';

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

export default function AlertsPage() {
  const [severityFilter, setSeverityFilter] = useState('');
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['alerts', severityFilter],
    queryFn: () =>
      api.get(`/alerts?status=active${severityFilter ? `&severity=${severityFilter}` : ''}`).then((r) => r.data),
  });

  const ackMutation = useMutation({
    mutationFn: (id) => api.patch(`/alerts/${id}/acknowledge`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });

  const alerts = [...(data?.alerts ?? [])].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  );

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-3">
            <Bell className="w-6 h-6 text-amber-400" /> Clinical Alerts
          </h2>
          <p className="text-slate-400 mt-1">{alerts.length} active alert{alerts.length !== 1 ? 's' : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            id="severity-filter"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="bg-surface-800 border border-surface-700 text-white text-sm rounded-lg px-3 py-2 focus:ring-2 focus:ring-primary-500 outline-none"
          >
            <option value="">All severities</option>
            {['critical', 'high', 'medium', 'low'].map((s) => (
              <option key={s} value={s} className="capitalize">{s}</option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="card text-center text-slate-400">Loading alerts…</div>
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => (
            <div key={alert._id} className="card flex items-start gap-4">
              <AlertTriangle
                className={`w-5 h-5 flex-shrink-0 mt-0.5 ${
                  alert.severity === 'critical' ? 'text-red-400' :
                  alert.severity === 'high' ? 'text-orange-400' :
                  alert.severity === 'medium' ? 'text-amber-400' : 'text-green-400'
                }`}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <p className="font-semibold text-white text-sm">{alert.title}</p>
                  <span className={`badge-${alert.severity}`}>{alert.severity}</span>
                </div>
                <p className="text-sm text-slate-400">{alert.description}</p>
                {alert.recommendation && (
                  <p className="text-xs text-primary-400 mt-2 bg-primary-600/10 border border-primary-600/20 rounded px-2 py-1 inline-block">
                    💡 {alert.recommendation}
                  </p>
                )}
              </div>
              <button
                id={`ack-alert-${alert._id}`}
                onClick={() => ackMutation.mutate(alert._id)}
                disabled={ackMutation.isPending}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 border border-emerald-500/30 hover:border-emerald-500/60 rounded-lg transition-all bg-emerald-500/10"
              >
                <CheckCircle className="w-3.5 h-3.5" /> Acknowledge
              </button>
            </div>
          ))}
          {!alerts.length && (
            <div className="card text-center text-slate-500 py-12">
              <Bell className="w-10 h-10 mx-auto mb-3 opacity-30" />
              No active alerts at this time
            </div>
          )}
        </div>
      )}
    </div>
  );
}
