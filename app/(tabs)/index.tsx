import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WispaColors } from '@/constants/wispa';
import { WispaHeader } from '@/components/wispa-header';
import { SideMenu } from '@/components/side-menu';

export default function IndexScreen() {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <SafeAreaView style={st.safe}>
      <WispaHeader onMenuPress={() => setMenuOpen(true)} />

      <View style={st.container}>
        <Text style={st.title}>今日は何をやる？</Text>
        <Text style={st.subtitle}>英検準2級の練習モードを選んでね</Text>

        <TouchableOpacity
          style={st.card}
          activeOpacity={0.7}
          onPress={() => router.push('/reading')}
        >
          <View style={st.cardIcon}>
            <Ionicons name="book" size={32} color={WispaColors.blue} />
          </View>
          <View style={st.cardContent}>
            <Text style={st.cardTitle}>長文読解</Text>
            <Text style={st.cardDesc}>
              準2級の長文3つ + 設問9問{'\n'}
              ソクラテス式で一緒に振り返り
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={24} color={WispaColors.muted} />
        </TouchableOpacity>

        <TouchableOpacity
          style={st.card}
          activeOpacity={0.7}
          onPress={() => router.push('/writing')}
        >
          <View style={[st.cardIcon, { backgroundColor: '#F0FFF4' }]}>
            <Ionicons name="create" size={32} color="#38A169" />
          </View>
          <View style={st.cardContent}>
            <Text style={st.cardTitle}>ライティング</Text>
            <Text style={st.cardDesc}>
              Eメール返信 / 意見論述{'\n'}
              自分でミスを見つけて修正
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={24} color={WispaColors.muted} />
        </TouchableOpacity>
      </View>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WispaColors.blue },
  container: {
    flex: 1,
    backgroundColor: WispaColors.blueBg,
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: WispaColors.text,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: WispaColors.muted,
    marginBottom: 28,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 18,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: WispaColors.border,
  },
  cardIcon: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: WispaColors.blueLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  cardContent: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: WispaColors.text,
    marginBottom: 4,
  },
  cardDesc: {
    fontSize: 13,
    color: WispaColors.muted,
    lineHeight: 19,
  },
});
