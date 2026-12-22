import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';

// Playbooks: shared material the team can actually use - decks, one-pagers,
// battlecards, case studies. Anyone submits, an admin approves, and once
// approved it is visible and downloadable by everyone in the platform.
//
// Two deliberate decisions worth keeping:
//   1. The bucket is PRIVATE. Files are never served from a plain URL; every
//      download mints a short-lived signed link for the signed-in user, so a
//      forwarded link cannot put a pricing deck outside the company.
//   2. The uploader is recorded but never shown. Admins see who submitted what
//      while reviewing; the published card carries no author.

const BUCKET = 'playbooks';
const MAX_BYTES = 50 * 1024 * 1024;

// Rejected at pick time rather than at approval, so the person finds out in the
// moment instead of waiting a day to be told the file was never going to work.
const ACCEPT = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint',
  'application/vnd.ms-powerpoint': 'PowerPoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/msword': 'Word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
  'application/vnd.ms-excel': 'Excel',
  'text/csv': 'CSV',
  'image/png': 'Image',
  'image/jpeg': 'Image',
};
const ACCEPT_ATTR = '.pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg';

const CATEGORIES = [
  ['deck', 'Pitch deck'],
  ['one_pager', 'One-pager'],
  ['case_study', 'Case study'],
  ['battlecard', 'Battlecard'],
  ['objection_handling', 'Objection handling'],
  ['training', 'Training'],
  ['other', 'Other'],
];
const CAT_LABEL = Object.fromEntries(CATEGORIES);

const card = { background: '#fff', border: '0.5px solid #e8e8e4', borderRadius: 10, padding: 16 };
const labelStyle = { fontSize: 11, color: '#999', marginBottom: 4, display: 'block' };
const input = {
  width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0e0e0',
  fontSize: 13, color: '#111', background: '#fff', outline: 'none', boxSizing: 'border-box',
};
const btnPrimary = {
  padding: '7px 14px', borderRadius: 8, border: 'none', background: '#111', color: '#fff',
  fontSize: 12, fontWeight: 500, cursor: 'pointer',
};
const btnQuiet = {
  padding: '5px 10px', borderRadius: 7, border: '0.5px solid #e0e0dd', background: '#fff',
  color: '#444', fontSize: 11.5, cursor: 'pointer',
};

function sizeOf(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function when(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return days + ' days ago';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Storage object keys must be ASCII-safe; the display name keeps the original.
function safeName(name) {
  return (name || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
}

export default function PlaybooksPanel({ onPendingCount }) {
  // In view-as, useAuth().user is the person being viewed while auth.uid() is
  // still the signed-in admin. Storage policies and RLS both key off auth.uid(),
  // so every write here must use realUser or it fails the policy.
  const { realUser, realProfile } = useAuth();
  const isAdmin = realProfile?.role === 'admin';

  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('playbooks').select('*')
      .neq('status', 'rejected')
      .order('updated_at', { ascending: false });
    if (error) { console.error('Playbooks load failed', error); toast.error('Could not load playbooks'); }
    setDocs(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const pending = useMemo(() => docs.filter(d => d.status === 'pending'), [docs]);
  useEffect(() => { if (onPendingCount) onPendingCount(isAdmin ? pending.length : 0); },
    [pending.length, isAdmin, onPendingCount]);

  const live = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter(d => d.status === 'approved' || (isAdmin && d.status === 'unpublished'))
      .filter(d => cat === 'all' || d.category === cat)
      .filter(d => !q || (d.title || '').toLowerCase().includes(q)
                      || (d.purpose || '').toLowerCase().includes(q)
                      || (d.file_name || '').toLowerCase().includes(q));
  }, [docs, search, cat, isAdmin]);

  // A signed URL is minted per click and expires in a minute. Nothing here is
  // ever a durable link, which is the whole point of the private bucket.
  async function download(doc) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(doc.file_path, 60, {
      download: doc.file_name || true,
    });
    if (error || !data?.signedUrl) {
      console.error('Signed URL failed', error);
      toast.error('Could not open that file');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  async function review(doc, status) {
    let note = null;
    if (status === 'rejected') {
      note = window.prompt('Why is this being rejected? The person who submitted it will see this.');
      if (note === null) return;
    }
    const { error } = await supabase.from('playbooks').update({
      status, review_note: note, reviewed_by: realUser.id, reviewed_at: new Date().toISOString(),
    }).eq('id', doc.id);
    if (error) { toast.error(error.message); return; }
    // A rejected submission should not leave its file sitting in storage.
    if (status === 'rejected') await supabase.storage.from(BUCKET).remove([doc.file_path]);
    toast.success(status === 'approved' ? 'Published to the team'
                : status === 'rejected' ? 'Rejected' : 'Unpublished');
    load();
  }

  async function removeDoc(doc) {
    if (!window.confirm('Delete "' + doc.title + '" for good? The file is removed from storage and this cannot be undone.')) return;
    const paths = [doc.file_path, doc.previous_file_path].filter(Boolean);
    const { error } = await supabase.from('playbooks').delete().eq('id', doc.id);
    if (error) { toast.error(error.message); return; }
    await supabase.storage.from(BUCKET).remove(paths);
    toast.success('Deleted');
    load();
  }

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search playbooks"
               style={{ ...input, width: 220 }} />
        <select value={cat} onChange={e => setCat(e.target.value)} style={{ ...input, width: 'auto' }}>
          <option value="all">All categories</option>
          {CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button onClick={() => setAdding(true)} style={{ ...btnPrimary, marginLeft: 'auto' }}>Add a playbook</button>
      </div>

      {adding && (
        <Upload user={realUser} onClose={() => setAdding(false)}
                onDone={() => { setAdding(false); load(); }} />
      )}

      {isAdmin && pending.length > 0 && (
        <div style={{ ...card, marginBottom: 14, borderColor: '#fcd34d', background: '#fffbeb' }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: '#92400e', marginBottom: 10 }}>
            Waiting for your review ({pending.length})
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {pending.map(d => (
              <Row key={d.id} doc={d} isAdmin={isAdmin} realUser={realUser}
                   onDownload={() => download(d)} onReview={review} onDelete={() => removeDoc(d)} onChanged={load} />
            ))}
          </div>
        </div>
      )}

      {!isAdmin && pending.filter(d => d.uploaded_by === realUser?.id).length > 0 && (
        <div style={{ ...card, marginBottom: 14, borderColor: '#bfdbfe', background: '#eff6ff' }}>
          <div style={{ fontSize: 12.5, color: '#1d4ed8', marginBottom: 10 }}>
            Waiting for an admin to approve. Only you can see these.
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {pending.filter(d => d.uploaded_by === realUser?.id).map(d => (
              <Row key={d.id} doc={d} isAdmin={false} realUser={realUser}
                   onDownload={() => download(d)} onReview={review} onDelete={() => removeDoc(d)} onChanged={load} />
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ padding: '24px 4px', color: '#aaa', fontSize: 13 }}>Loading...</div>
      ) : live.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '28px 16px' }}>
          {search || cat !== 'all'
            ? 'Nothing matches that.'
            : 'No playbooks yet. Add a deck, one-pager or battlecard the team would use.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {live.map(d => (
            <Row key={d.id} doc={d} isAdmin={isAdmin} realUser={realUser}
                 onDownload={() => download(d)} onReview={review} onDelete={() => removeDoc(d)} onChanged={load} />
          ))}
        </div>
      )}

      <p style={{ fontSize: 11, color: '#bbb', marginTop: 14 }}>
        Anyone can add a playbook. An admin approves it, and from then on everyone in the platform can
        download and use it. Files are stored privately &mdash; a download link works only for you and expires.
      </p>
    </div>
  );
}

function Row({ doc, isAdmin, realUser, onDownload, onReview, onDelete, onChanged }) {
  const mine = doc.uploaded_by === realUser?.id;
  const [replacing, setReplacing] = useState(false);

  return (
    <div style={{ ...card, padding: 14, opacity: doc.status === 'unpublished' ? 0.65 : 1 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: '#111' }}>{doc.title}</span>
            <span style={{ fontSize: 10.5, color: '#64748b', background: '#f1f5f9', borderRadius: 10, padding: '2px 8px' }}>
              {CAT_LABEL[doc.category] || 'Other'}
            </span>
            {doc.status === 'unpublished' && (
              <span style={{ fontSize: 10.5, color: '#92400e', background: '#fef3c7', borderRadius: 10, padding: '2px 8px' }}>
                Unpublished
              </span>
            )}
          </div>
          {doc.purpose && (
            <div style={{ fontSize: 12.5, color: '#555', marginTop: 4, lineHeight: 1.5 }}>{doc.purpose}</div>
          )}
          <div style={{ fontSize: 11, color: '#aaa', marginTop: 5 }}>
            {doc.file_name} · {sizeOf(doc.file_size)} · updated {when(doc.updated_at)}
          </div>
          {doc.status === 'rejected' && doc.review_note && (
            <div style={{ fontSize: 11.5, color: '#b91c1c', marginTop: 5 }}>Rejected: {doc.review_note}</div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button onClick={onDownload} style={btnPrimary}>Download</button>
          {isAdmin && doc.status === 'pending' && (
            <>
              <button onClick={() => onReview(doc, 'approved')} style={{ ...btnQuiet, color: '#15803d', borderColor: '#bbf7d0' }}>Approve</button>
              <button onClick={() => onReview(doc, 'rejected')} style={{ ...btnQuiet, color: '#b91c1c', borderColor: '#fecaca' }}>Reject</button>
            </>
          )}
          {isAdmin && doc.status === 'approved' && (
            <button onClick={() => onReview(doc, 'unpublished')} style={btnQuiet}>Unpublish</button>
          )}
          {isAdmin && doc.status === 'unpublished' && (
            <button onClick={() => onReview(doc, 'approved')} style={btnQuiet}>Republish</button>
          )}
          {(isAdmin || (mine && doc.status === 'pending')) && (
            <button onClick={() => setReplacing(v => !v)} style={btnQuiet}>Replace file</button>
          )}
          {(isAdmin || (mine && doc.status === 'pending')) && (
            <button onClick={onDelete} style={{ ...btnQuiet, color: '#b91c1c' }}>
              {mine && doc.status === 'pending' && !isAdmin ? 'Withdraw' : 'Delete'}
            </button>
          )}
        </div>
      </div>

      {replacing && (
        <Replace doc={doc} user={realUser} onClose={() => setReplacing(false)}
                 onDone={() => { setReplacing(false); onChanged(); }} />
      )}
    </div>
  );
}

// Shared by the new-upload form and the replace-file form: validates, then puts
// the object in the uploader's own folder (the storage policy requires it).
async function putFile(file, user) {
  if (!file) return { error: 'Choose a file first.' };
  if (file.size > MAX_BYTES) {
    return { error: 'That file is ' + sizeOf(file.size) + '. The limit is 50 MB.' };
  }
  if (!ACCEPT[file.type]) {
    return { error: 'That file type is not allowed. Use PDF, PowerPoint, Word, Excel, CSV or an image.' };
  }
  const path = user.id + '/' + Date.now() + '-' + safeName(file.name);
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type, upsert: false,
  });
  if (error) return { error: error.message };
  return { path };
}

function Upload({ user, onClose, onDone }) {
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [category, setCategory] = useState('deck');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim()) { toast.error('Give it a title'); return; }
    setBusy(true);
    const up = await putFile(file, user);
    if (up.error) { toast.error(up.error); setBusy(false); return; }

    const { error } = await supabase.from('playbooks').insert({
      title: title.trim(), purpose: purpose.trim() || null, category,
      file_path: up.path, file_name: file.name, file_size: file.size, mime_type: file.type,
      uploaded_by: user.id, status: 'pending',
    });
    setBusy(false);
    if (error) {
      // Do not leave an orphan object behind if the row could not be written.
      await supabase.storage.from(BUCKET).remove([up.path]);
      toast.error(error.message);
      return;
    }
    toast.success('Sent for approval');
    onDone();
  }

  return (
    <div style={{ ...card, marginBottom: 14 }}>
      <div style={{ display: 'grid', gap: 10 }}>
        <div>
          <span style={labelStyle}>Title</span>
          <input style={input} value={title} onChange={e => setTitle(e.target.value)}
                 placeholder="ACCELQ platform overview deck" />
        </div>
        <div>
          <span style={labelStyle}>What is this for?</span>
          <input style={input} value={purpose} onChange={e => setPurpose(e.target.value)}
                 placeholder="Send after a first call with a QA lead" />
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <span style={labelStyle}>Category</span>
            <select style={{ ...input, width: 'auto' }} value={category} onChange={e => setCategory(e.target.value)}>
              {CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <span style={labelStyle}>File (max 50 MB)</span>
            <input type="file" accept={ACCEPT_ATTR} onChange={e => setFile(e.target.files?.[0] || null)}
                   style={{ ...input, padding: '6px 8px' }} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={save} disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
            {busy ? 'Uploading...' : 'Send for approval'}
          </button>
          <button onClick={onClose} style={btnQuiet}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function Replace({ doc, user, onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const up = await putFile(file, user);
    if (up.error) { toast.error(up.error); setBusy(false); return; }
    // The old object is parked rather than deleted, so a bad swap is recoverable.
    const { error } = await supabase.from('playbooks').update({
      file_path: up.path, file_name: file.name, file_size: file.size, mime_type: file.type,
      previous_file_path: doc.file_path,
    }).eq('id', doc.id);
    setBusy(false);
    if (error) {
      await supabase.storage.from(BUCKET).remove([up.path]);
      toast.error(error.message);
      return;
    }
    toast.success('File replaced');
    onDone();
  }

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '0.5px solid #f0f0ee', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <input type="file" accept={ACCEPT_ATTR} onChange={e => setFile(e.target.files?.[0] || null)}
             style={{ ...input, padding: '6px 8px', width: 'auto', flex: 1, minWidth: 200 }} />
      <button onClick={save} disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
        {busy ? 'Uploading...' : 'Upload new version'}
      </button>
      <button onClick={onClose} style={btnQuiet}>Cancel</button>
    </div>
  );
}
