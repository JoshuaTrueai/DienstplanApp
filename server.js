/**
 * PPM Planner - Server
 * Haupt-Server-Datei für die Dienstplan-Software
 */

import express from 'express';
import cors from 'cors';
import { serverConfig } from './src/config/server.config.js';
import apiRoutes from './src/routes/index.js';

// Express App initialisieren
const app = express();

// Middleware
app.use(cors(serverConfig.cors));        // CORS aktivieren
app.use(express.json());                  // JSON Body Parser
app.use(express.urlencoded({ extended: true })); // URL-encoded Parser
app.use(express.static('public'));        // Statische Dateien aus /public

// API Routes
app.use('/api', apiRoutes);

// Root Route - Landing Page
app.get('/', (req, res) => {
  res.sendFile('index.html', { root: './public' });
});

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Route not found',
    path: req.path
  });
});

// Error Handler
app.use((err, req, res, next) => {
  console.error('Server Error:', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: serverConfig.env === 'development' ? err.message : undefined
  });
});

// Server starten
const PORT = serverConfig.port;
app.listen(PORT, () => {
  console.log(`\n🚀 PPM Planner Server läuft!`);
  console.log(`📍 URL: http://localhost:${PORT}`);
  console.log(`🌍 Environment: ${serverConfig.env}\n`);
});
