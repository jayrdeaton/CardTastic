import { PageTitle, screenMetadata } from '@tastic/shell'
import type { GenerateMetadataFunction } from 'expo-router/server'

import { DailyBoardScreen } from '@/components/daily/DailyBoardScreen'
import { pack } from '@/pack'
import { SOLITAIRE_GAME_IDS } from '@/stores/statsTypes'

// A solitaire game's Daily board. The web build is a static export, so each game's page is listed here.
export function generateStaticParams(): { game: string }[] {
  return SOLITAIRE_GAME_IDS.map((game) => ({ game }))
}

// Kept out of search results (pack.ts's seo): it changes every day
export const generateMetadata: GenerateMetadataFunction = (_request, { game }) => screenMetadata(pack, 'Daily Board', `/daily/${game}`)

export default function DailyBoard() {
  return (
    <>
      <PageTitle name='Daily Board' />
      <DailyBoardScreen />
    </>
  )
}
