import { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  SafeAreaView, ScrollView, Platform, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'wispa_profile';
const COURSES = ['簿記3級', '簿記2級', '税理士', 'USCPA REG', '公認会計士'];

export default function ProfileScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [course, setCourse] = useState('');
  const [inviteCourse, setInviteCourse] = useState('');
  const [hobby, setHobby] = useState('');

  useEffect(() => {
    (async () => {
      // Load profile
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        try { const d = JSON.parse(raw); setName(d.name || ''); setCourse(d.course || ''); } catch {}
      }
      // Load invite-code course (takes priority)
      const courseName = await AsyncStorage.getItem('wispa_course_name');
      const userName = await AsyncStorage.getItem('wispa_user_name');
      if (courseName) {
        setInviteCourse(courseName);
        setCourse(courseName);
      }
      if (userName && !name) setName(userName);
      const storedHobby = await AsyncStorage.getItem('wispa_hobby');
      if (storedHobby) setHobby(storedHobby);
    })();
  }, []);

  const handleSave = async () => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ name, course }));
    if (name) await AsyncStorage.setItem('wispa_user_name', name);
    await AsyncStorage.setItem('wispa_hobby', hobby);
    Alert.alert('保存しました');
    router.back();
  };

  const isCourseLocked = !!inviteCourse;

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="chevron-back" size={22} color="rgba(255,255,255,0.8)" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>プロフィール</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={s.content}>
        <Text style={s.label}>名前</Text>
        <TextInput
          style={s.input}
          value={name}
          onChangeText={setName}
          placeholder="名前を入力"
          placeholderTextColor="#94A3B8"
        />

        <Text style={[s.label, { marginTop: 20 }]}>学習コース</Text>

        {isCourseLocked ? (
          <View style={s.lockedCourse}>
            <View style={s.lockedRow}>
              <Ionicons name="lock-closed" size={14} color="#1A3EBF" />
              <Text style={s.lockedName}>{inviteCourse}</Text>
            </View>
            <Text style={s.lockedHint}>招待コードで設定済み</Text>
          </View>
        ) : (
          <View style={s.options}>
            {COURSES.map((c) => (
              <TouchableOpacity
                key={c}
                style={[s.option, course === c && s.optionActive]}
                onPress={() => setCourse(c)}
                activeOpacity={0.7}
              >
                <Text style={[s.optionText, course === c && s.optionTextActive]}>{c}</Text>
                {course === c && <Ionicons name="checkmark-circle" size={18} color="#1A3EBF" />}
              </TouchableOpacity>
            ))}
          </View>
        )}

        <Text style={[s.label, { marginTop: 20 }]}>趣味・興味</Text>
        <TextInput
          style={s.input}
          value={hobby}
          onChangeText={setHobby}
          placeholder="例：サッカー、料理、ゲーム"
          placeholderTextColor="#94A3B8"
        />
        <Text style={s.hobbyHint}>Wispaが例え話に使います</Text>

        <TouchableOpacity style={s.saveBtn} onPress={handleSave} activeOpacity={0.8}>
          <Text style={s.saveBtnText}>保存</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#1A3EBF' },
  header: {
    backgroundColor: '#1A3EBF',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 40 : 8,
    paddingBottom: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  headerTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  scroll: { flex: 1, backgroundColor: '#F5F7FF' },
  content: { padding: 16 },
  label: { fontSize: 11, color: '#94A3B8', letterSpacing: 1, marginBottom: 8, textTransform: 'uppercase' },
  input: {
    backgroundColor: '#FFFFFF', borderRadius: 10, padding: 12,
    fontSize: 15, color: '#1A2566',
    borderWidth: 0.5, borderColor: '#E8ECFF',
  },
  // Locked course (set by invite code)
  lockedCourse: {
    backgroundColor: '#EEF1FF', borderRadius: 10, padding: 14,
    borderWidth: 1, borderColor: '#1A3EBF',
  },
  lockedRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  lockedName: { fontSize: 15, fontWeight: '600', color: '#1A2566' },
  lockedHint: { fontSize: 11, color: '#94A3B8', marginTop: 4 },
  // Selectable options
  options: { gap: 6 },
  option: {
    backgroundColor: '#FFFFFF', borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: '#E8ECFF',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  optionActive: { backgroundColor: '#EEF1FF', borderColor: '#1A3EBF' },
  optionText: { fontSize: 14, color: '#64748B' },
  optionTextActive: { color: '#1A2566', fontWeight: '600' },
  saveBtn: {
    backgroundColor: '#1A3EBF', borderRadius: 10, paddingVertical: 14,
    alignItems: 'center', marginTop: 24,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  hobbyHint: { fontSize: 11, color: '#94A3B8', marginTop: 4 },
});
