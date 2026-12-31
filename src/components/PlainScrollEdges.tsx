import { type ReactElement } from 'react'

/** Only iOS draws an effect over a scroll view's edges: see PlainScrollEdges.ios.tsx. */
export function PlainScrollEdges({ children }: { children: ReactElement }) {
  return children
}
