import React, { useEffect, useState } from 'react'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000'

export default function AdminPage() {
  const [adminPassword, setAdminPassword] = useState('')
  const [name, setName] = useState('')
  const [party, setParty] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [status, setStatus] = useState('')
  const [statusType, setStatusType] = useState('')
  const [candidates, setCandidates] = useState([])
  const [loading, setLoading] = useState(false)
  const [electionState, setElectionState] = useState(null)
  const [results, setResults] = useState(null)

  const setMsg = (msg, type = '') => {
    setStatus(msg)
    setStatusType(type)
  }

  const loadCandidates = async () => {
    setLoading(true)
    try {
      const res = await fetch(`${BACKEND_URL}/candidates`)
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const data = await res.json()
      setCandidates(Array.isArray(data) ? data : [])
    } catch {
      setMsg('Unable to load candidates.', 'err')
    } finally {
      setLoading(false)
    }
  }

  const loadElectionState = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/`)
      const info = await res.json()
      // does not include state — call a dedicated endpoint
      const st = await fetch(`${BACKEND_URL}/ledger/full`)
      if (st.status === 403) {
        setElectionState("open")
        setResults(null)
      } else {
        setElectionState("closed")
      }
    } catch {
      /* ignore */
    }
  }

  const loadResults = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/results/summary`)
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const data = await res.json()
      setResults(data)
      setMsg("Results loaded.", "ok")
    } catch {
      setMsg("Unable to load results (election may still be open).", "err")
    }
  }

  useEffect(() => {
    loadCandidates()
    loadElectionState()
  }, [])

  // =========================
  // Candidate operations
  // =========================

  const addCandidate = async () => {
    if (!adminPassword || !name.trim()) {
      setMsg('Admin password and name are required.', 'err')
      return
    }
    try {
      const res = await fetch(`${BACKEND_URL}/admin/candidates/add`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'admin-password': adminPassword,
        },
        body: JSON.stringify({ name, party, image_url: imageUrl }),
      })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      setMsg('Candidate added.', 'ok')
      setName('')
      setParty('')
      setImageUrl('')
      loadCandidates()
    } catch {
      setMsg('Could not add candidate.', 'err')
    }
  }

  const removeCandidate = async candidateName => {
    if (!adminPassword) {
      setMsg('Admin password is required.', 'err')
      return
    }
    try {
      const res = await fetch(`${BACKEND_URL}/admin/candidates/remove`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'admin-password': adminPassword,
        },
        body: JSON.stringify({ name: candidateName }),
      })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      setMsg('Candidate removed.', 'ok')
      loadCandidates()
    } catch {
      setMsg('Could not remove candidate.', 'err')
    }
  }

  // =========================
  // Election state operations
  // =========================

  const openElection = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/admin/election/open`, {
        method: "POST",
        headers: {
          "admin-password": adminPassword,
        },
      })
      if (!res.ok) throw new Error()
      setElectionState("open")
      setResults(null)
      setMsg("Election opened. Voting enabled.")
    } catch {
      setMsg("Failed to open election.", "err")
    }
  }

  const closeElection = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/admin/election/close`, {
        method: "POST",
        headers: {
          "admin-password": adminPassword,
        },
      })
      if (!res.ok) throw new Error()
      setElectionState("closed")
      setMsg("Election closed. Results unlocked.")
    } catch {
      setMsg("Failed to close election.", "err")
    }
  }

  const resetElection = async () => {
    if (!window.confirm("⚠ This will ERASE ALL DATA. Continue?")) return

    try {
      const res = await fetch(`${BACKEND_URL}/admin/election/reset`, {
        method: "POST",
        headers: {
          "admin-password": adminPassword,
        },
      })
      if (!res.ok) throw new Error()
      setElectionState("open")
      setResults(null)
      loadCandidates()
      setMsg("Election reset. All data wiped.", "ok")
    } catch {
      setMsg("Failed to reset election.", "err")
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      {/* --------------------------- */}
      {/* Candidate Management */}
      {/* --------------------------- */}

      <section className="glass-card">
        <div className="glass-card-inner">
          <h1 className="text-base font-semibold text-slate-50">
            Admin · Candidates
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Manage the list of candidates.
          </p>

          <div className="mt-3 space-y-3">
            <div>
              <label className="text-xs text-slate-300">Admin password</label>
              <input
                type="password"
                className="input"
                placeholder="Enter admin password"
                value={adminPassword}
                onChange={e => setAdminPassword(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="text-xs text-slate-300">Name</label>
                <input
                  className="input"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Candidate name"
                />
              </div>
              <div>
                <label className="text-xs text-slate-300">Party</label>
                <input
                  className="input"
                  value={party}
                  onChange={e => setParty(e.target.value)}
                  placeholder="Party name"
                />
              </div>
              <div>
                <label className="text-xs text-slate-300">Image URL</label>
                <input
                  className="input"
                  value={imageUrl}
                  onChange={e => setImageUrl(e.target.value)}
                  placeholder="https://…"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button className="btn-primary btn-sm" onClick={addCandidate}>
                Add candidate
              </button>
              <button
                className="btn-secondary btn-sm"
                onClick={loadCandidates}
                disabled={loading}
              >
                {loading ? "Refreshing…" : "Refresh list"}
              </button>
            </div>

            <div
              className={`mt-1 min-h-[1.25rem] text-xs ${statusType === "ok"
                ? "text-emerald-400"
                : statusType === "err"
                  ? "text-rose-400"
                  : "text-slate-400"
                }`}
            >
              {status}
            </div>

            {/* Candidates List */}
            <div className="mt-2 space-y-2 text-xs">
              {candidates.map(c => (
                <article
                  key={c.name}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3 py-2"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
                      <img
                        src={c.image_url || ""}
                        alt={c.name || "Candidate"}
                        className="h-full w-full object-cover"
                        onError={e => {
                          e.currentTarget.src =
                            "https://avatars.dicebear.com/api/identicon/" +
                            encodeURIComponent(c.name || "candidate") +
                            ".svg"
                        }}
                      />
                    </div>
                    <div>
                      <div className="font-medium text-slate-100">
                        {c.name}
                      </div>
                      <div className="text-[0.7rem] text-slate-400">
                        {c.party || "Independent"}
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn-secondary btn-sm"
                    onClick={() => removeCandidate(c.name)}
                  >
                    Remove
                  </button>
                </article>
              ))}
              {candidates.length === 0 && !loading && (
                <p className="text-[0.75rem] text-slate-400">
                  No candidates yet. Add one above.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------- */}
      {/* Election Control Panel */}
      {/* --------------------------- */}

      <section className="glass-card">
        <div className="glass-card-inner">
          <h2 className="text-sm font-semibold text-slate-50">
            Election Controls
          </h2>

          <p className="mt-1 text-xs text-slate-400">
            Open/close elections or reset all data.
          </p>

          <div className="mt-4 grid gap-3 text-xs">

            <button className="btn-secondary" onClick={openElection}>
              Open Election
            </button>

            <button className="btn-secondary" onClick={closeElection}>
              Close Election
            </button>

            <button
              className="btn-danger"
              onClick={resetElection}
            >
              Reset Election (Erase ALL data)
            </button>

            {electionState === "closed" && (
              <button className="btn-primary" onClick={loadResults}>
                Load Results Summary
              </button>
            )}
          </div>

          {results && (
            <div className="mt-4 text-xs">
              <h3 className="text-slate-100 font-medium mb-3">Results Summary</h3>

              <p className="text-slate-300 mb-2">
                Total votes: {results.total_votes}
              </p>

              <div className="space-y-2">
                {results.results.map(r => (
                  <div
                    key={r.candidate}
                    className="border border-slate-800 p-2 rounded-lg bg-slate-950/60"
                  >
                    <div className="text-slate-100 font-medium">
                      {r.candidate}
                    </div>
                    <div className="text-slate-400">
                      {r.votes} vote(s) — {r.percentage}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
