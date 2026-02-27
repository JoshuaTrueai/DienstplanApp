/**
 * Server Konfiguration
 * Zentrale Konfiguration für den Express Server
 */

import dotenv from 'dotenv';

// Lade Environment Variables
dotenv.config();

export const serverConfig = {
  // Server Port
  port: process.env.PORT || 3000,
  
  // Environment
  env: process.env.NODE_ENV || 'development',
  
  // CORS Settings
  cors: {
    origin: process.env.CORS_ORIGIN || '*',
    credentials: true
  },
  
  // Supabase (für später vorbereitet)
  supabase: {
    url: process.env.SUPABASE_URL || '',
    key: process.env.SUPABASE_KEY || ''
  }
};
