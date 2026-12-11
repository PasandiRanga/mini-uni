import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  isActive: boolean;
  emailVerified?: boolean;
  currency?: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, role: string) => Promise<User | null>;
  register: (email: string, password: string, firstName: string, lastName: string, phone: string, role: string) => Promise<User | null>;
  logout: () => Promise<void>;
  clearAuth: () => void;
  /** Re-reads the current user from the server (e.g. after verifying email). */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Initialize auth by checking session from server
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        // no-store: never replay a cached 401 from before the user signed in,
        // otherwise the session is missed on later loads until an explicit login.
        const response = await fetch('/api/auth/me', { cache: 'no-store' });
        if (response.ok) {
          const userData = await response.json();
          setUser(userData);
        } else {
          // Clear any local state if server says unauthorized
          setUser(null);
        }
      } catch (error) {
        console.error('Failed to fetch user session:', error);
      } finally {
        setIsLoading(false);
      }
    };

    initializeAuth();
  }, []);

  const login = async (email: string, password: string, role: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        // The API reports `error` (plus a `code` callers can branch on).
        throw Object.assign(new Error(body.error || body.message || 'Login failed'), { code: body.code });
      }

      const data = await response.json();

      // Normalize role casing from backend
      const normalizedUser = data.user && typeof data.user.role === 'string'
        ? { ...data.user, role: data.user.role.toUpperCase() }
        : data.user;

      setUser(normalizedUser);
      // Wait a tick so consumers receive the updated auth state
      await new Promise((res) => setTimeout(res, 0));
      return normalizedUser ?? null;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (email: string, password: string, firstName: string, lastName: string, phone: string, role: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, firstName, lastName, phone, role }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Registration failed');
      }

      const data = await response.json();

      // Normalize role casing from backend
      const normalizedUser = data.user && typeof data.user.role === 'string'
        ? { ...data.user, role: data.user.role.toUpperCase() }
        : data.user;

      setUser(normalizedUser);
      // Wait a tick so consumers receive the updated auth state
      await new Promise((res) => setTimeout(res, 0));
      return normalizedUser ?? null;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      await fetch(`/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }).catch((error) => {
        console.warn('Backend logout failed, proceeding with client-side cleanup:', error);
      });

      clearAuth();
    } finally {
      setIsLoading(false);
    }
  };

  const clearAuth = () => {
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      const response = await fetch('/api/auth/me', { cache: 'no-store' });
      if (response.ok) {
        const userData = await response.json();
        setUser(userData && typeof userData.role === 'string'
          ? { ...userData, role: userData.role.toUpperCase() }
          : userData);
      }
    } catch (error) {
      console.error('Failed to refresh user session:', error);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        clearAuth,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
