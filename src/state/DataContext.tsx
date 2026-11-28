import type { ReactNode } from 'react'
import { defaultMockStore } from '../data/mockStore'
import type { GameDataSource } from '../data/types'
import { DataSourceContext } from './context'

export function DataSourceProvider({
  source = defaultMockStore,
  children,
}: {
  source?: GameDataSource
  children: ReactNode
}) {
  return <DataSourceContext.Provider value={source}>{children}</DataSourceContext.Provider>
}
