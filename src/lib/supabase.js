import { createClient } from '@supabase/supabase-js';
import { toast } from 'sonner';

const SUPABASE_URL = 'https://mvqtfkckffnvazzicrqx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12cXRma2NrZmZudmF6emljcnF4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0OTQ4NjIsImV4cCI6MjExMDA3MDg2Mn0.O9oLhHll6nYIH4j91BNCOABCGfqc2lBpMvlaYO3GFsU';

const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ─── Read-only mode ──────────────────────────────────────────
// A sub-admin looking at one of their reps through "View as" may navigate and
// read everything that rep sees, but must not change anything. Rather than
// hiding a button on every page and hoping none were missed, every write is
// stopped here at the one door they all pass through.
let writesBlocked = false;
let blockReason = 'This is a read-only view.';
let lastWarnedAt = 0;

export function setWritesBlocked(blocked, reason) {
  writesBlocked = !!blocked;
  if (reason) blockReason = reason;
}

function warnOnce() {
  const now = Date.now();
  if (now - lastWarnedAt > 2500) {
    lastWarnedAt = now;
    toast.error(blockReason);
  }
}

// A stand-in for a query builder that never runs: anything chained off it
// returns itself, and awaiting it yields the same error Supabase would.
function blockedQuery() {
  const result = { data: null, error: { message: blockReason, code: 'READ_ONLY' }, count: null };
  const stub = new Proxy({}, {
    get(_target, prop) {
      if (prop === 'then') return (resolve, reject) => Promise.resolve(result).then(resolve, reject);
      if (prop === 'catch' || prop === 'finally') return () => stub;
      return () => stub;
    },
  });
  return stub;
}

const WRITE_METHODS = ['insert', 'update', 'upsert', 'delete'];

// Functions and RPCs that change data. Reads (dashboards, scorecards,
// leaderboards) are deliberately left alone so the view still works.
const WRITE_RPCS = new Set([
  'reassign_territory', 'import_accounts', 'advance_event_contact', 'remove_event_account',
]);
const WRITE_FUNCTIONS = new Set([
  'admin-users', 'generate-email', 'generate-research', 'apollo-import',
  'enrich-contact', 'team-handoff', 'send-mail',
]);

const realFrom = client.from.bind(client);
client.from = (table) => {
  const builder = realFrom(table);
  WRITE_METHODS.forEach(method => {
    const original = builder[method].bind(builder);
    builder[method] = (...args) => {
      if (writesBlocked) { warnOnce(); return blockedQuery(); }
      return original(...args);
    };
  });
  return builder;
};

const realRpc = client.rpc.bind(client);
client.rpc = (name, ...rest) => {
  if (writesBlocked && WRITE_RPCS.has(name)) { warnOnce(); return blockedQuery(); }
  return realRpc(name, ...rest);
};

const realInvoke = client.functions.invoke.bind(client.functions);
client.functions.invoke = (name, ...rest) => {
  if (writesBlocked && WRITE_FUNCTIONS.has(name)) {
    warnOnce();
    return Promise.resolve({ data: null, error: { message: blockReason } });
  }
  return realInvoke(name, ...rest);
};

export const supabase = client;
