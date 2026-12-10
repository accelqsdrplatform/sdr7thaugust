import { createClient } from '@supabase/supabase-js';

// Production values (Mumbai project, live).
const PROD_SUPABASE_URL = 'https://mvqtfkckffnvazzicrqx.supabase.co';
const PROD_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12cXRma2NrZmZudmF6emljcnF4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0OTQ4NjIsImV4cCI6MjExMDA3MDg2Mn0.O9oLhHll6nYIH4j91BNCOABCGfqc2lBpMvlaYO3GFsU';

// Staging-only values. Used when the build sets VITE_APP_ENV=staging,
// or when the app is served from a staging host (staging Pages site or *-staging-* workers).
const STAGING_SUPABASE_URL = 'https://tamgtdkuhmnozzkutxlu.supabase.co';
const STAGING_SUPABASE_ANON_KEY = 'sb_publishable_ZHvOg2GY7fLImvC_9sl2Hw_XaUkdh2e';

const hostIsStaging =
  typeof window !== 'undefined' &&
  /staging|sdr-staging-/.test(window.location.hostname);

const isStaging = import.meta.env.VITE_APP_ENV === 'staging' || hostIsStaging;

const SUPABASE_URL = isStaging ? STAGING_SUPABASE_URL : PROD_SUPABASE_URL;
const SUPABASE_ANON_KEY = isStaging ? STAGING_SUPABASE_ANON_KEY : PROD_SUPABASE_ANON_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
