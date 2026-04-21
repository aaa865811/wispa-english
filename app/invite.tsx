import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/contexts/auth';

const INVITE_CODE_KEY = 'wispa_invite_code';

export default function InviteScreen() {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const { setAuthenticated } = useAuth();

  const handleSubmit = async () => {
    const trimmed = code.trim();
    if (!trimmed) {
      Alert.alert('エラー', '招待コードを入力してください');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('https://wispa-english-web.vercel.app/api/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: trimmed }),
      });

      const data = await res.json();

      if (!res.ok) {
        Alert.alert('エラー', data.error || '無効な招待コードです');
        return;
      }

      await AsyncStorage.setItem(INVITE_CODE_KEY, trimmed);
      if (data.courseId) await AsyncStorage.setItem('wispa_course_id', data.courseId);
      // TODO: 英検版では現在未使用。将来的に英検準2級/2級のコース切り替えで活用予定。
      //       それまでは AsyncStorage に保存するだけで読み取り側はない。
      if (data.courseName) await AsyncStorage.setItem('wispa_course_name', data.courseName);
      if (data.userName) await AsyncStorage.setItem('wispa_user_name', data.userName);
      console.log('[Invite] courseId:', data.courseId, 'courseName:', data.courseName);
      setAuthenticated();
    } catch {
      Alert.alert('エラー', '通信エラーが発生しました。もう一度お試しください。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={s.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={s.body}>
        {/* Logo */}
        <View style={s.logoArea}>
          <View style={s.logoRow}>
            <Text style={s.logoW}>W</Text>
            <Text style={s.logoIspa}>ispa</Text>
          </View>
          <View style={s.logoLine} />
          <Text style={s.uvp}>教えないAIが、一番教えてくれる。</Text>
        </View>

        {/* Input area */}
        <View style={s.inputArea}>
          <Text style={s.label}>招待コードを入力</Text>
          <TextInput
            style={s.input}
            value={code}
            onChangeText={setCode}
            placeholder="XXXXXXXX"
            placeholderTextColor="rgba(255,255,255,0.25)"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={12}
            textAlign="center"
          />
          <TouchableOpacity
            style={[s.button, loading && s.buttonDisabled]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#111" />
            ) : (
              <Text style={s.buttonText}>開始する</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1A3EBF',
  },
  body: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 60,
  },

  // Logo
  logoArea: {
    alignItems: 'center',
    marginBottom: 48,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  logoW: {
    fontSize: 56,
    fontWeight: '900',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    letterSpacing: -2,
  },
  logoIspa: {
    fontSize: 34,
    fontWeight: '300',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    letterSpacing: 1,
  },
  logoLine: {
    width: 64,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.35)',
    marginTop: 4,
    marginBottom: 12,
  },
  uvp: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 20,
  },

  // Input
  inputArea: {
    width: '100%',
  },
  label: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.4)',
    letterSpacing: 1.5,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  input: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 0.5,
    borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: 10,
    padding: 13,
    fontSize: 15,
    color: '#FFFFFF',
    letterSpacing: 5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  button: {
    width: '100%',
    backgroundColor: '#FFD600',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 12,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: '#111',
    fontSize: 14,
    fontWeight: '700',
  },
});
