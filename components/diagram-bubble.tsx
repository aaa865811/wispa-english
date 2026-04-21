import { View, StyleSheet, Dimensions } from 'react-native';
import { WebView } from 'react-native-webview';

type Props = {
  type: 'mermaid' | 'svg';
  code: string;
};

export function DiagramBubble({ type, code }: Props) {
  const screenWidth = Dimensions.get('window').width;
  const width = screenWidth - 48;

  const html = type === 'svg'
    ? `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: white; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
  svg { width: 100%; height: auto; max-width: 100%; }
</style>
</head>
<body>
${code}
</body>
</html>`
    : `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
<style>
  * { margin: 0; padding: 0; }
  body { background: white; padding: 8px; }
</style>
</head>
<body>
<div class="mermaid">${code}</div>
<script>mermaid.initialize({ startOnLoad: true, theme: 'default', securityLevel: 'loose' });</script>
</body>
</html>`;

  return (
    <View style={[styles.container, { width }]}>
      <WebView
        source={{ html }}
        style={styles.webview}
        scrollEnabled={false}
        javaScriptEnabled={true}
        originWhitelist={['*']}
        onError={(e) => console.log('[DiagramBubble] error:', e.nativeEvent)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 280,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'white',
    borderWidth: 0.5,
    borderColor: '#E8ECFF',
    marginVertical: 4,
  },
  webview: {
    flex: 1,
    backgroundColor: 'white',
  },
});
