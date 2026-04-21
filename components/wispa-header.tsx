import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WispaColors } from '@/constants/wispa';

type Props = {
  title?: string;
  onMenuPress?: () => void;
};

export function WispaHeader({ title, onMenuPress }: Props) {
  return (
    <View style={styles.header}>
      {/* Left: hamburger + logo */}
      <View style={styles.left}>
        {onMenuPress && (
          <TouchableOpacity onPress={onMenuPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="menu" size={24} color="rgba(255,255,255,0.85)" />
          </TouchableOpacity>
        )}
        <View>
          <View style={styles.logoRow}>
            <Text style={styles.logoW}>W</Text>
            <Text style={styles.logoIspa}>ispa</Text>
          </View>
          <View style={styles.logoLine} />
        </View>
      </View>

      {/* Right: project name */}
      {title && title !== 'Wispa' ? (
        <Text style={styles.projectName} numberOfLines={1}>{title}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: WispaColors.blue,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 40 : 8,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  logoW: {
    fontSize: 28,
    fontWeight: '900',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    letterSpacing: -2,
  },
  logoIspa: {
    fontSize: 18,
    fontWeight: '300',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    letterSpacing: 1,
  },
  logoLine: {
    width: 60,
    height: 1.5,
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderRadius: 1,
    marginTop: 1,
  },
  projectName: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 11,
    maxWidth: 80,
    textAlign: 'right',
  },
});
