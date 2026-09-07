import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './authFetch';
import App from './App';
import reportWebVitals from './reportWebVitals';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';
import { notifyUpdateReady } from './components/PwaPrompts';
import { consumeSessionHandoff } from './utils/sessionHandoff';

consumeSessionHandoff();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();

// Opt in to PWA behavior: precached app shell, offline support, and an
// in-app "update available" prompt instead of CRA's default silent unregister().
serviceWorkerRegistration.register({ onUpdate: notifyUpdateReady });
