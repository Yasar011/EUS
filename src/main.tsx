import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// A customer's chat link (#/chat/<token>) opens only their chat, without the staff app or a login.
const CustomerChat = lazy(() => import('./ops/ui/CustomerChat'));
const chat = window.location.hash.match(/^#\/chat\/([A-Za-z0-9_-]{20,})$/)?.[1];

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {chat ? <Suspense fallback={null}><CustomerChat token={chat} /></Suspense> : <App />}
  </React.StrictMode>,
);
