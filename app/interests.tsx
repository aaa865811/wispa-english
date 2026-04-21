import { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  SafeAreaView, ScrollView, Platform, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'wispa_interests';
const INTERESTS = ['野球', 'サッカー', '映画', '音楽', '料理', '旅行', 'ゲーム', 'アニメ'];

export default function InterestsScreen() {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) { try { setSelected(JSON.parse(raw)); } catch {} }
    });
  }, []);

  const toggle = (item: string) => {
    setSelected((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item],
    );
  };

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
        <Text style={s.headerTitle}>趣味・興味</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={s.content}>
        <Text style={s.desc}>例え話のジャンルを選んでください</Text>
        <Text style={s.hint}>選んだジャンルの例えでWispaが説明します</Text>

        <View style={s.grid}>
          {INTERESTS.map((item) => {
            const active = selected.includes(item);
            return (
              <TouchableOpacity
                key={item}
                style={[s.chip, active && s.chipActive]}
                onPress={() => toggle(item)}
                activeOpacity={0.7}
              >
                {active && <Ionicons name="checkmark" size={14} color="#1A3EBF" />}
                <Text style={[s.chipText, active && s.chipTextActive]}>{item}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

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
  desc: { fontSize: 15, color: '#1A2566', fontWeight: '600', marginBottom: 4 },
  hint: { fontSize: 12, color: '#94A3B8', marginBottom: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FFFFFF', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 1, borderColor: '#E8ECFF',
  },
  chipActive: { backgroundColor: '#EEF1FF', borderColor: '#1A3EBF' },
  chipText: { fontSize: 14, color: '#64748B' },
  chipTextActive: { color: '#1A2566', fontWeight: '600' },
  saveBtn: {
    backgroundColor: '#1A3EBF', borderRadius: 10, paddingVertical: 14,
    alignItems: 'center', marginTop: 24,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
