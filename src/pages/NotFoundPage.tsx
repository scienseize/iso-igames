import { Link } from 'react-router-dom'
import { AppShell } from '../components/AppShell'
import { EmptyState } from '../components/EmptyState'

export function NotFoundPage() {
  return (
    <AppShell>
      <EmptyState
        title="Page not found"
        description="The route you requested does not match any game, player, or operations surface."
        action={
          <Link to="/" className="btn btn-primary">
            Return to Games
          </Link>
        }
      />
    </AppShell>
  )
}
