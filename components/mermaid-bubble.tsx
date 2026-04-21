import { View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

type Props = {
  code: string;
};

export function MermaidBubble({ code }: Props) {
  const html = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1">
<script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
<style>
  body { margin:0; padding:8px; background:#fff; display:flex; justify-content:center; }
  .mermaid { font-size:14px; }
</style>
</head>
<body>
<div class="mermaid">
${code}
</div>
<script>mermaid.initialize({startOnLoad:true,theme:'default',securityLevel:'loose'});</script>
</body>
</html>`;

  return (
    <View style={styles.container}>
      <WebView
        source={{ html }}
        style={styles.webview}
        scrollEnabled={true}
        nestedScrollEnabled={true}
        originWhitelist={['*']}
        javaScriptEnabled={true}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: '#E8ECFF',
    overflow: 'hidden',
    marginBottom: 4,
    maxWidth: '90%',
  },
  webview: {
    height: 300,
    backgroundColor: '#FFFFFF',
  },
});
