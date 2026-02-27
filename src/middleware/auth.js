/**
 * Auth Middleware
 * Validates JWT token and attaches user info to req
 */

import { createClient } from '../config/supabase.js';

/**
 * Middleware: Authenticate user via JWT token
 * Expects: Authorization: Bearer <token>
 * Attaches: req.user (id, email, role, organization_id)
 * Attaches: req.supabase (Supabase client with user's token)
 */
export const authenticate = async (req, res, next) => {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'No token provided'
      });
    }

    const token = authHeader.split(' ')[1];

    // Create Supabase client with user's token
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY,
      {
        global: {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      }
    );

    // Validate token and get user
    const { data: { user }, error } = await supabase.auth.getUser();

    if (error || !user) {
      return res.status(401).json({
        error: 'Invalid or expired token'
      });
    }

    // Get user's organization_id and role from public.users
    const { data: userData, error: userError } = await supabase
      .from('users')
      .select('organization_id, role, is_active')
      .eq('id', user.id)
      .single();

    // Handle lookup errors
    if (userError) {
      console.error('public.users lookup error:', {
        user_id: user.id,
        code: userError.code,
        message: userError.message,
        details: userError.details,
        hint: userError.hint
      });

      return res.status(403).json({
        error: 'Profile lookup failed',
        details: userError.message,
        code: userError.code,
        hint: 'RLS policy may be blocking access or row does not exist'
      });
    }

    // Handle missing profile
    if (!userData) {
      console.error('No public.users profile found for auth user:', user.id);

      return res.status(403).json({
        error: 'No public.users profile for this auth user',
        hint: 'Run onboarding trigger or manually insert row into public.users'
      });
    }

    if (!userData.is_active) {
      return res.status(403).json({
        error: 'User account is deactivated'
      });
    }

    // Attach user info to request
    req.user = {
      id: user.id,
      email: user.email,
      role: userData.role,
      organization_id: userData.organization_id
    };

    // Attach Supabase client (with user's token for RLS)
    req.supabase = supabase;

    next();

  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({
      error: 'Authentication failed',
      details: error.message
    });
  }
};

/**
 * Middleware: Check if user has required role
 * @param {Array} allowedRoles - ['admin', 'manager', 'employee']
 */
export const requireRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Insufficient permissions'
      });
    }

    next();
  };
};
