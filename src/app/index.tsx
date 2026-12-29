import { homeMetadata, HomeScreen, PageTitle } from '@tastic/shell'
import type { GenerateMetadataFunction } from 'expo-router/server'

import { pack } from '@/pack'

// The web page's title, description and link preview (pack.ts's seo)
export const generateMetadata: GenerateMetadataFunction = () => homeMetadata(pack)

// Home is @tastic/shell's: the hero, seat 1's button, every game as a tile, the trophy and the cog, and a cold launch
// straight back into the game the player left (each game's `resumable`).
export default function Home() {
  return (
    <>
      <PageTitle />
      <HomeScreen />
    </>
  )
}
