import React, { useEffect, useMemo, useState } from "react";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8000";

export default function ResultsPage() {
  const [candidates, setCandidates] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [electionOver, setElectionOver] = useState(false);
  const [checkingElection, setCheckingElection] = useState(true);

  // -----------------------------
  // Load election status
  // -----------------------------
  const loadElectionStatus = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/election/status`);
      if (!res.ok) throw new Error("Election status fetch failure");
      const data = await res.json();
      setElectionOver(!!data.election_over);
    } catch (err) {
      console.error(err);
      setError("Unable to determine election status.");
    } finally {
      setCheckingElection(false);
    }
  };

  // -----------------------------
  // Load candidates + ledger
  // -----------------------------
  const loadData = async () => {
    if (!electionOver) return; // do not load results before election ends

    setLoading(true);
    setError("");

    try {
      // Load candidates
      const cRes = await fetch(`${BACKEND_URL}/candidates`);
      if (!cRes.ok) throw new Error(`Candidates error ${cRes.status}`);
      const cData = await cRes.json();
      setCandidates(Array.isArray(cData) ? cData : []);

      // Load ledger (votes)
      const lRes = await fetch(`${BACKEND_URL}/ledger/full`);
      if (!lRes.ok) throw new Error(`Ledger error ${lRes.status}`);
      const lData = await lRes.json();
      setLedger(Array.isArray(lData) ? lData : []);
    } catch (err) {
      console.error(err);
      setError("Unable to load results.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadElectionStatus();
  }, []);

  useEffect(() => {
    if (electionOver) loadData();
  }, [electionOver]);

  // -----------------------------
  // TALLY VOTES
  // -----------------------------
  const { tallies, totalVotes, unknownVotes } = useMemo(() => {
    if (!electionOver) return { tallies: [], totalVotes: 0, unknownVotes: 0 };

    const counts = new Map();
    let total = 0;
    let unknown = 0;

    candidates.forEach((c) => {
      if (c?.name) counts.set(c.name, 0);
    });

    ledger.forEach((entry) => {
      let msg = entry.message?.trim();
      if (!msg) return;

      total += 1;

      // Extract candidate name ------------------------
      // expected: "candidate:<name>"
      let candidateName = null;

      if (msg.startsWith("candidate:")) {
        candidateName = msg.split("candidate:")[1].trim();
      } else {
        // For legacy support if frontend once sent raw names
        candidateName = msg;
      }

      // Tally -----------------------------------------
      if (counts.has(candidateName)) {
        counts.set(candidateName, counts.get(candidateName) + 1);
      } else {
        unknown += 1;
      }
    });


    const arr = [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    return { tallies: arr, totalVotes: total, unknownVotes: unknown };
  }, [candidates, ledger, electionOver]);

  const getCandidateMeta = (name) =>
    candidates.find((c) => c.name === name) || {};

  // ============================================================
  // RENDER
  // ============================================================

  if (checkingElection) {
    return (
      <div className="glass-card">
        <div className="glass-card-inner">
          <p className="text-slate-300 text-sm">Checking election status…</p>
        </div>
      </div>
    );
  }

  if (!electionOver) {
    return (
      <div className="glass-card">
        <div className="glass-card-inner text-center py-10">
          <h1 className="text-xl font-semibold text-slate-50">Results Locked</h1>
          <p className="text-slate-400 text-sm mt-2">
            The election is still ongoing. Results will only be available after
            the admin ends the election.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="glass-card">
      <div className="glass-card-inner">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-50">
              Election Results
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Votes are tallied from the local on-chain–mirrored ledger.
            </p>
          </div>
          <button
            className="btn-secondary btn-sm"
            onClick={loadData}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "Refresh"}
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

        {!loading && tallies.length === 0 && (
          <p className="text-xs text-slate-400">
            No votes found. The ledger is empty.
          </p>
        )}

        {!loading && tallies.length > 0 && (
          <div className="space-y-3">
            {tallies.map((t) => {
              const meta = getCandidateMeta(t.name);
              const pct = totalVotes > 0 ? (t.count / totalVotes) * 100 : 0;
              return (
                <article
                  key={t.name}
                  className="flex items-center gap-3 rounded-2xl border border-slate-800/80 bg-slate-950/70 px-3 py-3"
                >
                  <div className="flex items-center gap-3 min-w-[160px]">
                    <div className="h-10 w-10 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
                      <img
                        src={meta.image_url || ""}
                        alt={t.name}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src =
                            "https://avatars.dicebear.com/api/identicon/" +
                            encodeURIComponent(t.name || "candidate") +
                            ".svg";
                        }}
                      />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-50">
                        {t.name}
                      </div>
                      <div className="text-[0.7rem] text-slate-400">
                        {meta.party || "Independent"}
                      </div>
                    </div>
                  </div>

                  <div className="flex-1">
                    <div className="mb-1 flex items-center justify-between text-[0.7rem] text-slate-300">
                      <span>{t.count} vote(s)</span>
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
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
