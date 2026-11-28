import { createContext } from 'react'
import { defaultMockStore } from '../data/mockStore'
import type { GameDataSource } from '../data/types'

export const DataSourceContext = createContext<GameDataSource>(defaultMockStore)
