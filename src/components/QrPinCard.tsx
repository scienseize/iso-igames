import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ScorerPinStatus, Side, TeamRow } from '../data/types'

export function QrPinCard({
  gameId,
  side,
  team,
  status,
  canGenerate,
  onGenerate,
}: {
  gameId: string
  side: Side
  team: TeamRow
  status: ScorerPinStatus | null
  canGenerate: boolean
  onGenerate: () => Promise<void>
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  const scorerPath = `/score/${gameId}/${side}`
  const fullUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${scorerPath}` : scorerPath

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(fullUrl, { width: 160, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrDataUrl('')
      })
    return () => {
      active = false
    }
  }, [fullUrl])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  const handleGenerate = async () => {
    setBusy(true)
    try {
      await onGenerate()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="qr-card" style={{ borderTop: `3px solid ${team.color}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: '0.92rem' }}>
        <span className="team-swatch" style={{ backgroundColor: team.color }} />
        <span>
          {team.name} ({side.toUpperCase()})
        </span>
      </div>

      <div className="qr-image-frame">
        {qrDataUrl ? (
          <img src={qrDataUrl} alt={`QR code for ${team.name} phone scorer`} />
        ) : (
          <span style={{ color: '#475569', fontSize: '0.75rem' }}>Generating QR…</span>
        )}
      </div>

      <div>
        <div style={{ fontSize: '0.7rem', color: 'var(--arena-ink-muted)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>
          Scorer PIN
        </div>
        {status?.lastGeneratedPin ? (
          <div className="pin-code-display">{status.lastGeneratedPin}</div>
        ) : (
          <div style={{ fontSize: '0.82rem', color: 'var(--arena-ink-muted)' }}>
            {status?.hasPin ? 'Active (generate to reveal new)' : 'No PIN yet'}
          </div>
        )}
        {status?.locked && (
          <div style={{ marginTop: 4, fontSize: '0.75rem', color: '#fca5a5', fontWeight: 700 }}>
            Locked after 10 wrong attempts — regenerate PIN
          </div>
        )}
        {status?.expired && (
          <div style={{ marginTop: 4, fontSize: '0.75rem', color: '#fde68a', fontWeight: 700 }}>
            Expired — regenerate PIN
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, width: '100%' }}>
        <button
          type="button"
          className="btn btn-sm btn-arena-accent"
          onClick={handleGenerate}
          disabled={!canGenerate || busy}
        >
          {status?.hasPin ? 'Regenerate PIN' : 'Generate PIN'}
        </button>
        <button type="button" className="btn btn-sm btn-arena" onClick={handleCopy}>
          {copied ? 'Copied URL' : 'Copy Link'}
        </button>
        <Link to={scorerPath} target="_blank" rel="noreferrer" className="btn btn-sm btn-arena">
          Open Phone
        </Link>
      </div>
    </div>
  )
}
