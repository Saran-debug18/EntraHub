import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Grid3X3, Download, RefreshCw, ChevronDown } from 'lucide-react';

const PLATFORMS = [
  { value: 'leetcode', label: 'LeetCode' },
  { value: 'codechef', label: 'CodeChef' },
  { value: 'codeforces', label: 'Codeforces' },
];

const LIMITS = [10, 15, 20, 30];

function AttendanceMatrix() {
  const [platform, setPlatform] = useState('leetcode');
  const [batch, setBatch] = useState('');
  const [department, setDepartment] = useState('');
  const [limit, setLimit] = useState(15);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [contests, setContests] = useState([]);
  const [students, setStudents] = useState([]);
  const [matrix, setMatrix] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [batches, setBatches] = useState([]);
  const [departments, setDepartments] = useState([]);

  useEffect(() => {
    axios.get('/api/students/batches').then(r => setBatches(r.data.batches || [])).catch(() => {});
    axios.get('/api/departments').then(r => setDepartments((r.data.departments || []).map(d => d.name || d))).catch(() => {});
  }, []);

  const fetchMatrix = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { platform, limit };
      if (batch) params.batch = batch;
      if (department) params.department = department;
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await axios.get('/api/attendance/matrix', { params });
      setContests(res.data.contests || []);
      setStudents(res.data.students || []);
      setMatrix(res.data.matrix || {});
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to load attendance matrix.');
    } finally {
      setLoading(false);
    }
  }, [platform, batch, department, limit, from, to]);

  useEffect(() => { fetchMatrix(); }, [fetchMatrix]);

  const exportCsv = () => {
    if (!students.length || !contests.length) return;
    const headers = ['Roll No', 'Name', 'Department', 'Batch', ...contests.map(c => c.title), 'Attended', 'Eligible', '%'];
    const rows = students.map(s => [
      s.register_number,
      s.name,
      s.department,
      s.academic_batch,
      ...contests.map(c => (matrix[s.id]?.[c.contest_id] === 'PRESENT' ? 'P' : matrix[s.id]?.[c.contest_id] === 'ABSENT' ? 'A' : '-')),
      s.attended,
      s.eligible,
      `${s.percentage}%`
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-matrix-${platform}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cellColor = (status, eligible) => {
    if (!eligible) return 'bg-slate-50 dark:bg-slate-900 text-slate-300';
    if (status === 'PRESENT') return 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400';
    if (status === 'ABSENT') return 'bg-rose-50 dark:bg-rose-900/30 text-rose-500 dark:text-rose-400';
    return 'bg-slate-100 dark:bg-slate-800 text-slate-400';
  };

  const pctColor = (pct) => {
    if (pct >= 75) return 'text-emerald-600 dark:text-emerald-400 font-bold';
    if (pct >= 50) return 'text-amber-600 dark:text-amber-400 font-semibold';
    return 'text-rose-600 dark:text-rose-400 font-semibold';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400">
            <Grid3X3 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">Attendance Matrix</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">Students vs contests — who attended what</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={fetchMatrix} className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
          <button onClick={exportCsv} disabled={!students.length} className="flex items-center gap-2 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-40">
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
        <select value={platform} onChange={e => setPlatform(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-300">
          {PLATFORMS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        <select value={batch} onChange={e => setBatch(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-300">
          <option value="">All Batches</option>
          {batches.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
        <select value={department} onChange={e => setDepartment(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-300">
          <option value="">All Departments</option>
          {departments.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <select value={limit} onChange={e => setLimit(Number(e.target.value))} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-300">
          {LIMITS.map(l => <option key={l} value={l}>Last {l} contests</option>)}
        </select>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">From</span>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-300" />
          <span className="text-xs text-slate-500 dark:text-slate-400">To</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-300" />
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-900/20 p-4 text-sm text-rose-700 dark:text-rose-400">{error}</div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary-500 border-t-transparent"></div>
        </div>
      )}

      {/* Summary cards */}
      {!loading && students.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Students</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{students.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Contests</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{contests.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Avg Attendance</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              {students.length > 0 ? Math.round(students.reduce((a, s) => a + s.percentage, 0) / students.length) : 0}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Above 75%</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {students.filter(s => s.percentage >= 75).length}
            </p>
          </div>
        </div>
      )}

      {/* Matrix table */}
      {!loading && students.length > 0 && contests.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                  <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-left font-semibold text-slate-700 dark:text-slate-300 min-w-[180px]">Student</th>
                  {contests.map(c => (
                    <th key={c.contest_id} className="px-2 py-3 text-center font-medium text-slate-600 dark:text-slate-400 min-w-[90px] max-w-[90px]">
                      <div className="truncate" title={c.title}>
                        {c.title.replace('Weekly Contest ', 'WC ').replace('Biweekly Contest ', 'BC ')}
                      </div>
                      <div className="text-slate-400 dark:text-slate-500 font-normal">
                        {new Date(c.start_time).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                      </div>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center font-semibold text-slate-700 dark:text-slate-300 min-w-[70px]">Attended</th>
                  <th className="px-3 py-3 text-center font-semibold text-slate-700 dark:text-slate-300 min-w-[60px]">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {students.map((s, idx) => (
                  <tr key={s.id} className={idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/50 dark:bg-slate-800/30'}>
                    <td className="sticky left-0 z-10 px-4 py-2 bg-inherit">
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[160px]" title={s.name}>{s.name}</div>
                      <div className="text-slate-400 dark:text-slate-500">{s.register_number} · {s.department}</div>
                    </td>
                    {contests.map(c => {
                      const status = matrix[s.id]?.[c.contest_id];
                      const isEligible = (() => {
                        if (!s.academic_start_date || !s.academic_end_date) return true;
                        const cDate = new Date(c.start_time);
                        const start = new Date(s.academic_start_date);
                        const end = new Date(s.academic_end_date);
                        end.setHours(23, 59, 59, 999);
                        return cDate >= start && cDate <= end;
                      })();
                      return (
                        <td key={c.contest_id} className={`px-2 py-2 text-center font-bold ${cellColor(status, isEligible)}`}>
                          {!isEligible ? '–' : status === 'PRESENT' ? '✓' : status === 'ABSENT' ? '✗' : '?'}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-center text-slate-700 dark:text-slate-300">{s.attended}/{s.eligible}</td>
                    <td className={`px-3 py-2 text-center ${pctColor(s.percentage)}`}>{s.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Legend */}
          <div className="flex items-center gap-4 border-t border-slate-100 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1"><span className="font-bold text-emerald-600">✓</span> Attended</span>
            <span className="flex items-center gap-1"><span className="font-bold text-rose-500">✗</span> Absent</span>
            <span className="flex items-center gap-1"><span className="font-bold text-slate-400">?</span> No data</span>
            <span className="flex items-center gap-1"><span className="font-bold text-slate-300">–</span> Not eligible</span>
          </div>
        </div>
      )}

      {!loading && !error && students.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-16 text-slate-400 dark:text-slate-500">
          <Grid3X3 className="h-10 w-10 mb-3 opacity-40" />
          <p className="font-medium">No data found</p>
          <p className="text-sm mt-1">Try a different platform or filter</p>
        </div>
      )}
    </div>
  );
}

export default AttendanceMatrix;
