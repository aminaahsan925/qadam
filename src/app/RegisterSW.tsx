"use client";

import { useEffect } from "react";

/** Registers the share-target service worker so Qadam appears in the phone's Share menu. */
export default function RegisterSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
