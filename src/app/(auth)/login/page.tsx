// Requirements: 7.3, 7.6, 15.4
import { Suspense } from 'react'
import LoginForm from './LoginForm'

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-yoru-bg" aria-busy="true" />}>
      <LoginForm />
    </Suspense>
  )
}
