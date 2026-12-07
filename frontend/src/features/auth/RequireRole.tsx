import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { ErrorState } from '@/components/mesa/states'
import { useSession } from '@/lib/queries'
import type { User } from '@/lib/types'
import { homeFor } from './LoginPage'

export function RequireRole({ roles, children }: { roles: User['role'][]; children: ReactNode }) {
  const { data: user, isLoading, isError, error, refetch } = useSession()
  const location = useLocation()
  if (isLoading)
    return (
      <div className="grid min-h-svh place-items-center text-muted-foreground" aria-busy="true">
        Loading…
      </div>
    )
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (!roles.includes(user.role))
    return (
      <div className="mx-auto max-w-md py-32 text-center">
        <h1 className="font-display text-3xl">This area is for managers</h1>
        <p className="mt-2 text-muted-foreground">Your account doesn’t have access to this page.</p>
        <Link to={homeFor(user)} className="mt-6 inline-block underline underline-offset-4">
          Go to your workspace
        </Link>
      </div>
    )
  return <>{children}</>
}
