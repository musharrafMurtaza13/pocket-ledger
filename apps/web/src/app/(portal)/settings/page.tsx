'use client';
import { useState, type FormEvent } from 'react';
import { useMe } from '@/components/AuthGuard';
import { PageTitle } from '@/components/ui';
import { supabase } from '@/lib/supabase';

export default function Settings() {
  const me = useMe();
  const [note, setNote] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    const { error } = await supabase.from('profiles').update({ display_name: name || null }).eq('user_id', me.userId);
    setNote(error ? `Not saved: ${error.message}` : 'Saved. The new name is used after you reload.');
  }
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <form onSubmit={save} className="panel mb-6 grid max-w-md gap-3 p-4">
        <label className="text-sm font-medium">Your name on statements
          <input name="name" defaultValue={me.name} maxLength={80} className="field mt-1 font-normal" />
        </label>
        <p className="text-sm text-soft">Signed in as {me.email}. Currency: PKR (Rs.).</p>
        <button className="btn justify-self-start">Save</button>
        {note && <p role="status" className="text-sm">{note}</p>}
      </form>
      <button className="btn-quiet" onClick={() => supabase.auth.signOut({ scope: 'global' })}>Sign out on all devices</button>
    </>
  );
}
