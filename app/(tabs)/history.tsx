import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WispaColors } from '@/constants/wispa';
import { WispaHeader } from '@/components/wispa-header';
import { useProjects } from '@/contexts/projects';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

function relativeDate(dateStr: string): string {
  const now = new Date();
  const d = new Date(dateStr);
  const diff = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (diff === 0) return '今日';
  if (diff === 1) return '昨日';
  if (diff < 7) return `${diff}日前`;
  if (diff < 30) return `${Math.floor(diff / 7)}週間前`;
  return `${Math.floor(diff / 30)}ヶ月前`;
}

export default function HistoryScreen() {
  const { projects, switchProject } = useProjects();
  const router = useRouter();

  const handleTap = (id: string) => {
    switchProject(id);
    router.navigate('/' as any);
  };

  const sorted = [...projects].sort((a, b) => {
    const aDate = a.messages.length > 0 ? Date.now() : new Date(a.createdAt).getTime();
    const bDate = b.messages.length > 0 ? Date.now() : new Date(b.createdAt).getTime();
    return bDate - aDate;
  });

  return (
    <SafeAreaView style={s.safe}>
      <WispaHeader title="会話履歴" />
      <ScrollView style={s.scroll} contentContainerStyle={s.content}>
        {sorted.length === 0 ? (
          <View style={s.empty}>
            <Ionicons name="chatbubble-outline" size={40} color="#CBD5E1" />
            <Text style={s.emptyTitle}>まだ会話履歴がありません</Text>
            <Text style={s.emptyHint}>ホームで質問してみましょう</Text>
          </View>
        ) : (
          sorted.map((p) => {
            const turns = Math.ceil(p.messages.length / 2);
            return (
              <TouchableOpacity
                key={p.id}
                style={s.card}
                onPress={() => handleTap(p.id)}
                activeOpacity={0.7}
              >
                <View style={s.cardTop}>
                  <Text style={s.cardTitle} numberOfLines={1}>{p.name}</Text>
                  <Text style={s.cardDate}>{relativeDate(p.createdAt)}</Text>
                </View>
                <Text style={s.cardSub}>
                  {turns > 0 ? `${turns}ターン` : '新規'}
                </Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WispaColors.blue },
  scroll: { flex: 1, backgroundColor: '#F5F7FF' },
  content: { padding: 12, gap: 6 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 0.5,
    borderColor: '#E8ECFF',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  cardTitle: { fontSize: 14, fontWeight: '600', color: '#1A2566', flex: 1, marginRight: 8 },
  cardDate: { fontSize: 11, color: '#94A3B8' },
  cardSub: { fontSize: 11, color: '#94A3B8' },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
    gap: 8,
  },
  emptyTitle: { fontSize: 15, color: '#64748B', fontWeight: '500' },
  emptyHint: { fontSize: 12, color: '#94A3B8' },
});
