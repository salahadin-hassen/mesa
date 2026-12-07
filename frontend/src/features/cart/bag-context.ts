import { createContext, useContext } from 'react'

export const BagContext = createContext<{ open: () => void }>({ open: () => {} })
export const useBag = () => useContext(BagContext)
