import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { api, ApiError } from '@/lib/api'
import { keys, useSession } from '@/lib/queries'
import type { User } from '@/lib/types'

const schema = z.object({
  email: z.email('Enter your work email'),
  password: z.string().min(1, 'Enter your password'),
})
type Values = z.infer<typeof schema>

type DemoAccount = { role: string; label: string; email: string; password: string }

export function homeFor(user: User) {
  return user.role === 'kitchen' ? '/kitchen' : '/admin'
}

function safeNext(next: string | null, user: User) {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return homeFor(user)
  if (user.role === 'kitchen' && !next.startsWith('/kitchen')) return '/kitchen'
  return next
}

export function LoginPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const session = useSession()
  const demo = useQuery({ queryKey: ['demo-accounts'], queryFn: () => api<DemoAccount[]>('/auth/demo-accounts') })
  const { register, handleSubmit, setValue, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  })

  const login = useMutation({
    mutationFn: (v: Values) => api<User>('/auth/login', { method: 'POST', body: v }),
    onSuccess: (user) => {
      qc.setQueryData(keys.me, user)
      navigate(safeNext(params.get('next'), user), { replace: true })
    },
  })

  if (session.data) return <Navigate to={safeNext(params.get('next'), session.data)} replace />

  const err = login.error instanceof ApiError ? login.error.message : login.error ? 'Sign-in failed' : null

  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <img src="/images/kitchen.webp" alt="" className="absolute inset-0 size-full object-cover" />
        <Link to="/" className="absolute left-10 top-8 font-display text-3xl text-linen">
          MESA
        </Link>
      </div>
      <div className="flex flex-col justify-center px-6 py-16 sm:px-16">
        <div className="mx-auto w-full max-w-sm">
          <Link to="/" className="font-display text-3xl lg:hidden">
            MESA
          </Link>
          <h1 className="mt-10 font-display text-4xl lg:mt-0">Staff sign in</h1>
          <p className="mt-2 text-muted-foreground">Managers go to the dashboard, the kitchen goes to the order board.</p>

          <form className="mt-10 space-y-5" noValidate onSubmit={handleSubmit((v) => login.mutate(v))}>
            <label className="block">
              <span className="text-sm font-medium">Email</span>
              <input
                type="email"
                autoComplete="username"
                className="mt-1.5 h-12 w-full rounded-md border border-input bg-paper px-4 outline-none focus-visible:border-ring"
                {...register('email')}
              />
              {formState.errors.email && <span className="mt-1 block text-sm text-ember">{formState.errors.email.message}</span>}
            </label>
            <label className="block">
              <span className="text-sm font-medium">Password</span>
              <input
                type="password"
                autoComplete="current-password"
                className="mt-1.5 h-12 w-full rounded-md border border-input bg-paper px-4 outline-none focus-visible:border-ring"
                {...register('password')}
              />
              {formState.errors.password && (
                <span className="mt-1 block text-sm text-ember">{formState.errors.password.message}</span>
              )}
            </label>
            {err && (
              <p role="alert" className="rounded-md bg-ember/8 px-4 py-3 text-sm text-ember">
                {err}
              </p>
            )}
            <Button type="submit" size="lg" className="h-12 w-full rounded-full text-base" disabled={login.isPending}>
              {login.isPending ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          {demo.data && demo.data.length > 0 && (
            <div className="mt-10 border-t border-line pt-6">
              <p className="text-sm font-medium">Demo accounts</p>
              <p className="mt-1 text-sm text-muted-foreground">This is a portfolio demo. Pick an account to fill the form.</p>
              <div className="mt-4 grid gap-2">
                {demo.data.map((a) => (
                  <button
                    key={a.email}
                    type="button"
                    onClick={() => {
                      setValue('email', a.email)
                      setValue('password', a.password)
                    }}
                    className="flex items-center justify-between rounded-md border border-line px-4 py-3 text-left text-sm transition-colors hover:border-ink/40"
                  >
                    <span className="font-medium">{a.label}</span>
                    <span className="text-muted-foreground">{a.email}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
