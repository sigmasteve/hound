import { StyleSheet } from 'react-native';
import { color, font, withAlpha, type Palette } from '../theme/tokens';

// The look every Settings page shares (it was SettingsScreen's own).
export function makeSettingsStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 14, paddingBottom: 48 },
    accountRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    sourceName: { fontSize: 14.5, color: colors.text },
    subheading: {
      fontFamily: font.headingSemibold,
      fontSize: 14,
      color: colors.text,
      marginTop: 6,
    },
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    sizeRow: { flexDirection: 'row', gap: 8 },
    sizeChip: {
      flex: 1,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 999,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      paddingHorizontal: 6,
    },
    sizeChipText: {
      fontFamily: font.heading,
      fontSize: 14,
      color: colors.text,
      textAlign: 'center',
    },
    phonePushNote: {
      gap: 10,
      padding: 12,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.amber, 0.12),
      borderWidth: 1,
      borderColor: withAlpha(colors.amber, 0.4),
      alignItems: 'flex-start',
    },
    phonePushText: { fontSize: 12.5, color: colors.text },
    footNoteError: { fontSize: 12.5, color: colors.amber },
    alertGroupLabel: {
      fontSize: 13.5,
      color: colors.text,
      fontFamily: font.heading,
    },
    alertTableHead: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: 6,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    alertTableHeadText: {
      fontSize: 11.5,
      letterSpacing: 0.4,
      color: withAlpha(colors.text, 0.55),
    },
    alertTableRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    alertCell: { width: 48, alignItems: 'center', textAlign: 'center' },
    alertBox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: withAlpha(colors.text, 0.35),
      alignItems: 'center',
      justifyContent: 'center',
    },
    alertBoxOn: { backgroundColor: color.accent, borderColor: color.accent },
    versionNote: {
      fontSize: 12,
      color: withAlpha(colors.text, 0.4),
      textAlign: 'center',
      marginTop: 4,
    },
  });
}
export type SettingsStyles = ReturnType<typeof makeSettingsStyles>;
