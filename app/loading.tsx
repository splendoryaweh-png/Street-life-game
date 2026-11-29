export default function Loading() {
  return (
    <main role="status" aria-live="polite" aria-label="Loading Street Life" style={{ minHeight: '100vh', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: '#0A0A0A', color: '#FFD700', fontFamily: 'Arial, sans-serif' }}>
      <div style={{ fontSize: 25, fontWeight: 900, letterSpacing: 3 }}>STREET LIFE</div>
      <div aria-hidden="true" style={{ width: 28, height: 28, border: '3px solid #444', borderTopColor: '#FFD700', borderRadius: '50%', animation: 'street-life-spin 0.8s linear infinite' }} />
      <p style={{ margin: 0, color: '#a1a1aa', fontSize: 13 }}>Loading your game…</p>
      <style>{'@keyframes street-life-spin { to { transform: rotate(360deg); } }'}</style>
    </main>
  );
}
