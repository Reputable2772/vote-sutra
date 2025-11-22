import React, { createContext, useContext, useState, useEffect } from 'react'

const VoteContext = createContext(null)

export function VoteProvider({ children }) {
  const [epic, setEpic] = useState('')
  const [sessionToken, setSessionToken] = useState(null)
  const [sessionActive, setSessionActive] = useState(false)

  const [keysGenerated, setKeysGenerated] = useState(false)
  const [privateKeyDownloaded, setPrivateKeyDownloaded] = useState(false)
  const [publicKeyPem, setPublicKeyPem] = useState(null)
  const [publicKeyB64, setPublicKeyB64] = useState(() => {
    return localStorage.getItem('publicKeyB64') || null
  })
  const [cryptoKeyPair, setCryptoKeyPair] = useState(null)
  const [hasVoted, setHasVoted] = useState(false)

  useEffect(() => {
    if (publicKeyB64) {
      localStorage.setItem('publicKeyB64', publicKeyB64)
    }
  }, [publicKeyB64])

  const value = {
    epic,
    setEpic,
    sessionToken,
    setSessionToken,
    sessionActive,
    setSessionActive,
    keysGenerated,
    setKeysGenerated,
    privateKeyDownloaded,
    setPrivateKeyDownloaded,
    publicKeyPem,
    setPublicKeyPem,
    publicKeyB64,
    setPublicKeyB64,
    cryptoKeyPair,
    setCryptoKeyPair,
    hasVoted,
    setHasVoted,
  }

  return <VoteContext.Provider value={value}>{children}</VoteContext.Provider>
}

export function useVote() {
  const ctx = useContext(VoteContext)
  if (!ctx) throw new Error('useVote must be used within VoteProvider')
  return ctx
}
