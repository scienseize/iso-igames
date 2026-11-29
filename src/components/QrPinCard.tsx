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
    void QRCode.toDataURL(fullUrl, { width: 148, margin: 1 })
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
    <div className="qr-col" style={{ '--team-color': team.color } as React.CSSProperties}>
      <div className="qr-col-head">
        <span className="team-swatch" style={{ backgroundColor: team.color }} />
        <strong className="qr-team-name">{team.name}</strong>
        <span className="qr-side-lbl mono">{side === 'home' ? 'HOME' : 'AWAY'}</span>
      </div>

      <div className="qr-body-row">
        <div className="qr-code-box">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`QR code for ${team.name} phone scorer`} />
          ) : (
            <span className="mono" style={{ color: '#5c5c5c', fontSize: '0.7rem' }}>
              QR…
            </span>
          )}
        </div>

        <div className="qr-pin-col">
          <span className="qr-pin-label mono">4-DIGIT PIN</span>
          {status?.lastGeneratedPin ? (
            <div className="qr-pin-digits mono">{status.lastGeneratedPin}</div>
          ) : (
            <div className="qr-pin-empty mono">
              {status?.hasPin ? 'ACTIVE' : 'NONE'}
            </div>
          )}
          {status?.locked && <span className="qr-pin-warn mono">LOCKED (10x)</span>}
          {status?.expired && <span className="qr-pin-warn mono">EXPIRED</span>}
        </div>
      </div>

      <div className="qr-actions-strip mono">
        <button
          type="button"
          className="qr-action-btn"
          onClick={handleGenerate}
          disabled={!canGenerate || busy}
        >
          {status?.hasPin ? 'New PIN' : 'Gen PIN'}
        </button>
        <button type="button" className="qr-action-btn" onClick={handleCopy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
        <Link to={scorerPath} target="_blank" rel="noreferrer" className="qr-action-btn">
          Open ↗
        </Link>
      </div>
    </div>
  )
}
