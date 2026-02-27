/**
 * Auth Controller
 * Handles Authentication: Register, Login, Logout, Me
 */

import { supabase, getUserFromToken, createClient } from '../config/supabase.js';

/**
 * POST /api/auth/register
 * Registriert neuen User
 */
export const register = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json({
        error: 'Email and password required'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: 'Password must be at least 6 characters'
      });
    }

    // Register with Supabase
    const { data, error } = await supabase.auth.signUp({
      email,
      password
    });

    if (error) {
      return res.status(400).json({
        error: error.message
      });
    }

    // Success
    res.status(201).json({
      message: data.session
        ? 'Registration successful'
        : 'Registration successful. Please check your email to confirm your account.',
      user: data.user,
      session: data.session,
      emailConfirmationRequired: !data.session
    });

  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({
      error: 'Registration failed'
    });
  }
};

/**
 * POST /api/auth/login
 * User Login
 */
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res.status(400).json({
        error: 'Email and password required'
      });
    }

    // Login with Supabase
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      return res.status(401).json({
        error: 'Invalid credentials'
      });
    }

    // Success
    res.status(200).json({
      message: 'Login successful',
      user: data.user,
      session: data.session
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      error: 'Login failed'
    });
  }
};

/**
 * POST /api/auth/logout
 * User Logout (invalidates token)
 */
export const logout = async (req, res) => {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'No token provided'
      });
    }

    const token = authHeader.split(' ')[1];

    // Logout from Supabase (invalidates all sessions)
    const { error } = await supabase.auth.admin.signOut(token);

    if (error) {
      console.error('Logout error:', error);
    }

    // Always return success (even if token was invalid)
    res.status(200).json({
      message: 'Logout successful'
    });

  } catch (error) {
    console.error('Logout error:', error);
    res.status(200).json({
      message: 'Logout successful'
    });
  }
};

/**
 * GET /api/auth/me
 * Get current logged-in user
 * Expects: Authorization: Bearer <token>
 */
export const me = async (req, res) => {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'No token provided'
      });
    }

    const token = authHeader.split(' ')[1];

    // Create Supabase client with user's token (for RLS)
    const userSupabase = createClient(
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
    const { data: { user }, error } = await userSupabase.auth.getUser();

    if (error || !user) {
      return res.status(401).json({
        error: 'Invalid or expired token'
      });
    }

    // Get role and organization from public.users (with RLS)
    const { data: userData, error: userError } = await userSupabase
      .from('users')
      .select('organization_id, role, is_active')
      .eq('id', user.id)
      .single();

    if (userError || !userData) {
      return res.status(403).json({
        error: 'User profile not found in public.users'
      });
    }

    // Return user data with role and organization
    res.status(200).json({
      user: {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
        role: userData.role,
        organization_id: userData.organization_id,
        is_active: userData.is_active
      }
    });

  } catch (error) {
    console.error('Me error:', error);
    res.status(500).json({
      error: 'Failed to get user'
    });
  }
};
