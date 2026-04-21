import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { WispaColors } from '@/constants/wispa';

const TABS = [
  { label: 'チャット', href: '/' },
  { label: '教材', href: '/materials' },
  { label: '履歴', href: '/history' },
  { label: '設定', href: '/settings' },
] as const;

export function TopTabs() {
  const router = useRouter();
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/' || pathname === '/index';
    return pathname === href;
  };

  return (
    <View style={styles.tabs}>
      {TABS.map((tab) => {
        const active = isActive(tab.href);
        return (
          <TouchableOpacity
            key={tab.href}
            style={[styles.tab, active && styles.tabActive]}
            onPress={() => {
              if (!active) router.replace(tab.href as any);
            }}
            activeOpacity={0.7}
          >
            <Text style={active ? styles.tabTextActive : styles.tabText}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    backgroundColor: WispaColors.white,
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: WispaColors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: '#1A3EBF',
  },
  tabText: {
    fontSize: 13,
    color: '#AAA',
  },
  tabTextActive: {
    fontSize: 13,
    color: '#1A3EBF',
    fontWeight: '600',
  },
});
