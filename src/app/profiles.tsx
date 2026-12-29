import { PageTitle, ProfilesRoute, screenMetadata } from '@tastic/shell'
import type { GenerateMetadataFunction } from 'expo-router/server'

import { pack } from '@/pack'

// Kept out of search results (pack.ts's seo)
export const generateMetadata: GenerateMetadataFunction = () => screenMetadata(pack, 'Profiles', '/profiles')

// Profiles is @tastic/shell's: @tastic/profile's roster, its column capped at 640pt sideways. A profile, or New Profile,
// opens its own Edit Profile screen (profile/[id].tsx), where profiles are made, saved and deleted.
export default function Profiles() {
  return (
    <>
      <PageTitle name='Profiles' />
      <ProfilesRoute />
    </>
  )
}
