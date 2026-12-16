'use client';
import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
type Application = { id: string; company: string; role: string; status: string; appliedAt: string; updatedAt: string };
const statuses = ['all','applied','interview','assessment','offer','rejected','withdrawn','saved'];
export default function ApplicationsPage() {
  const [status,setStatus] = useState('all');
  const [rows,setRows] = useState<Application[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [revision,reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setRows([]);
    const query = status === 'all' ? '' : '?' + new URLSearchParams({status});
    fetch('/api/applications'+query,{signal:controller.signal,credentials:'same-origin',cache:'no-store'})
      .then(async response => {
        if(response.status === 401) throw new Error('Sign in with a registered account to view applications.');
        if(!response.ok) throw new Error('Unable to load applications.');
        const body = await response.json();
        if(!Array.isArray(body.data)) throw new Error('Unexpected application response.');
        if(!controller.signal.aborted) setRows(body.data);
      }).catch(err => { if(!controller.signal.aborted) setError(err.message); })
      .finally(() => { if(!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  },[status,revision]);
  return <main className="max-w-7xl mx-auto px-4 py-8">
    <h1 className="text-4xl font-bold mb-8">Application Tracker</h1>
    <Card variant="glass" className="mb-8 p-4"><div className="flex flex-wrap gap-2">
      {statuses.map(value => <Button key={value} variant={status===value?'primary':'ghost'} size="sm" onClick={()=>setStatus(value)}>{value}</Button>)}
      <Button variant="ghost" size="sm" onClick={()=>reload(v=>v+1)}>Refresh</Button>
    </div></Card>
    <div role="status">{loading?'Loading applications…':error||(!rows.length?'No matching applications.':'Showing '+rows.length+' applications (up to 100).')}</div>
    {!loading&&!error&&rows.map(row=><Card key={row.id} variant="glass" className="my-4 p-4">
      <h2 className="text-xl font-bold">{row.role}</h2><p>{row.company}</p><p>Status: {row.status}</p>
      <p>Applied: {new Date(row.appliedAt).toLocaleDateString()}</p><p>Updated: {new Date(row.updatedAt).toLocaleDateString()}</p>
    </Card>)}
  </main>;
}
