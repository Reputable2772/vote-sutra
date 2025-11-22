import React from 'react'
import { NavLink } from 'react-router-dom'

export default function Navbar() {
  const linkBase =
    'text-xs sm:text-sm px-3 py-1.5 rounded-full border border-slate-700/80 text-slate-300 hover:border-sky-400/80 hover:text-sky-300 transition'
  const linkActive =
    'bg-slate-900/80 border-sky-500 text-sky-300 shadow-md shadow-sky-900/80'

  return (
    <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-emerald-400 text-slate-950 text-lg">
            🗳️
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wide text-slate-100">
              Anonymous Voting
            </div>
            <div className="text-[0.65rem] uppercase tracking-[0.18em] text-slate-400">
              Secure · Simple · Private
            </div>
          </div>
        </div>

        <nav className="flex items-center gap-2 text-xs">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `${linkBase} ${isActive ? linkActive : ''}`
            }
          >
            Vote
          </NavLink>
          <NavLink
            to="/verify"
            className={({ isActive }) =>
              `${linkBase} ${isActive ? linkActive : ''}`
            }
          >
            Verify Vote
          </NavLink>
          <NavLink
            to="/results"
            className={({ isActive }) =>
              `${linkBase} ${isActive ? linkActive : ''}`
            }
          >
            Results
          </NavLink>
        </nav>
      </div>
    </header>
  )
}
