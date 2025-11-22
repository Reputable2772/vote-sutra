import React, { useEffect, useMemo, useState } from 'react'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000'

export default function ResultsPage() {
  const [candidates, setCandidates] = useState([])
  const [ledger, setLedger] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadData = async () => {
    setLoading(true)
    setError('')
    try {
      const cRes = await fetch(`${BACKEND_URL}/candidates`)
      if (!cRes.ok) throw new Error(`Candidates HTTP ${cRes.status}`)
      const cData = await cRes.json()
      setCandidates(Array.isArray(cData) ? cData : [])

      const lRes = await fetch(`${BACKEND_URL}/ledger/full`)
      if (!lRes.ok) throw new Error(`Ledger HTTP ${lRes.status}`)
      const lData = await lRes.json()
      setLedger(Array.isArray(lData) ? lData : [])
    } catch (err) {
      console.error(err)
      setError('Unable to load results. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const { tallies, totalVotes, unknownVotes } = useMemo(() => {
    const counts = new Map()
    let total = 0
    let unknown = 0

    candidates.forEach(c => {
      if (c?.name) counts.set(c.name, 0)
    })

    ledger.forEach(entry => {
      const msg = entry.message
      if (!msg) return
      total += 1
      if (counts.has(msg)) {
        counts.set(msg, counts.get(msg) + 1)
      } else {
        unknown += 1
      }
    })

    const arr = Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)

    return { tallies: arr, totalVotes: total, unknownVotes: unknown }
  }, [candidates, ledger])

  const getCandidateMeta = (name) =>
    candidates.find(c => c.name === name) || {}

  return (
    <div className="glass-card">
      <div className="glass-card-inner">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-50">
              Election Results
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Votes are tallied from the on-chain–mirrored local ledger. Each entry
              represents one anonymous vote.
            </p>
          </div>
          <button
            className="btn-secondary btn-sm"
            onClick={loadData}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
            {error}
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-slate-300">
          <span className="rounded-full border border-slate-700/80 bg-slate-950/80 px-3 py-1">
            Total votes: <span className="font-semibold">{totalVotes}</span>
          </span>
          <span className="rounded-full border border-slate-700/80 bg-slate-950/80 px-3 py-1">
            Candidates: <span className="font-semibold">{candidates.length}</span>
          </span>
          {unknownVotes > 0 && (
            <span className="rounded-full border border-amber-500/70 bg-amber-500/10 px-3 py-1 text-amber-100">
              Unknown / invalid messages: {unknownVotes}
            </span>
          )}
        </div>

        {loading && (
          <p className="text-xs text-slate-400">Loading results…</p>
        )}

        {!loading && tallies.length === 0 && (
          <p className="text-xs text-slate-400">
            No votes have been cast yet, or the ledger is empty.
          </p>
        )}

        {!loading && tallies.length > 0 && (
          <div className="space-y-3">
            {tallies.map(t => {
              const meta = getCandidateMeta(t.name)
              const pct = totalVotes > 0 ? (t.count / totalVotes) * 100 : 0
              return (
                <article
                  key={t.name}
                  className="flex items-center gap-3 rounded-2xl border border-slate-800/80 bg-slate-950/70 px-3 py-3"
                >
                  <div className="flex items-center gap-3 min-w-[160px]">
                    <div className="h-10 w-10 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
                      <img
                        src={meta.image_url || ''}
                        alt={t.name}
                        className="h-full w-full object-cover"
                        onError={e => {
                          e.currentTarget.src =
                            'https://avatars.dicebear.com/api/identicon/' +
                            encodeURIComponent(t.name || 'candidate') +
                            '.svg'
                        }}
                      />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-50">
                        {t.name}
                      </div>
                      <div className="text-[0.7rem] text-slate-400">
                        {meta.party || 'Independent'}
                      </div>
                    </div>
                  </div>

                  <div className="flex-1">
                    <div className="mb-1 flex items-center justify-between text-[0.7rem] text-slate-300">
                      <span>
                        {t.count} vote{t.count === 1 ? '' : 's'}
                      </span>
                      <span className="font-mono text-sky-300">
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-900">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
