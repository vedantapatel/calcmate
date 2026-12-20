'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Lock,
  Mail,
  User,
  Building2,
  KeyRound,
  Phone,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UmiyaSolutionsLogo } from '@/components/ui/brand-watermark';
import { QuickPublicCalculator } from '@/components/calculator/quick-public-calculator';
import { cn } from '@/lib/utils/cn';

type PortalType = 'admin' | 'employee';
type ActionMode = 'login' | 'setup';

export default function LoginPage() {
  const router = useRouter();
  const configured = isSupabaseConfigured();

  const [portal, setPortal] = useState<PortalType>('admin');
  const [action, setAction] = useState<ActionMode>('login');

  // Shared fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  // Organisation fields (used only in setup: Create Org / Join Org)
  const [orgName, setOrgName] = useState('');
  const [orgCode, setOrgCode] = useState('');
  const [joiningPassword, setJoiningPassword] = useState('');
  const [phone, setPhone] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function switchPortal(next: PortalType) {
    setPortal(next);
    setError(null);
    setMessage(null);
  }

  function switchAction(next: ActionMode) {
    setAction(next);
    setError(null);
    setMessage(null);
  }

  async function ensureSignedInSession(
    supabase: ReturnType<typeof createClient>,
    userEmail: string,
    userPass: string,
    fullName: string
  ): Promise<boolean> {
    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email: userEmail,
      password: userPass,
      options: {
        data: { display_name: fullName },
      },
    });

    if (signUpError) {
      if (signUpError.message.toLowerCase().includes('already')) {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: userEmail,
          password: userPass,
        });
        if (signInErr) {
          setError(signInErr.message);
          return false;
        }
        return true;
      }
      setError(signUpError.message);
      return false;
    }

    if (!signUpData.session) {
      const { error: autoSignInErr } = await supabase.auth.signInWithPassword({
        email: userEmail,
        password: userPass,
      });
      if (autoSignInErr) {
        setError(autoSignInErr.message);
        return false;
      }
    }

    return true;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) {
      setError(
        'Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.'
      );
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const supabase = createClient();

      if (action === 'login') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }

        const { data: prof } = await supabase
          .from('user_profiles')
          .select('role')
          .eq('id', data.user.id)
          .single<{ role: string }>();

        if (portal === 'admin' && prof?.role === 'employee') {
          await supabase.auth.signOut();
          setError('This account is an Employee account. Please use the Employee login option.');
          return;
        }

        router.push(prof?.role === 'employee' ? '/calculator' : '/');
        router.refresh();
        return;
      }

      if (portal === 'admin') {
        const ok = await ensureSignedInSession(
          supabase,
          email.trim(),
          password,
          displayName.trim() || 'Admin'
        );
        if (!ok) return;

        const { error: rpcError } = await supabase.rpc('create_organisation_and_admin', {
          p_org_name: orgName.trim(),
          p_org_code: orgCode.trim().toUpperCase(),
          p_joining_password: joiningPassword,
          p_display_name: displayName.trim() || email.split('@')[0],
        });

        if (rpcError) {
          setError(rpcError.message);
          return;
        }

        router.push('/');
        router.refresh();
        return;
      }

      const ok = await ensureSignedInSession(
        supabase,
        email.trim(),
        password,
        displayName.trim() || email.split('@')[0]
      );
      if (!ok) return;

      const { error: rpcError } = await supabase.rpc('join_organisation_as_employee', {
        p_org_code: orgCode.trim().toUpperCase(),
        p_joining_password: joiningPassword,
        p_display_name: displayName.trim() || email.split('@')[0],
        p_phone: phone.trim() || null,
      });

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      router.push('/calculator');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  const setupLabel = portal === 'admin' ? 'Create Organisation' : 'Join Organisation';
  const loginLabel = 'Login in Organisation';

  return (
    <div className="min-h-screen bg-[#FAF8F5] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Large Premium Umiya Solutions Header */}
        <motion.header
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-3xl border border-[#B85D32]/40 bg-gradient-to-r from-[#090E1A] via-[#121D33] to-[#090E1A] px-6 py-7 sm:px-10 sm:py-9 shadow-[0_18px_50px_rgba(11,17,32,0.22)]"
        >
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#B85D32]/15 blur-3xl" />
          <div className="pointer-events-none absolute -left-16 -bottom-16 h-56 w-56 rounded-full bg-[#D97742]/10 blur-3xl" />

          <div className="relative flex flex-col sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
            <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
              <UmiyaSolutionsLogo className="h-16 w-16 shrink-0 drop-shadow-[0_6px_18px_rgba(217,119,66,0.35)]" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#E38B5B]">
                  Precision Industrial Suite
                </p>
                <h1
                  className="text-4xl sm:text-5xl font-bold tracking-wide text-white mt-1"
                  style={{ fontFamily: 'var(--font-cursive), cursive' }}
                >
                  Umiya Solutions
                </h1>
              </div>
            </div>

            <div className="sm:text-right">
              <p className="text-sm font-semibold text-slate-200">
                Material Calculator &amp; Ledger
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Sign in to your organisation or use the quick calculator
              </p>
            </div>
          </div>
        </motion.header>

        {/* Two Separate Panels: Left = Login Box (Admin / Employee), Right = Standalone Quick Calculator */}
        <div className="grid lg:grid-cols-12 gap-7 items-start">
          {/* Login Box */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 space-y-4"
          >
            {/* Level 1: Admin vs Employee */}
            <div className="grid grid-cols-2 rounded-2xl bg-[#EFEAE2] p-1.5 border border-[#E7E2DA]">
              {(
                [
                  { id: 'admin', label: 'Admin', icon: ShieldCheck },
                  { id: 'employee', label: 'Employee', icon: Users },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchPortal(item.id)}
                    className={cn(
                      'relative flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-sm font-bold transition-colors cursor-pointer',
                      portal === item.id ? 'text-white' : 'text-slate-700 hover:text-slate-900'
                    )}
                  >
                    {portal === item.id && (
                      <motion.span
                        layoutId="portal-pill"
                        transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                        className="absolute inset-0 rounded-xl bg-slate-900 shadow-sm"
                      />
                    )}
                    <Icon
                      className={cn(
                        'relative z-10 h-4 w-4',
                        portal === item.id ? 'text-[#E38B5B]' : 'text-slate-500'
                      )}
                    />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <Card>
              <CardHeader className="space-y-4">
                {/* Level 2: Sub-options inside Admin or Employee */}
                <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
                  {(
                    [
                      { id: 'login', label: loginLabel },
                      { id: 'setup', label: setupLabel },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => switchAction(sub.id)}
                      className={cn(
                        'relative rounded-lg py-2 px-2 text-xs font-semibold transition-colors cursor-pointer',
                        action === sub.id
                          ? 'text-slate-900'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      {action === sub.id && (
                        <motion.span
                          layoutId="sub-action-pill"
                          transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                          className="absolute inset-0 rounded-lg bg-white shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{sub.label}</span>
                    </button>
                  ))}
                </div>

                <div>
                  <CardTitle>
                    {portal === 'admin'
                      ? action === 'login'
                        ? 'Admin — Login in Organisation'
                        : 'Admin — Create Organisation'
                      : action === 'login'
                      ? 'Employee — Login in Organisation'
                      : 'Employee — Join Organisation'}
                  </CardTitle>
                  <CardDescription>
                    {action === 'login'
                      ? 'Enter your email and password to sign in'
                      : portal === 'admin'
                      ? 'Enter organisation details, your Admin password, and an Organisation Joining password'
                      : 'Enter your organisation code, joining password, and your personal account details'}
                  </CardDescription>
                </div>
              </CardHeader>

              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <AnimatePresence mode="wait">
                    {action === 'setup' && (
                      <motion.div
                        key={`${portal}-setup`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.16 }}
                        className="space-y-3"
                      >
                        {portal === 'admin' ? (
                          <div className="grid sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label className="text-xs font-semibold text-slate-700">
                                Organisation Name *
                              </label>
                              <div className="relative">
                                <Building2 className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                                <Input
                                  required
                                  placeholder="Enter organisation name"
                                  value={orgName}
                                  onChange={(e) => setOrgName(e.target.value)}
                                  className="pl-10"
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs font-semibold text-slate-700">
                                Organisation Code *
                              </label>
                              <Input
                                required
                                placeholder="Enter organisation code"
                                value={orgCode}
                                onChange={(e) => setOrgCode(e.target.value.toUpperCase())}
                                className="font-mono uppercase"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="grid sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label className="text-xs font-semibold text-slate-700">
                                Organisation Code *
                              </label>
                              <div className="relative">
                                <Building2 className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                                <Input
                                  required
                                  placeholder="Enter organisation code"
                                  value={orgCode}
                                  onChange={(e) => setOrgCode(e.target.value.toUpperCase())}
                                  className="pl-10 font-mono uppercase"
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs font-semibold text-slate-700">
                                Phone Number
                              </label>
                              <div className="relative">
                                <Phone className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                                <Input
                                  placeholder="Enter phone number"
                                  value={phone}
                                  onChange={(e) => setPhone(e.target.value)}
                                  className="pl-10"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-slate-700">
                            {portal === 'admin' ? 'Admin Full Name *' : 'Employee Full Name *'}
                          </label>
                          <div className="relative">
                            <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                            <Input
                              required
                              placeholder="Enter full name"
                              value={displayName}
                              onChange={(e) => setDisplayName(e.target.value)}
                              className="pl-10"
                            />
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Email Address *</label>
                    <div className="relative">
                      <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                      <Input
                        type="email"
                        required
                        placeholder="Enter email address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pl-10"
                      />
                    </div>
                  </div>

                  <div className={action === 'login' ? 'space-y-1' : 'grid sm:grid-cols-2 gap-3'}>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">
                        {action === 'login'
                          ? 'Password *'
                          : portal === 'admin'
                          ? 'Admin Login Password *'
                          : 'Employee Login Password *'}
                      </label>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
                        <Input
                          type="password"
                          required
                          minLength={8}
                          placeholder="Min 8 characters"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="pl-10"
                        />
                      </div>
                    </div>

                    {action === 'setup' && (
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700">
                          Organisation Joining Password *
                        </label>
                        <div className="relative">
                          <KeyRound className="h-4 w-4 text-[#B85D32] absolute left-3.5 top-3.5" />
                          <Input
                            type="password"
                            required
                            minLength={6}
                            placeholder="Min 6 characters"
                            value={joiningPassword}
                            onChange={(e) => setJoiningPassword(e.target.value)}
                            className="pl-10"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  {message && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{message}</span>
                    </div>
                  )}

                  <Button type="submit" className="w-full" size="lg" disabled={loading}>
                    {loading
                      ? 'Please wait...'
                      : action === 'login'
                      ? 'Login in Organisation'
                      : portal === 'admin'
                      ? 'Create Organisation'
                      : 'Join Organisation'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </motion.div>

          {/* Standalone Quick Calculator (Outside Login Box) */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6"
          >
            <QuickPublicCalculator />
          </motion.div>
        </div>
      </div>
    </div>
  );
}
