import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '@/contexts/auth';
import { ProjectsProvider } from '@/contexts/projects';
import 'react-native-reanimated';

function RootNavigator() {
  const { isReady, hasInviteCode } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (!isReady) return;

    const inApp = segments[0] === '(tabs)' || segments[0] === 'teacher' || segments[0] === 'profile' || segments[0] === 'interests' || segments[0] === 'teacher-time';

    if (!hasInviteCode && inApp) {
      router.replace('/invite');
    } else if (hasInviteCode && !inApp) {
      router.replace('/(tabs)');
    }
  }, [isReady, hasInviteCode, segments]);

  if (!isReady) return null;

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="invite" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="teacher" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="interests" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="teacher-time" options={{ animation: 'slide_from_right' }} />
      </Stack>
      <StatusBar style="light" />
    </>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <ProjectsProvider>
        <RootNavigator />
      </ProjectsProvider>
    </AuthProvider>
  );
}
