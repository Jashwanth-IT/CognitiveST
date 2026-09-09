import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, UserPlus, ChevronRight } from 'lucide-react';
import api from '../api/axios';

export default function PatientsPage() {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['patients', search],
    queryFn: () => api.get(`/patients${search ? `?search=${search}` : ''}`).then((r) => r.data),
    staleTime: 15000,
  });

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold text-white">Patients</h2>
          <p className="text-slate-400 mt-1">{data?.total ?? 0} total records</p>
        </div>
        <button id="add-patient-btn" className="btn-primary flex items-center gap-2">
          <UserPlus className="w-4 h-4" /> Add Patient
        </button>
      </div>

      <div className="card mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            id="patient-search"
            type="text"
            placeholder="Search by name or MRN…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-surface-800 border border-surface-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all"
          />
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-slate-400">Loading patients…</div>
        ) : (
          <table className="w-full">
            <thead className="bg-surface-800 border-b border-surface-700">
              <tr>
                {['MRN', 'Name', 'Status', 'Clinician', ''].map((h) => (
                  <th key={h} className="px-6 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-800">
              {data?.patients?.map((p) => (
                <tr key={p._id} className="hover:bg-surface-800/50 transition-colors cursor-pointer">
                  <td className="px-6 py-4 font-mono text-xs text-slate-400">{p.mrn}</td>
                  <td className="px-6 py-4 text-sm font-medium text-white">{p.demographics?.name}</td>
                  <td className="px-6 py-4">
                    <span className={p.isAdmitted ? 'badge-high' : 'badge-low'}>
                      {p.isAdmitted ? 'Admitted' : 'Outpatient'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-400">
                    {p.assignedClinicians?.[0]?.name ?? '—'}
                  </td>
                  <td className="px-6 py-4">
                    <ChevronRight className="w-4 h-4 text-slate-600" />
                  </td>
                </tr>
              )) ?? null}
              {!data?.patients?.length && (
                <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-500">No patients found</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
