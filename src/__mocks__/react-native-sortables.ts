import { createElement, type ReactNode } from 'react'
import { View } from 'react-native'

// @tastic/shell's barrel loads its pass and play table page (TableSeats), which draws its seats with
// react-native-sortables, and the library reads Reanimated's Extrapolation as it loads, which this app's
// Reanimated mock leaves out. No CardTastic game turns pass and play on, so nothing here draws a sortable:
// Sortable.Flex is a plain View around its children and a Handle a View, as in the shell's own tests.
const Flex = ({ children, ...props }: { children?: ReactNode }) => createElement(View, { testID: 'sortable-flex', ...props }, children)
const Handle = ({ children }: { children?: ReactNode }) => createElement(View, { testID: 'sortable-handle' }, children)

export default { Flex, Handle }
