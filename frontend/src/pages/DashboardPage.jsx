import { useQuery } from '@tanstack/react-query';
import { Users, Bell, Activity, Brain, TrendingUp, AlertTriangle } from 'lucide-react';
import api from '../api/axios';

const StatCard = ({ label, value, icon: Icon, color, sub }) => (
  <div className="card flex items-center gap-4">
    <div className={`w-12 h-12 rounded-xl ${color} flex items-center justify-center flex-shrink-0`}>
      <Icon className="w-6 h-6 text-white" />
    </div>
    <div>
      <p className="text-2xl font-bold text-white">{value}</p>
      <p className="text-sm text-slate-400">{label}</p>
      {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
    </div>
  </div>
);

export default function DashboardPage() {
  const { data: alertData } = useQuery({
    queryKey: ['alerts', 'active'],
    queryFn: () => api.get('/alerts?status=active').then((r) => r.data),
  });

  const criticalCount = alertData?.alerts?.filter((a) => a.severity === 'critical').length ?? 0;
  const totalAlerts = alertData?.alerts?.length ?? 0;

  return (
    <div className="p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-white">Clinical Dashboard</h2>
        <p className="text-slate-400 mt-1">Real-time overview of your clinical environment</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        <StatCard label="Active Patients" value="—" icon={Users} color="bg-primary-600" />
        <StatCard label="Active Alerts" value={totalAlerts} icon={Bell} color="bg-amber-600" sub={`${criticalCount} critical`} />
        <StatCard label="AI Analyses Today" value="—" icon={Brain} color="bg-violet-600" />
        <StatCard label="Avg. Response Time" value="—" icon={TrendingUp} color="bg-emerald-600" />
      </div>

      {criticalCount > 0 && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-center gap-3 mb-6">
          <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0" />
          <p className="text-red-300 font-medium">
            {criticalCount} critical alert{criticalCount > 1 ? 's' : ''} require{criticalCount === 1 ? 's' : ''} immediate attention.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-400" />
            Recent Alerts
          </h3>
          <div className="space-y-3">
            {alertData?.alerts?.slice(0, 5).map((alert) => (
              <div key={alert._id} className="flex items-center justify-between p-3 bg-surface-800 rounded-lg">
                <div>
                  <p className="text-sm font-medium text-white">{alert.title}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{alert.type.replace('_', ' ')}</p>
                </div>
                <span className={`badge-${alert.severity}`}>{alert.severity}</span>
              </div>
            )) ?? (
              <p className="text-slate-500 text-sm">No active alerts</p>
            )}
          </div>
        </div>

        <div className="card">
          <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Activity className="w-5 h-5 text-primary-400" />
            System Status
          </h3>
          <div className="space-y-3">
            {[
              { name: 'Backend API', color: 'bg-green-400' },
              { name: 'AI Service', color: 'bg-green-400' },
              { name: 'Database', color: 'bg-green-400' },
            ].map((svc) => (
              <div key={svc.name} className="flex items-center justify-between p-3 bg-surface-800 rounded-lg">
                <span className="text-sm text-slate-300">{svc.name}</span>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${svc.color} animate-pulse`} />
                  <span className="text-xs text-green-400">Operational</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
