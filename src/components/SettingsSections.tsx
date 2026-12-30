import { useAutoPaperTheme } from '@rific/auto-paper'
import { SettingsSection, SettingsToggle, TouchableRipple } from '@rific/feedback-press'
import { CardFace } from '@tastic/cards'
import { usePathname } from 'expo-router'
import { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { Text } from 'react-native-paper'

import { CardBackArt } from '@/components/CardBackArt'
import { useSystemReduceMotion } from '@/components/reducedMotion'
import { GameRulesSection, RuleRows } from '@/components/RuleRows'
import { useTableColors } from '@/components/theme'
import { variantInfo } from '@/engine/variants'
import { hasWinnableDeals, nextDealVariant } from '@/engine/winnable'
import { GAME_RULE_SETTINGS, ruleGameForPath } from '@/games/ruleSettings'
import { useSettings } from '@/hooks/useSettings'
import { MATCH_GAME_IDS } from '@/redux/matchStatsSlice'
import { usePlayer } from '@/stores/profiles'
import { SOLITAIRE_GAME_IDS, type SolitaireGameId } from '@/stores/statsTypes'
import { AUTO_HINT_CHOICES, type AutoHintSeconds, type Settings } from '@/types'

const PREVIEW_WIDTH = 44
const PREVIEW_HEIGHT = 64

const BACK_STYLE_OPTIONS: { value: Settings['cardBackStyle']; label: string }[] = [
  { value: 'geometric', label: 'Geometric' },
  { value: 'ornate', label: 'Ornate' },
  { value: 'plain', label: 'Plain' },
  { value: 'monogram', label: 'Monogram' }
]

const FACE_STYLE_OPTIONS: { value: Settings['cardStyle']; label: string }[] = [
  { value: 'compact', label: 'Compact' },
  { value: 'numeric', label: 'Numeric' },
  { value: 'decorated', label: 'Decorated' },
  { value: 'tarot', label: 'Tarot' }
]

// Ace of Hearts, not a court card - decorated's full illustration vs. compact/numeric/tarot's
// corner-index-plus-big-center layout is visible either way, but a court card can't show
// numeric's own distinguishing feature at all (its big center numeral vs. compact's big center
// pip only differs on non-court ranks - see CardFace's own doc comment). Ace over some other
// number: it's the more iconic/recognizable card of the two, and renders through 'numeric' with no
// quirks of its own (a single glyph, 'A' - unlike '10', the one rank numeric renders at a
// noticeably smaller scale - see CardFace's own bigRankFontScale).
const PREVIEW_CARD = { id: 'preview', suit: 'hearts' as const, rank: 1 as const, faceUp: true }

/** One selectable style swatch - an actual small render of that style, not a text label, so
 * picking one means seeing what it looks like rather than reading its name. */
function PreviewOption({ active, onPress, accessibilityLabel, children }: { active: boolean; onPress: () => void; accessibilityLabel: string; children: ReactNode }) {
  const { colors: paperColors } = useAutoPaperTheme()
  const tableColors = useTableColors()

  return (
    <TouchableRipple onPress={onPress} style={styles.previewOption} accessibilityLabel={accessibilityLabel}>
      {/* borderColor genuinely can't live in the static StyleSheet below - it's a function of both
      `active` (this instance's own prop) and the live Paper theme's secondary color, neither of
      which a module-level StyleSheet.create can see. */}
      {/* eslint-disable-next-line react-native/no-inline-styles */}
      <View style={[styles.previewFrame, { borderColor: active ? paperColors.secondary : 'transparent' }]}>
        {/* Card-back previews always paint their own full backdrop, so this only actually shows
        through for compact-style card faces, which (unlike decorated, whose sheet-derived art
        bakes in its own white #base) rely on a caller-supplied backdrop the same way a real
        PlayingCard's own `face` style does - without it this render as bare ink on the dialog's
        own background, invisible in dark mode. */}
        <View style={[styles.previewClip, { backgroundColor: tableColors.cardFace }]}>{children}</View>
      </View>
    </TouchableRipple>
  )
}

/** The Auto Hint row's caption: Off, After 15 seconds, After 30 seconds. */
function autoHintCaption(seconds: AutoHintSeconds): string {
  return seconds === 0 ? 'Off' : `After ${seconds} seconds`
}

/** The Winnable Deals row's caption: what it does, or, in a game whose rules have no winnable deals yet (2- and 4-suit
 * Spider), that it doesn't apply there. */
function winnableCaption(path: string, settings: Settings): string {
  const game = path.split('/').filter(Boolean).pop()
  if (game && (SOLITAIRE_GAME_IDS as string[]).includes(game)) {
    const variant = nextDealVariant(game as SolitaireGameId, settings)
    if (!hasWinnableDeals(variant)) return `Not for ${variantInfo(variant).label ?? 'this game'} yet`
  }
  return "Skip deals that can't be won"
}

/** The rules of the game the Settings sheet is opened in (games/ruleSettings.ts, found from the route, so a game's play
 * screen and its setup screen show the same), as the pack's `useSettingsRules`: @tastic/shell puts them FIRST, above its
 * own rows (Jay, 2026-11-10: below Sound, How to Play and Appearance they went unfound). Null on Home, which has no game,
 * and in a game without rules. They follow the player like every other setting (playerSettingsSlice.ts). */
export function useSettingsRules(): ReactNode {
  const { settings, setSettings } = useSettings()
  const ruleGame = ruleGameForPath(usePathname())
  const gameRules = ruleGame ? GAME_RULE_SETTINGS[ruleGame] : null
  return gameRules ? <GameRulesSection title={gameRules.title} rules={gameRules.rules(settings, setSettings)} /> : null
}

/** Solitaire's own Settings sections (the pack's `SettingsSections`), under the rows @tastic/shell's Settings dialog
 * draws itself (How to Play on a setup screen, appearance, Blur, sound, haptics, Keep Awake, the version): GAMEPLAY
 * (play aids) and CARDS (how the cards look). The game's rules are `useSettingsRules`, at the top of the sheet. Every
 * setting here follows the player (playerSettingsSlice.ts). */
export function SettingsSections() {
  const { settings, setSettings } = useSettings()
  const systemReduceMotion = useSystemReduceMotion()
  const reduceMotionOn = settings.reduceMotion || systemReduceMotion
  const colors = useTableColors()
  const { colors: paperColors } = useAutoPaperTheme()
  const { profile } = usePlayer()
  // A two-player game's sheet (RatSlap, Slapjack, Six-Card Golf, Trash) leaves out the rows for foundations, hints and
  // unplayable cards, none of which they have.
  const path = usePathname()
  const solitaireRows = !MATCH_GAME_IDS.some((id) => path.endsWith(`/${id}`))

  return (
    <>
      {/* Two labeled sections, like hud's APPEARANCE above them (Jay, 2026-10-15: an unlabeled
      section left a bare 24pt gap after the Blur row). Toggle rows sit 4pt apart, hud's own
      toggle-group spacing. */}
      <SettingsSection label='Gameplay'>
        <View style={styles.rows}>
          {/* Winnable Deals (Jay, 2026-11-21: on by default): every solitaire game's random deal is one that can be won
          (stores/winnableDeals.ts). First, since it decides the deal itself. Its caption says so where it doesn't apply. */}
          {solitaireRows && <SettingsToggle icon={['check-decagram', 'check-decagram-outline']} label='Winnable Deals' caption={winnableCaption(path, settings)} value={settings.winnableDeals} onValueChange={(winnableDeals) => setSettings({ winnableDeals })} />}
          {/* Global (not per-game), since it's one play-style preference that applies identically to every
          foundation-building game rather than a rule variant any single game owns - see types/index.ts's own doc comment on
          autoMoveToFoundation. */}
          {solitaireRows && <SettingsToggle icon={['arrow-up-bold-circle', 'arrow-up-bold-circle-outline']} label='Auto-Move to Foundation' value={settings.autoMoveToFoundation} onValueChange={(autoMoveToFoundation) => setSettings({ autoMoveToFoundation })} />}
          {/* A second gameplay-assist preference, not a
          rule variant (see types/index.ts's own doc comment on dimUnplayable). Only
          FreeCell/Canfield/Golf/Spider ever have a face-up-but-unplayable card to dim in the first
          place; a no-op everywhere else. */}
          {solitaireRows && <SettingsToggle icon={['card-off-outline', 'card-outline']} label='Dim Unplayable Cards' value={settings.dimUnplayable} onValueChange={(dimUnplayable) => setSettings({ dimUnplayable })} />}
          {/* A choice of three, so a rule row (components/RuleRows.tsx: its choices open in place under it), the shape every
          game's rules take too; its badge is off while Auto Hint is. See types/index.ts's own doc comment on
          autoHintSeconds. */}
          {solitaireRows && (
            <RuleRows
              rules={[
                {
                  key: 'autoHint',
                  label: 'Auto Hint',
                  icon: settings.autoHintSeconds > 0 ? 'lightbulb-auto' : 'lightbulb-off-outline',
                  active: settings.autoHintSeconds > 0,
                  value: String(settings.autoHintSeconds),
                  choices: AUTO_HINT_CHOICES.map((seconds) => ({ value: String(seconds), label: autoHintCaption(seconds) })),
                  onChange: (value) => setSettings({ autoHintSeconds: Number(value) as AutoHintSeconds })
                }
              ]}
            />
          )}
          {/* See components/reducedMotion.tsx for what it does. It shows Reduce Motion
          as the app applies it: on while the device's own setting is, with no tap (the device's setting wins) and a caption saying
          where it comes from. */}
          <SettingsToggle icon={['motion-pause-outline', 'motion-play-outline']} label='Reduce Motion' caption={systemReduceMotion ? 'On in device settings' : undefined} disabled={systemReduceMotion} value={reduceMotionOn} onValueChange={(reduceMotion) => setSettings({ reduceMotion })} />
        </View>
      </SettingsSection>
      <SettingsSection label='Cards'>
        <SettingsToggle icon={['invert-colors', 'invert-colors-off']} label='Invert Dark Mode Colors' value={settings.invertDarkModeColors} onValueChange={(invertDarkModeColors) => setSettings({ invertDarkModeColors })} />
        <View style={styles.row}>
          {FACE_STYLE_OPTIONS.map(({ value, label }) => (
            <PreviewOption key={value} active={settings.cardStyle === value} onPress={() => setSettings({ cardStyle: value })} accessibilityLabel={label}>
              <CardFace card={PREVIEW_CARD} colors={colors} width={PREVIEW_WIDTH} height={PREVIEW_HEIGHT} cardStyle={value} invertDarkModeColors={settings.invertDarkModeColors} />
            </PreviewOption>
          ))}
        </View>
        <View style={styles.row}>
          {BACK_STYLE_OPTIONS.map(({ value, label }) => (
            <PreviewOption key={value} active={settings.cardBackStyle === value} onPress={() => setSettings({ cardBackStyle: value })} accessibilityLabel={label}>
              {/* The Monogram preview shows the selected player's own tag (or S), so it is what they'll get. */}
              <CardBackArt backStyle={value} colors={colors} width={PREVIEW_WIDTH} height={PREVIEW_HEIGHT} tag={profile?.tag} invertDarkModeColors={settings.invertDarkModeColors} />
            </PreviewOption>
          ))}
        </View>
        <Text variant='bodySmall' style={{ color: paperColors.onSurfaceVariant }}>
          Card artwork based on SVG-cards by David Bellot and Huub de Beer, licensed under LGPL-2.1. Card numerals set in DejaVu Serif, © Bitstream, Inc.
        </Text>
      </SettingsSection>
    </>
  )
}

const styles = StyleSheet.create({
  previewClip: {
    borderRadius: 3,
    height: PREVIEW_HEIGHT,
    overflow: 'hidden',
    width: PREVIEW_WIDTH
  },
  previewFrame: {
    borderRadius: 8,
    borderWidth: 2,
    padding: 4
  },
  previewOption: {
    borderRadius: 10,
    padding: 4
  },
  row: {
    flexDirection: 'row',
    gap: 10
  },
  // BaseSettingsDialog's toggleGroup spacing between bare toggle rows.
  rows: {
    gap: 4
  }
})
