import { PageTitle, screenMetadata, StatsScreen } from '@tastic/shell'
import type { GenerateMetadataFunction } from 'expo-router/server'

import { pack } from '@/pack'

// Kept out of search results (pack.ts's seo)
export const generateMetadata: GenerateMetadataFunction = () => screenMetadata(pack, 'Stats', '/stats')

// The stats screen is @tastic/shell's: the Stats, Records and Achievements tabs, the player and game pickers, opening on
// whoever is playing, and Reset. What it shows is Solitaire's (the pack's stats options, components/SolitaireStats.tsx).
export default function Stats() {
  return (
    <>
      <PageTitle name='Stats' />
      <StatsScreen />
    </>
  )
}
