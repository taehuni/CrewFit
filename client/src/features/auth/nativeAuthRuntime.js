import { Capacitor } from '@capacitor/core';
import { supabase } from '../../shared/supabaseClient.js';
import { createNativeAuth } from './nativeAuth.js';
import { initializeNativeAuthLinks } from './nativeAuthLaunch.js';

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
      const handler = await getBridge();
      await initializeNativeAuthLinks({ app: App, storage: localStorage, receive: url => handler.receive(url) });
    })().catch(error => {
      // The failed listener is removed by bootstrap. The next sign-in/email
      // request may retry initialization instead of leaving callbacks disabled.
      initialization = undefined;
      throw error;
    });
  }
  return initialization;
}
