import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { SpeechProvider } from './lib/SpeechContext.jsx';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource-variable/sora';
import './index.css';
import './look/shell.css';
import './look/wake.css';
import './look/look.js';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <SpeechProvider>
      <App />
    </SpeechProvider>
  </React.StrictMode>
);
