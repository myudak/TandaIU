import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import {
  installLocationSimulation,
  isLocationSimulated,
  setLocationSimulated,
  subscribeToLocationSimulation,
} from '../../local-backend/demoLocation';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoAccount } from '../../local-backend/seed';
import { resetLocalDatabase } from '../../local-backend/store';
import { signInWithEmailAndPasswordForProfile, signOut } from '../../services/authService';
import { colors, fonts, radius, spacing } from '../../theme';
import { useAuthSession } from '../auth/AuthSessionContext';

installLocationSimulation();

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function confirmAction(message: string): boolean {
  if (Platform.OS === 'web' && typeof globalThis.confirm === 'function') {
    return globalThis.confirm(message);
  }
  return true;
}

/**
 * Panel mengambang untuk mode client-only: login cepat ke akun demo,
 * simulasi lokasi laboratorium, dan reset data lokal.
 */
export default function DemoPanel() {
  const session = useAuthSession();
  const [open, setOpen] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [simulated, setSimulated] = useState(isLocationSimulated);

  useEffect(() => subscribeToLocationSimulation(setSimulated), []);

  const currentUid = session?.status === 'authenticated' ? session.profile.uid : null;

  const loginAs = async (account: DemoAccount) => {
    setBusyUid(account.uid);
    setMessage(null);
    try {
      if (currentUid) {
        await signOut();
        router.replace('/auth/login');
        await wait(150);
      }
      await signInWithEmailAndPasswordForProfile(account.email, DEMO_PASSWORD);
      router.replace(account.role === 'asisten' ? '/assistant' : '/praktikan');
      setOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Login demo gagal.');
    } finally {
      setBusyUid(null);
    }
  };

  const resetData = async () => {
    if (!confirmAction('Reset semua data demo ke kondisi awal? Perubahan lokal akan hilang.')) return;
    if (currentUid) await signOut();
    resetLocalDatabase();
    router.replace('/');
    setMessage('Data demo sudah di-reset.');
  };

  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Buka panel demo"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
      >
        <Ionicons name="flask-outline" size={16} color={colors.textOnPrimary} />
        <Text style={styles.fabText}>Demo</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={styles.panel}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Mode Demo · tanpa backend</Text>
            <Text style={styles.subtitle}>
              Data disimpan di browser ini (localStorage). Kata sandi semua akun: {DEMO_PASSWORD}
            </Text>
          </View>
          <Pressable accessibilityLabel="Tutup panel demo" onPress={() => setOpen(false)} hitSlop={10}>
            <Ionicons name="close" size={22} color={colors.textSecondary} />
          </Pressable>
        </View>

        <ScrollView style={styles.list} contentContainerStyle={{ gap: spacing.sm }}>
          {DEMO_ACCOUNTS.map((account) => {
            const active = account.uid === currentUid;
            return (
              <Pressable
                key={account.uid}
                disabled={busyUid !== null}
                onPress={() => void loginAs(account)}
                style={({ pressed }) => [
                  styles.account,
                  active && styles.accountActive,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.badge, account.role === 'asisten' ? styles.badgeAsprak : styles.badgePraktikan]}>
                  <Text style={styles.badgeText}>{account.role === 'asisten' ? 'Asprak' : 'Praktikan'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.accountName}>
                    {account.name}
                    {active ? ' · aktif' : ''}
                  </Text>
                  <Text style={styles.accountMeta}>{account.email}</Text>
                  <Text style={styles.accountMeta}>{account.description}</Text>
                </View>
                <Text style={styles.loginText}>{busyUid === account.uid ? '…' : 'Masuk'}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>Simulasi lokasi di laboratorium</Text>
            <Text style={styles.accountMeta}>
              Aktifkan agar presensi lolos validasi jarak dari mana saja. Matikan untuk memakai GPS asli.
            </Text>
          </View>
          <Switch
            value={simulated}
            onValueChange={setLocationSimulated}
            trackColor={{ true: colors.primary, false: colors.neutralBorder }}
          />
        </View>

        <Text style={styles.tip}>
          Tip: buka tab kedua dan masuk dengan akun lain. Kedua tab tersinkron realtime, misalnya
          Asprak membuka sesi lalu Praktikan langsung bisa presensi.
        </Text>

        {message ? <Text style={styles.message}>{message}</Text> : null}

        <Pressable onPress={() => void resetData()} style={({ pressed }) => [styles.reset, pressed && styles.pressed]}>
          <Ionicons name="refresh" size={14} color={colors.danger} />
          <Text style={styles.resetText}>Reset data demo</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 96,
    zIndex: 1000,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryDeep,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabText: { color: colors.textOnPrimary, fontFamily: fonts.bold, fontSize: 13 },
  pressed: { opacity: 0.75 },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    padding: 16,
  },
  panel: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '88%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  header: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  title: { fontFamily: fonts.heading, fontSize: 16, color: colors.primaryDeep },
  subtitle: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  list: { flexGrow: 0, maxHeight: 360 },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  accountActive: { borderColor: colors.primary, backgroundColor: colors.primarySofter },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  badgeAsprak: { backgroundColor: colors.primarySoft },
  badgePraktikan: { backgroundColor: colors.successBg },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, color: colors.text },
  accountName: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
  accountMeta: { fontFamily: fonts.regular, fontSize: 11, color: colors.textSecondary },
  loginText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
  tip: { fontFamily: fonts.regular, fontSize: 11, color: colors.textSecondary },
  message: { fontFamily: fonts.semiBold, fontSize: 12, color: colors.primaryDark },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  resetText: { fontFamily: fonts.bold, fontSize: 12, color: colors.danger },
});
