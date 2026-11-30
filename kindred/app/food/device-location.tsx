"use client";

import { useRef, useState } from "react";
import { findFood } from "./actions";

export function DeviceLocation() {
  const form = useRef<HTMLFormElement>(null);
  const lat = useRef<HTMLInputElement>(null);
  const lon = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  function locate() {
    if (!navigator.geolocation) {
      setMessage("Location is unavailable here. Enter a ZIP code or city.");
      return;
    }
    setMessage("");
    setLoading(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!lat.current || !lon.current) return;
      lat.current.value = coords.latitude.toFixed(2);
      lon.current.value = coords.longitude.toFixed(2);
      form.current?.requestSubmit();
      setLoading(false);
    }, error => {
      setMessage(error.code === 1
        ? "Location permission was denied. Enter a ZIP code or city."
        : "Couldn’t get your location. Try again or enter a ZIP code or city.");
      setLoading(false);
    }, { timeout: 8000, maximumAge: 120000 });
  }

  return (
    <form ref={form} action={findFood} className="space-y-2">
      <input type="hidden" name="mode" value="device" />
      <input ref={lat} type="hidden" name="lat" />
      <input ref={lon} type="hidden" name="lon" />
      <button type="button" disabled={loading} onClick={locate} className="min-h-11 rounded-lg border px-4 py-2">
        {loading ? "Getting location…" : "Use my location"}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
