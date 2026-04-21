import { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  SafeAreaView, ScrollView, Platform, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'wispa_profile';
export default function ProfileScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [hobby, setHobby] = useState('');

  useEffect(() => {
    (async () => {
      // Load profile
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        try { const d = JSON.parse(raw); setName(d.name || ''); } catch {}
      }
      const userName = await AsyncStorage.getItem('wispa_user_name');
      if (userName && !name) setName(userName);
      const storedHobby = await AsyncStorage.getItem('wispa_hobby');
      if (storedHobby) setHobby(storedHobby);
    })();
  }, []);

  const handleSave = async () => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ name }));
    if (name) await AsyncStorage.setItem('wispa_user_name', name);
    await AsyncStorage.setItem('wispa_hobby', hobby);
    Alert.alert('保存しました');
    router.back();
  };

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
  saveBtn: {
    backgroundColor: '#1A3EBF', borderRadius: 10, paddingVertical: 14,
    alignItems: 'center', marginTop: 24,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  hobbyHint: { fontSize: 11, color: '#94A3B8', marginTop: 4 },
});
