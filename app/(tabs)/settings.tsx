import { View, Text, StyleSheet, SafeAreaView, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { WispaColors } from '@/constants/wispa';
import { WispaHeader } from '@/components/wispa-header';
import { useAuth } from '@/contexts/auth';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

export default function SettingsScreen() {
  const { clearAuthenticated } = useAuth();
  const router = useRouter();

  const handleLogout = () => {
    Alert.alert('ログアウト', '本当にログアウトしますか？', [
      { text: 'キャンセル', style: 'cancel' },
      { text: 'ログアウト', style: 'destructive', onPress: () => clearAuthenticated() },
    ]);
  };

  return (
    <SafeAreaView style={st.safe}>
      <WispaHeader title="設定" />

      <ScrollView style={st.scroll} contentContainerStyle={st.content}>
        {/* Profile card */}
        <TouchableOpacity style={st.profileCard} onPress={() => router.push('/profile')} activeOpacity={0.7}>
          <View style={st.profileAv}>
            <Text style={st.profileAvText}>W</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.profileName}>Wispa ユーザー</Text>
            <Text style={st.profileCourse}>学習コース設定中</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
        </TouchableOpacity>

        {/* Notification section */}
        <Text style={st.section}>通知</Text>
        <View style={st.item}>
          <View style={[st.icon, { backgroundColor: '#EEF1FF' }]}>
            <Ionicons name="time-outline" size={15} color={WispaColors.blue} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.label}>忘却曲線通知</Text>
            <Text style={st.sub}>最適タイミングで復習</Text>
          </View>
          <View style={st.toggleOn}><View style={st.knobOn} /></View>
        </View>

        {/* Learning section */}
        <Text style={st.section}>学習</Text>
        <TouchableOpacity style={st.item} onPress={() => router.push('/interests')} activeOpacity={0.7}>
          <View style={[st.icon, { backgroundColor: '#FFFDE7' }]}>
            <Ionicons name="person-outline" size={15} color="#92400E" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.label}>趣味・興味</Text>
            <Text style={st.sub}>例え話のカスタマイズ</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
        </TouchableOpacity>
        <TouchableOpacity style={st.item} onPress={() => router.push('/teacher-time')} activeOpacity={0.7}>
          <View style={[st.icon, { backgroundColor: '#FFFDE7' }]}>
            <Ionicons name="timer-outline" size={15} color="#92400E" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.label}>先生モード時間</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
        </TouchableOpacity>
        <View style={st.item}>
          <View style={[st.icon, { backgroundColor: '#EEF1FF' }]}>
            <Ionicons name="analytics-outline" size={15} color={WispaColors.blue} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.label}>ところでモード</Text>
          </View>
          <View style={st.toggleOn}><View style={st.knobOn} /></View>
        </View>

        {/* Logout */}
        <TouchableOpacity style={st.logout} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={16} color="#DC2626" />
          <Text style={st.logoutText}>ログアウト</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WispaColors.blue },

  // Scroll
  scroll: { flex: 1, backgroundColor: WispaColors.blueBg },
  content: { paddingHorizontal: 12, paddingBottom: 24 },

  // Profile card
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 0.5,
    borderColor: '#E8ECFF',
    marginTop: 12,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#1A3EBF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  profileAv: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: '#1A3EBF',
    alignItems: 'center', justifyContent: 'center',
  },
  profileAvText: { fontSize: 14, fontWeight: '700', color: '#FFD600' },
  profileName: { fontSize: 12, fontWeight: '600', color: '#1A2566' },
  profileCourse: { fontSize: 10, color: '#94A3B8', marginTop: 1 },

  // Sections
  section: {
    fontSize: 9, color: '#94A3B8', letterSpacing: 1.5,
    paddingTop: 14, paddingBottom: 4, paddingLeft: 4,
    textTransform: 'uppercase',
  },

  // Items
  item: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 0.5,
    borderColor: '#E8ECFF',
    marginBottom: 4,
  },
  icon: {
    width: 28, height: 28, borderRadius: 7,
    alignItems: 'center', justifyContent: 'center',
  },
  label: { fontSize: 13, color: '#1A2566', fontWeight: '500' },
  sub: { fontSize: 10, color: '#94A3B8' },
  val: { fontSize: 12, color: '#94A3B8' },

  toggleOn: {
    width: 36, height: 20, borderRadius: 10,
    backgroundColor: '#1A3EBF', justifyContent: 'center',
  },
  knobOn: {
    width: 16, height: 16, borderRadius: 8,
    backgroundColor: '#fff', marginLeft: 18,
  },

  // Logout
  logout: {
    marginTop: 8,
    borderWidth: 0.5,
    borderColor: '#FEE2E2',
    borderRadius: 8,
    paddingVertical: 9,
    backgroundColor: '#FFF5F5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  logoutText: { color: '#DC2626', fontSize: 13 },
});
