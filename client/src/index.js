import React from 'react';
import { createRoot } from 'react-dom/client';
// import { HelmetProvider } from 'react-helmet-async';
import { ThemeProvider } from './context/ThemeContext';
import App from './App';
import './styles/theme.css';   // must come before index.css
import './index.css';
import './styles/responsive.css';

const root = createRoot(document.getElementById('root'));
root.render(
  // <HelmetProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  // </HelmetProvider>
);