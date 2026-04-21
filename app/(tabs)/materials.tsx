import { View, Text, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { WispaColors } from '@/constants/wispa';
import { WispaHeader } from '@/components/wispa-header';

const MATERIALS = [
  { name: '問題集 1〜100', desc: '仕訳の基礎・勘定科目・現金預金' },
  { name: '問題集 101〜200', desc: '売掛金・買掛金・手形' },
  { name: '問題集 201〜300', desc: '固定資産・減価償却・引当金' },
  { name: '問題集 301〜364', desc: '決算整理・財務諸表' },
];

export default function MaterialsScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <WispaHeader title="教材一覧" />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {MATERIALS.map((m, i) => (
          <View key={i} style={styles.card}>
            <Text style={styles.name}>{m.name}</Text>
            <Text style={styles.desc}>{m.desc}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WispaColors.blue },
  scroll: { flex: 1, backgroundColor: WispaColors.blueBg },
  content: { padding: 12, gap: 8 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 0.5,
    borderColor: '#E8ECFF',
  },
  name: { fontSize: 15, fontWeight: '500', color: '#1A2566', marginBottom: 4 },
  desc: { fontSize: 13, color: '#94A3B8' },
});
