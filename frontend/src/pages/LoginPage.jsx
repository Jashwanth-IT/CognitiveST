import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { Activity, Lock, Mail, User } from 'lucide-react';
import api from '../api/axios';

export default function LoginPage() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { setAuth } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isSignUp) {
        // Register new user (Doctor role)
        const { data } = await api.post('/auth/register', {
          name,
          email,
          password,
          role: 'doctor',
        });

        // Save token to localStorage & Zustand auth store
        if (data.token) {
          localStorage.setItem('token', data.token);
          setAuth(data.token, data.user);
        }
        navigate('/dashboard');
      } else {
        // Authenticate existing user
        const { data } = await api.post('/auth/login', { email, password });

        if (data.token) {
          localStorage.setItem('token', data.token);
          setAuth(data.token, data.user);
        }
        navigate('/dashboard');
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          (isSignUp ? 'Registration failed. Please try again.' : 'Login failed. Please check your credentials.')
      );
    } finally {
      setLoading(false);
    }
  };

  const toggleMode = () => {
    setIsSignUp((prev) => !prev);
    setError('');
  };

  return (
    <div className="min-h-screen bg-surface-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo Header */}
        <div className="text-center mb-8">
          <div className="inline-flex w-16 h-16 rounded-2xl bg-primary-600 items-center justify-center mb-4 shadow-lg shadow-primary-600/30">
            <Activity className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white">
            {isSignUp ? 'Create Account' : 'CDSS Portal'}
          </h1>
          <p className="text-slate-400 mt-2">
            {isSignUp ? 'Register as a Clinical User' : 'Clinical Decision Support System'}
          </p>
        </div>

        {/* Form Card */}
        <div className="card">
          <form onSubmit={handleSubmit} className="space-y-5" id="auth-form">
            {/* Full Name field (Sign Up mode only) */}
            {isSignUp && (
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1.5" htmlFor="name">
                  Full Name
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    id="name"
                    type="text"
                    required={isSignUp}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-surface-800 border border-surface-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
                    placeholder="Dr. Alex Taylor"
                  />
                </div>
              </div>
            )}

            {/* Email Field */}
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5" htmlFor="email">
                Email address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-surface-800 border border-surface-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
                  placeholder="doctor@cdss.com"
                />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5" htmlFor="password">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  id="password"
                  type="password"
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-surface-800 border border-surface-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {/* Error Banner */}
            {error && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
                {error}
              </div>
            )}

            {/* Submit Button */}
            <button
              id="auth-submit-btn"
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-2.5"
            >
              {loading
                ? isSignUp
                  ? 'Registering...'
                  : 'Signing in...'
                : isSignUp
                ? 'Register & Login'
                : 'Sign in'}
            </button>
          </form>

          {/* Mode Toggle Link */}
          <div className="mt-5 pt-4 border-t border-surface-800 text-center text-sm">
            <span className="text-slate-400">
              {isSignUp ? 'Already have an account? ' : "Don't have an account? "}
            </span>
            <button
              type="button"
              onClick={toggleMode}
              className="text-primary-400 hover:text-primary-300 font-semibold focus:outline-none underline ml-1"
            >
              {isSignUp ? 'Log In' : 'Sign Up'}
            </button>
          </div>
        </div>

        <p className="text-center text-xs text-slate-600 mt-6">
          CDSS v1.0 — For authorized clinical personnel only
        </p>
      </div>
    </div>
  );
}
