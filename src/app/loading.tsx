/** Shown instantly on every tap while the next page is prepared on the server. */
export default function Loading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="page-loading-bar" aria-hidden />
      <span className="page-loading-buddy" aria-hidden />
      <span className="page-loading-text">Qadam is on it…</span>
    </div>
  );
}
