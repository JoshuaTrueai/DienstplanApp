/**
 * Supabase Client Configuration
 * Initialisiert Supabase für Authentication
 */

import { createClient as supabaseCreateClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

// Export createClient for middleware
export const createClient = supabaseCreateClient;

// Supabase Client für Backend
export const supabase = supabaseCreateClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

// Admin Client (optional - nur für Backend Admin Tasks)
export const supabaseAdmin = supabaseCreateClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

/**
 * Validiert JWT Token und gibt User zurück
 * @param {string} token - JWT Access Token
 * @returns {Promise<object>} User Object oder null
 */
export async function getUserFromToken(token) {
  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error) throw error;
    return user;
  } catch (error) {
    console.error('Token validation failed:', error.message);
    return null;
  }
}
