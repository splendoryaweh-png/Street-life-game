'use client';

import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[Street Life] Root application error:', error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', background: '#0A0A0A', color: '#fff', fontFamily: 'Arial, sans-serif' }}>
        <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', boxSizing: 'border-box' }}>
          <div style={{ color: '#FFD700', fontSize: 28, fontWeight: 900, letterSpacing: 2 }}>STREET LIFE</div>
          <h1 style={{ margin: '22px 0 8px', fontSize: 21, fontWeight: 800 }}>The game hit a loading error</h1>
          <p style={{ maxWidth: 320, color: '#a1a1aa', fontSize: 14, lineHeight: 1.6 }}>
            Try loading the game again. If this keeps happening, close and reopen the Mini App in Telegram.
          </p>
          {error.digest ? <p style={{ color: '#71717a', fontSize: 11 }}>Error reference: {error.digest}</p> : null}
          <button type="button" onClick={() => reset()} style={{ marginTop: 18, border: 0, borderRadius: 12, padding: '13px 24px', background: '#FFD700', color: '#111', fontWeight: 900, fontSize: 14 }}>TRY AGAIN</button>
          <button type="button" onClick={() => window.location.reload()} style={{ marginTop: 10, border: '1px solid #52525b', borderRadius: 12, padding: '12px 24px', background: 'transparent', color: '#fff', fontWeight: 700, fontSize: 13 }}>RELOAD GAME</button>
        </main>
      </body>
    </html>
  );
}
