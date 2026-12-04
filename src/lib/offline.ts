/** Remove this student's saved pages from the device (sign-out, account deletion). Browser only. */
export async function forgetOfflinePages(): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    for (const k of await caches.keys()) if (k.startsWith("qadam-pages")) await caches.delete(k);
  } catch {}
}
