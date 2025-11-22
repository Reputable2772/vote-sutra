import React, { useEffect, useState } from 'react'
import { useVote } from '../context/VoteContext'
import { generateRsaKeypair, signMessage } from '../lib/crypto'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000'

export default function VotePage() {
  const {
    epic,
    setEpic,
    sessionToken,
    setSessionToken,
    sessionActive,
    setSessionActive,
    publicKeyB64,
    setPublicKeyB64,
    cryptoKeyPair,
    setCryptoKeyPair,
    hasVoted,
    setHasVoted,
  } = useVote()

  const [otp, setOtp] = useState('')
  const [candidates, setCandidates] = useState([])
  const [loadingCandidates, setLoadingCandidates] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [selectedName, setSelectedName] = useState(null)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('')

  const setMsg = (text, type = '') => {
    setMessage(text)
    setMessageType(type)
  }

  const loadCandidates = async () => {
    setLoadingCandidates(true)
    try {
      const res = await fetch(`${BACKEND_URL}/candidates`)
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      const data = await res.json()
      const list = Array.isArray(data) ? data : []
      const normalized = list.map((c) =>
        typeof c === 'string' ? { name: c, party: 'Independent', image_url: '' } : c
      )
      setCandidates(normalized)
    } catch (err) {
      console.error(err)
      setMsg('Unable to load candidates. Please try again.', 'err')
    } finally {
      setLoadingCandidates(false)
    }
  }

  useEffect(() => {
    loadCandidates()
  }, [])

  const requestOtp = async () => {
    if (!epic.trim()) {
      setMsg('Please enter your Voter ID.', 'err')
      return
    }
    setMsg('Sending OTP…', '')
    try {
      const res = await fetch(`${BACKEND_URL}/eligibility/otp-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ epic }),
      })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      setMsg('OTP sent. Please enter it below.', 'ok')
    } catch (err) {
      console.error(err)
      setMsg('Could not send OTP. Please try again.', 'err')
    }
  }

  const verifyOtp = async () => {
    if (!epic.trim() || !otp.trim()) {
      setMsg('Please enter both Voter ID and OTP.', 'err')
      return
    }
    setMsg('Checking OTP…', '')
    try {
      const res = await fetch(`${BACKEND_URL}/eligibility/otp-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ epic, otp }),
      })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      const data = await res.json()
      setSessionToken(data.session_token)
      setSessionActive(true)
      setMsg('You can now choose your candidate.', 'ok')
    } catch (err) {
      console.error(err)
      setSessionActive(false)
      setSessionToken(null)
      setMsg('OTP incorrect or expired. Please request a new one.', 'err')
    }
  }

  const ensureKeysAndRegistration = async () => {
    let keyPair = cryptoKeyPair
    let pubB64 = publicKeyB64

    if (!sessionActive || !sessionToken) {
      throw new Error('Session is not active.')
    }

    if (!keyPair || !pubB64) {
      // Generate keys in browser
      const generated = await generateRsaKeypair()
      keyPair = generated.keyPair
      pubB64 = generated.publicPemB64

      setCryptoKeyPair(keyPair)
      setPublicKeyB64(pubB64)

      // Register public key with backend
      const res = await fetch(`${BACKEND_URL}/registration/register-key`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'session-token': sessionToken,
        },
        body: JSON.stringify({ public_key: pubB64 }),
      })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
    }

    return { keyPair, pubB64 }
  }

  const handleVote = async (candidate) => {
    if (!sessionActive) {
      setMsg('Please complete Voter ID and OTP first.', 'err')
      return
    }
    if (hasVoted) {
      setMsg('You have already voted.', 'err')
      return
    }

    setSubmitting(true)
    setSelectedName(candidate.name)
    setMsg('', '')

    try {
      const { keyPair, pubB64 } = await ensureKeysAndRegistration()
      const privateKey = keyPair.privateKey
      if (!privateKey) {
        throw new Error('Missing private key.')
      }

      const voteMessage = `candidate:${candidate.name}`
      const signatureB64 = await signMessage(privateKey, voteMessage)

      const payload = {
        public_key: pubB64,
        message: voteMessage,
        signature: signatureB64,
      }

      const res = await fetch(`${BACKEND_URL}/vote/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const text = await res.text()
        throw new Error(text || `HTTP ${res.status}`)
      }
      const data = await res.json()
      setHasVoted(true)

      const ticket = {
        tx_hash: data.tx_hash,
        block_number: data.block_number,
        ledger_index: data.ledger_index,
        message: voteMessage,
        time: new Date().toISOString(),
      }
      try {
        window.localStorage.setItem('vote_ticket', JSON.stringify(ticket))
      } catch (e) {
        console.warn('Unable to store vote ticket:', e)
      }

      setMsg('Your vote has been submitted.', 'ok')
    } catch (err) {
      console.error(err)
      setMsg('Unable to submit your vote. Please try again.', 'err')
    } finally {
      setSubmitting(false)
      setSelectedName(null)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <section className="glass-card">
        <div className="glass-card-inner">
          <h1 className="text-lg font-semibold text-slate-50">
            Choose Your Candidate
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Once your identity is confirmed, simply tap a candidate to submit your vote.
          </p>

          <div className="mt-3 flex items-center justify-between gap-3">
            <button
              className="btn-secondary btn-sm"
              onClick={loadCandidates}
              disabled={loadingCandidates}
            >
              {loadingCandidates ? 'Refreshing…' : 'Refresh'}
            </button>
            <span className="text-[0.75rem] text-slate-400">
              {candidates.length} candidate{candidates.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {candidates.map((c) => (
              <button
                key={c.name}
                className="group flex flex-col items-stretch rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3 text-left shadow-md shadow-slate-950/60 hover:border-sky-500/70 hover:shadow-sky-900/60 transition"
                onClick={() => handleVote(c)}
                disabled={!sessionActive || hasVoted || submitting}
              >
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 overflow-hidden rounded-full border border-slate-700/80 bg-slate-900">
                    <img
                      src={c.image_url || ''}
                      alt={c.name || 'Candidate'}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src =
                          'https://avatars.dicebear.com/api/identicon/' +
                          encodeURIComponent(c.name || 'candidate') +
                          '.svg'
                      }}
                    />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-slate-50">
                      {c.name || 'Unnamed'}
                    </span>
                    <span className="text-[0.7rem] text-slate-400">
                      {c.party || 'Independent'}
                    </span>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-[0.7rem] text-slate-400">
                  <span>
                    {hasVoted
                      ? 'You have already voted.'
                      : !sessionActive
                        ? 'Complete Voter ID and OTP to vote.'
                        : selectedName === c.name && submitting
                          ? 'Submitting your vote…'
                          : 'Tap to vote'}
                  </span>
                </div>
              </button>
            ))}
            {candidates.length === 0 && !loadingCandidates && (
              <p className="mt-2 text-xs text-slate-400">
                No candidates are available yet.
              </p>
            )}
          </div>

          {hasVoted && (
            <div className="mt-4 rounded-xl border border-emerald-500/60 bg-emerald-500/10 p-3 text-[0.75rem] text-emerald-100">
              <div>Your vote has been recorded.</div>
              <div className="mt-1 text-emerald-200/90">
                Your public key is stored in this browser so you can verify your vote later
                from the "Verify Vote" page using "Use saved key" or by pasting your public key.
              </div>
            </div>
          )}

          <div
            className={`mt-3 min-h-[1.25rem] text-xs ${messageType === 'ok'
                ? 'text-emerald-400'
                : messageType === 'err'
                  ? 'text-rose-400'
                  : 'text-slate-400'
              }`}
          >
            {message}
          </div>
        </div>
      </section>

      <section className="glass-card">
        <div className="glass-card-inner">
          <h2 className="text-sm font-semibold text-slate-50">
            Confirm Your Identity
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Enter your Voter ID and the OTP you receive. This is only used to make
            sure each person votes once.
          </p>

          <div className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Voter ID
              </label>
              <input
                className="input"
                placeholder="ABCD1234567"
                value={epic}
                onChange={(e) => setEpic(e.target.value.toUpperCase())}
              />
              <button
                className="btn-secondary btn-sm mt-2"
                onClick={requestOtp}
              >
                Send OTP
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                OTP
              </label>
              <input
                className="input"
                placeholder="Enter OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
              />
              <button
                className="btn-primary btn-sm mt-2"
                onClick={verifyOtp}
              >
                Confirm OTP
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
