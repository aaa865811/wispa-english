import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Modal,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import { useEffect, useRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useProjects } from '@/contexts/projects';

const SCREEN_WIDTH = Dimensions.get('window').width;
const MENU_WIDTH = SCREEN_WIDTH * 0.78;

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function SideMenu({ visible, onClose }: Props) {
  const { projects, currentProjectId, switchProject, addProject, renameProject, deleteProject } =
    useProjects();
  const slideAnim = useRef(new Animated.Value(-MENU_WIDTH)).current;

  useEffect(() => {
    Animated.timing(slideAnim, {
      toValue: visible ? 0 : -MENU_WIDTH,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [visible, slideAnim]);

  const handleAdd = () => {
    Alert.prompt
      ? Alert.prompt('新しい会話', '会話名を入力', (name) => {
          if (name?.trim()) { addProject(name.trim()); onClose(); }
        })
      : (() => { addProject('新しい会話'); onClose(); })();
  };

  const handleRename = (id: string, currentName: string) => {
    Alert.prompt
      ? Alert.prompt('名前変更', '', (name) => {
          if (name?.trim()) renameProject(id, name.trim());
        }, 'plain-text', currentName)
      : renameProject(id, currentName + ' (編集)');
  };

  const handleDelete = (id: string, name: string) => {
    Alert.alert('削除', `「${name}」を削除しますか？`, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除', style: 'destructive', onPress: () => deleteProject(id) },
    ]);
  };

  const handleSelect = (id: string) => {
    switchProject(id);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <TouchableOpacity style={st.backdrop} activeOpacity={1} onPress={onClose} />

      <Animated.View style={[st.menu, { transform: [{ translateX: slideAnim }] }]}>
        {/* Header — blue */}
        <View style={st.header}>
          <View style={st.logoRow}>
            <Text style={st.logoW}>W</Text>
            <Text style={st.logoIspa}>ispa</Text>
          </View>
          <TouchableOpacity style={st.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={18} color="rgba(255,255,255,0.8)" />
          </TouchableOpacity>
        </View>

        {/* Section label */}
        <Text style={st.sectionLabel}>会話履歴</Text>

        {/* Project list */}
        <ScrollView style={st.list} contentContainerStyle={st.listContent}>
          {projects.map((p) => {
            const active = p.id === currentProjectId;
            const turns = p.messages.length > 0 ? Math.ceil(p.messages.length / 2) : 0;
            return (
              <TouchableOpacity
                key={p.id}
                style={[st.card, active ? st.cardActive : st.cardInactive]}
                onPress={() => handleSelect(p.id)}
                onLongPress={() => handleRename(p.id, p.name)}
                activeOpacity={0.7}
              >
                <View style={st.cardInfo}>
                  <Text style={active ? st.cardTitleActive : st.cardTitle} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={st.cardMeta}>
                    {turns > 0 ? `今日 · ${turns}ターン` : '新規'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => handleDelete(p.id, p.name)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="trash-outline" size={14} color="#CBD5E1" />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* New conversation button */}
        <TouchableOpacity style={st.addBtn} onPress={handleAdd} activeOpacity={0.7}>
          <Ionicons name="add" size={16} color="#94A3B8" />
          <Text style={st.addBtnText}>新しい会話</Text>
        </TouchableOpacity>
      </Animated.View>
    </Modal>
  );
}

const st = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  menu: {
    position: 'absolute',
    left: 0, top: 0, bottom: 0,
    width: MENU_WIDTH,
    backgroundColor: '#FFFFFF',
    borderRightWidth: 0.5,
    borderRightColor: '#E8ECFF',
    // Shadow on the right edge
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 8,
  },

  // Header
  header: {
    backgroundColor: '#1A3EBF',
    paddingTop: Platform.OS === 'android' ? 40 : 56,
    paddingBottom: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  logoW: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    letterSpacing: -2,
  },
  logoIspa: {
    fontSize: 16,
    fontWeight: '300',
    color: '#FFFFFF',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    letterSpacing: 1,
  },
  closeBtn: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 6,
    padding: 5,
  },

  // Section
  sectionLabel: {
    fontSize: 9,
    color: '#94A3B8',
    letterSpacing: 2,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    textTransform: 'uppercase',
  },

  // List
  list: { flex: 1 },
  listContent: { paddingHorizontal: 10, gap: 4, paddingTop: 4 },

  // Cards
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cardActive: {
    backgroundColor: '#EEF1FF',
    borderLeftWidth: 3,
    borderLeftColor: '#1A3EBF',
  },
  cardInactive: {
    backgroundColor: '#F8FAFF',
  },
  cardInfo: { flex: 1 },
  cardTitleActive: {
    color: '#1A2566',
    fontSize: 13,
    fontWeight: '600',
  },
  cardTitle: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '500',
  },
  cardMeta: {
    color: '#94A3B8',
    fontSize: 10,
    marginTop: 2,
  },

  // Add button
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    borderRadius: 10,
    marginHorizontal: 14,
    marginBottom: Platform.OS === 'ios' ? 36 : 20,
    marginTop: 10,
    paddingVertical: 10,
    backgroundColor: 'transparent',
  },
  addBtnText: {
    color: '#94A3B8',
    fontSize: 12,
  },
});
