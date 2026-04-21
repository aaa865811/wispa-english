import { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  SafeAreaView, Platform, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'wispa_teacher_time';
const OPTIONS = [
  { label: '30秒', value: 30 },
  { label: '1分', value: 60 },
  { label: '2分', value: 120 },
  { label: '3分', value: 180 },
];

export default function TeacherTimeScreen() {
  const router = useRouter();
  const [selected, setSelected] = useState(60);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) { try { setSelected(JSON.parse(raw)); } catch {} }
    });
  }, []);

  const handleSave = async () => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(selected));
    Alert.alert('保存しました');
    router.back();
  };

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="chevron-back" size={22} color="rgba(255,255,255,0.8)" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>先生モード時間</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={s.body}>
        <Text style={s.desc}>説明する制限時間を選んでください</Text>

        <View style={s.options}>
          {OPTIONS.map((opt) => {
            const active = selected === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[s.option, active && s.optionActive]}
                onPress={() => setSelected(opt.value)}
                activeOpacity={0.7}
              >
                <View style={s.optionLeft}>
                  {active && <View style={s.dot} />}
                  <Text style={[s.optionText, active && s.optionTextActive]}>{opt.label}</Text>
                </View>
                {active && <Ionicons name="checkmark" size={18} color="#1A3EBF" />}
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity style={s.saveBtn} onPress={handleSave} activeOpacity={0.8}>
          <Text style={s.saveBtnText}>保存</Text>
        </TouchableOpacity>
      </View>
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
  body: { flex: 1, backgroundColor: '#F5F7FF', padding: 16 },
  desc: { fontSize: 15, color: '#1A2566', fontWeight: '600', marginBottom: 16 },
  options: { gap: 6 },
  option: {
    backgroundColor: '#FFFFFF', borderRadius: 10, padding: 14,
    borderWidth: 1, borderColor: '#E8ECFF',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  optionActive: { backgroundColor: '#EEF1FF', borderColor: '#1A3EBF' },
  optionLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#1A3EBF' },
  optionText: { fontSize: 15, color: '#64748B' },
  optionTextActive: { color: '#1A2566', fontWeight: '600' },
  saveBtn: {
    backgroundColor: '#1A3EBF', borderRadius: 10, paddingVertical: 14,
    alignItems: 'center', marginTop: 24,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
