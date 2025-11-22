import React, { useEffect, useState } from 'react'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000'

export default function VerifyPage() {
  const [publicKeyB64, setPublicKeyB64] = useState('')
  const [status, setStatus] = useState('')
  const [statusType, setStatusType] = useState('')
  const [loading, setLoading] = useState(false)
  const [ledgerEntries, setLedgerEntries] = useState([])
  const [ticket, setTicket] = useState(null)

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('publicKeyB64')
      if (saved) setPublicKeyB64(saved)
    } catch (e) {
      console.warn('Unable to read saved public key:', e)
    }
    try {
      const t = window.localStorage.getItem('vote_ticket')
      if (t) setTicket(JSON.parse(t))
    } catch (e) {
      console.warn('Unable to read vote ticket:', e)
    }
  }, [])

  const setMsg = (msg, type = '') => {
    setStatus(msg)
    setStatusType(type)
  }

  const useSavedKey = () => {
    try {
      const saved = window.localStorage.getItem('publicKeyB64')
      if (saved) {
        setPublicKeyB64(saved)
        setMsg('Public key loaded from this browser.', 'ok')
      } else {
        setMsg('No public key saved in this browser.', 'err')
      }
    } catch (e) {
      console.warn('Unable to read saved key:', e)
      setMsg('Unable to read saved key.', 'err')
    }
  }

  const verify = async () => {
    if (!publicKeyB64.trim()) {
      setMsg('Please paste your public key or use the saved one.', 'err')
      return
    }
    setLoading(true)
    setMsg('Checking for your vote…', '')
    setLedgerEntries([])
    try {
      const url = new URL('/ledger/by-public-key', BACKEND_URL)
      url.searchParams.set('public_key_b64', publicKeyB64.trim())
      const res = await fetch(url.toString())
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      const data = await res.json()
      const arr = Array.isArray(data) ? data : []
      setLedgerEntries(arr)
      if (!arr.length) {
        setMsg('No vote found for this key.', 'err')
      } else {
        setMsg('Your vote was found.', 'ok')
      }
    } catch (err) {
      console.error(err)
      setMsg('Unable to verify your vote. Please try again.', 'err')
    } finally {
      setLoading(false)
    }
  }

  const strip0x = (hash) => (hash || '').replace(/^0x/, '')

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)]">
      <section className="glass-card">
        <div className="glass-card-inner">
          <h1 className="text-base font-semibold text-slate-50">
            Verify Your Vote
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Use your public key to check whether your vote appears in the system.
          </p>

          <div className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                base64(PEM public key)
              </label>
              <textarea
                className="input min-h-[80px] text-xs"
                placeholder="Paste your public key here…"
                value={publicKeyB64}
                onChange={(e) => setPublicKeyB64(e.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <button className="btn-secondary btn-sm" onClick={useSavedKey}>
                Use saved key
              </button>
              <button
                className="btn-primary btn-sm"
                onClick={verify}
                disabled={loading}
              >
                {loading ? 'Checking…' : 'Verify'}
              </button>
            </div>
          </div>

          <div
            className={`mt-3 min-h-[1.25rem] text-xs ${
              statusType === 'ok'
                ? 'text-emerald-400'
                : statusType === 'err'
                ? 'text-rose-400'
                : 'text-slate-400'
            }`}
          >
            {status}
          </div>

          {ledgerEntries.length > 0 && (
            <div className="mt-3 space-y-2 text-xs">
              {ledgerEntries.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3"
                >
                  <div className="flex justify-between gap-2 text-[0.7rem] text-slate-400">
                    <span>
                      Ledger ID:{' '}
                      <span className="text-slate-100">{entry.id}</span>
                    </span>
                    <span>{entry.timestamp}</span>
                  </div>
                  <div className="mt-1 text-[0.7rem] text-slate-300">
                    Message:{' '}
                    <span className="font-mono text-sky-300">
                      {entry.message}
                    </span>
                  </div>
                  <div className="mt-1 text-[0.7rem] text-slate-300">
                    Transaction:{' '}
                    <a
                      href={`https://sepolia.etherscan.io/tx/${strip0x(entry.tx_hash)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="break-all font-mono text-sky-400 hover:underline"
                    >
                      {entry.tx_hash}
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="glass-card">
        <div className="glass-card-inner">
          <h2 className="text-sm font-semibold text-slate-50">
            Your local receipt
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            After voting from this browser, a small receipt is stored here with
            basic details of your vote.
          </p>
          {ticket ? (
            <div className="mt-3 space-y-1 text-[0.75rem] text-slate-300">
              <div>
                Message:{' '}
                <span className="font-mono text-sky-300">{ticket.message}</span>
              </div>
              <div>
                Transaction:{' '}
                <a
                  href={`https://sepolia.etherscan.io/tx/${strip0x(ticket.tx_hash)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="break-all font-mono text-sky-400 hover:underline"
                >
                  {ticket.tx_hash}
                </a>
              </div>
              <div>Block: {ticket.block_number}</div>
              <div>Ledger index: {ticket.ledger_index}</div>
              <div className="text-slate-500">Time: {ticket.time}</div>
            </div>
          ) : (
            <p className="mt-3 text-[0.75rem] text-slate-400">
              No receipt stored yet. Once you vote from this browser, it will
              appear here.
            </p>
          )}
        </div>
      </section>
    </div>
  )
}
