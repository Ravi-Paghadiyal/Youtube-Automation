'use client';

import * as React from 'react';
import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/';

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await signIn('credentials', {
        email,
        password,
        redirect: false,
        callbackUrl,
      });
      if (res?.error) {
        setError('Invalid email or password.');
        return;
      }
      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError('Unable to sign in right now. Check server logs.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FFF6E5] p-4">
      <Card className="w-full max-w-md bg-white">
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center border-[3px] border-[#111111] bg-[#FFD23F] rounded-[8px] font-display text-lg font-bold">
              AP
            </span>
            <div>
              <CardTitle className="text-2xl">AutoPost Login</CardTitle>
              <CardDescription>
                Single-admin access for YouTube & Instagram publishing.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="nb-chip flex items-center gap-2 bg-[#FF6B6B] px-3 py-2 text-sm font-bold"
              >
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <Label htmlFor="login-email" className="mb-1.5">
                Admin email
              </Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="admin@autopost.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="login-password" className="mb-1.5">
                Password
              </Label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              disabled={submitting}
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#FFF6E5] font-display text-lg font-bold">
          Loading login...
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
