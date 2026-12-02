import { Capacitor } from '@capacitor/core';
import { supabase } from '../../shared/supabaseClient.js';
import { createNativeAuth } from './nativeAuth.js';
import { initializeNativeAuthLinks } from './nativeAuthLaunch.js';
import { consumeCalendarAppReturn, isCalendarReturnLink } from './calendarAppReturn.js';

let bridge;
let initialization;
async function getBridge() {
  if (!bridge) {
    const { Browser } = await import('@capacitor/browser');
    bridge = createNativeAuth({ auth: supabase.auth, storage: localStorage,
      open: options => Browser.open(options), close: () => Browser.close(),
      navigate: path => window.location.replace(path),
    });
  }
  return bridge;
}
// The calendar return carries only a one-time nonce. It never exchanges a code
// or changes the session; it opens the plan the app stored for the same owner.
async function receiveCalendarReturn(raw) {
  let userId = null;
  try { userId = (await supabase.auth.getSession()).data?.session?.user?.id || null; } catch { /* treated as not signed in */ }
  const path = consumeCalendarAppReturn({ raw, storage: localStorage, userId });
  if (!path) return true;
  try { const { Browser } = await import('@capacitor/browser'); await Browser.close(); } catch { /* tab may already be closed */ }
  if (path) window.location.replace(path);
  return true;
}
async function receiveLink(url) {
  if (isCalendarReturnLink(url)) return receiveCalendarReturn(url);
  return (await getBridge()).receive(url);
}
export async function startNativeGoogleLogin(next) {
  await initializeNativeAuth();
  return (await getBridge()).start(next);
}
export async function sendNativeAuthEmail(kind, send) {
  await initializeNativeAuth();
  return (await getBridge()).requestEmail(kind, send);
}
export async function initializeNativeAuth() {
  if (!Capacitor.isNativePlatform()) return;
  if (!initialization) {
    initialization = (async () => {
      const { App } = await import('@capacitor/app');
      await getBridge();
      await initializeNativeAuthLinks({ app: App, storage: localStorage, receive: receiveLink });
    })().catch(error => {
      // The failed listener is removed by bootstrap. The next sign-in/email
      // request may retry initialization instead of leaving callbacks disabled.
      initialization = undefined;
      throw error;
    });
  }
  return initialization;
}
