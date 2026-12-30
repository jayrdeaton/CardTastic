/**
 * The corner @rific/feedback-press's SegmentedButtons draws its ends with, for a surface drawn behind a switch. Its own
 * default theme (roundness 3.8, which Paper draws at 5 x) sets it, 19pt rather than Paper's 20 so iOS doesn't smear the
 * last segment's border, but the package doesn't export the value. Take every SegmentedButtons from there, never from
 * react-native-paper, with no `theme` and the regular density.
 */
export const SEGMENT_RADIUS = 19
