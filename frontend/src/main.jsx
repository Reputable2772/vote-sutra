import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'
import { VoteProvider } from './context/VoteContext'

console.log(import.meta.env);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <VoteProvider>
        <App />
      </VoteProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
