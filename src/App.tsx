import { BrowserRouter, Link, Route, Routes, useParams } from 'react-router-dom'

// Route stubs. Each becomes its own page module when its UI is built.
function Stub({ title, children }: { title: string; children?: React.ReactNode }) {
  const params = useParams()
  return (
    <main>
      <h1>{title}</h1>
      {Object.keys(params).length > 0 && <pre>{JSON.stringify(params)}</pre>}
      {children}
    </main>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            <Stub title="Games">
              <nav>
                <Link to="/players">Players</Link> · <Link to="/admin">Admin</Link>
              </nav>
            </Stub>
          }
        />
        <Route path="/games/:id" element={<Stub title="Game: live score & box score" />} />
        <Route path="/players" element={<Stub title="Players" />} />
        <Route path="/players/:id" element={<Stub title="Player: stats & history" />} />
        <Route path="/admin" element={<Stub title="Admin: teams, players, games" />} />
        <Route path="/console/:gameId" element={<Stub title="Console: clocks, buzzer, scorer QR/PIN" />} />
        <Route path="/board/:gameId" element={<Stub title="Scoreboard" />} />
        <Route path="/score/:gameId/:side" element={<Stub title="Scorer" />} />
        <Route path="*" element={<Stub title="Not found" />} />
      </Routes>
    </BrowserRouter>
  )
}
