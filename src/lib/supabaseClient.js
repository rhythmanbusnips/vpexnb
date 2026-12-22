// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { createClient } from '@supabase/supabase-js';

export function getCloudConfig() {
  const lsUrl =
    typeof window !== 'undefined'
      ? window.localStorage.getItem('smartbin_supabase_url') || ''
      : '';
  const lsKey =
    typeof window !== 'undefined'
      ? window.localStorage.getItem('smartbin_supabase_anon_key') || ''
      : '';
  let lsApi =
    typeof window !== 'undefined'
      ? window.localStorage.getItem('smartbin_api_base_url') || ''
      : '';

  // Ignore stale smartbin-iot-api override when hosted on smartbin-dashboard
  if (
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.workers.dev') &&
    lsApi.includes('smartbin-iot-api')
  ) {
    lsApi = '';
  }

  const defaultApi =
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.workers.dev')
      ? window.location.origin
      : import.meta.env.VITE_API_BASE_URL || '';

  return {
    supabaseUrl: lsUrl || import.meta.env.VITE_SUPABASE_URL || '',
    supabaseAnonKey: lsKey || import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    apiBaseUrl: (lsApi || defaultApi).replace(/\/$/, ''),
  };
}

export function createSupabaseIfConfigured() {
  const { supabaseUrl, supabaseAnonKey } = getCloudConfig();
  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes('your-project-ref')) {
    return null;
  }
  return createClient(supabaseUrl, supabaseAnonKey);
}
