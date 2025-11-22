import React from 'react'
import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import VotePage from './pages/Vote'
import VerifyPage from './pages/Verify'
import AdminPage from './pages/Admin'
import ResultsPage from './pages/Results'

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<VotePage />} />
        <Route path="/verify" element={<VerifyPage />} />
            <Route path="/results" element={<ResultsPage />} />
        <Route path="/admin" element={<AdminPage />} />
      </Routes>
    </Layout>
  )
}
