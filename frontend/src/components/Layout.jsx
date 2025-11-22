import React from 'react'
import Navbar from './Navbar'

export default function Layout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-50">
      <Navbar />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-5 sm:py-7">
        {children}
      </main>
      <footer className="border-t border-slate-900/80 bg-slate-950/90 py-3 text-center text-[0.7rem] text-slate-500">
        Your identity is used only to verify eligibility. Your vote remains private.
      </footer>
    </div>
  )
}
