import type { User } from '@/lib/types'

export function homeFor(user: User) {
  return user.role === 'kitchen' ? '/kitchen' : '/admin'
}
