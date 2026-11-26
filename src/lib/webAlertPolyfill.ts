import { Alert, Platform, type AlertButton } from 'react-native';

/**
 * react-native-web mengimplementasikan `Alert.alert` sebagai no-op, sehingga
 * dialog konfirmasi (mis. setujui/tolak izin) tidak pernah muncul dan aksinya
 * tidak pernah dijalankan di web. Polyfill ini memetakan ke dialog browser.
 */
if (Platform.OS === 'web' && typeof globalThis.confirm === 'function') {
  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const actions = buttons ?? [];
    const cancel = actions.find((button) => button.style === 'cancel');
    const choices = actions.filter((button) => button !== cancel);

    if (choices.length === 0 || (choices.length === 1 && !cancel)) {
      globalThis.alert(text);
      (choices[0] ?? cancel)?.onPress?.();
      return;
    }

    // Satu aksi utama (tombol non-cancel terakhir) vs batal.
    const primary = choices[choices.length - 1];
    if (globalThis.confirm(`${text}\n\nOK = ${primary.text ?? 'Lanjut'}`)) primary.onPress?.();
    else cancel?.onPress?.();
  };
}
