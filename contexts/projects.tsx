import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ─── Types ───────────────────────────────────────────────

export type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  choices?: string[];
  question?: string | null;
  rawContent?: string;
  isTokorode?: boolean;
  isDiagram?: boolean;
};

export type Project = {
  id: string;
  name: string;
  createdAt: string;
  messages: Message[];
};

type ProjectsData = {
  projects: Project[];
  currentProjectId: string;
};

type ProjectsContextType = {
  projects: Project[];
  currentProject: Project | undefined;
  currentProjectId: string;
  isReady: boolean;
  switchProject: (id: string) => void;
  addProject: (name: string) => string;
  renameProject: (id: string, name: string) => void;
  deleteProject: (id: string) => void;
  updateMessages: (messages: Message[]) => void;
};

const STORAGE_KEY = 'wispa_projects';

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function createDefaultProject(): Project {
  return {
    id: genId(),
    name: '新しい会話',
    createdAt: new Date().toISOString().slice(0, 10),
    messages: [],
  };
}

const ProjectsContext = createContext<ProjectsContextType>({} as any);

export function ProjectsProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<ProjectsData | null>(null);

  // ── Load ────────────────────────────────────────────
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          const parsed: ProjectsData = JSON.parse(raw);
          if (parsed.projects?.length > 0) {
            // Ensure currentProjectId is valid
            const valid = parsed.projects.find((p) => p.id === parsed.currentProjectId);
            if (!valid) parsed.currentProjectId = parsed.projects[0].id;
            setData(parsed);
            return;
          }
        } catch { /* ignore */ }
      }
      // Migrate old single-conversation data
      AsyncStorage.getItem('wispa_chat_messages').then((oldMsgs) => {
        const defaultProject = createDefaultProject();
        if (oldMsgs) {
          try {
            const msgs = JSON.parse(oldMsgs);
            if (Array.isArray(msgs) && msgs.length > 0) {
              defaultProject.messages = msgs;
              defaultProject.name = '以前の会話';
            }
          } catch { /* ignore */ }
        }
        setData({ projects: [defaultProject], currentProjectId: defaultProject.id });
      });
    });
  }, []);

  // ── Save ────────────────────────────────────────────
  const persist = useCallback((d: ProjectsData) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(d)).catch(() => {});
  }, []);

  // ── Actions ─────────────────────────────────────────
  const switchProject = useCallback((id: string) => {
    setData((prev) => {
      if (!prev) return prev;
      const next = { ...prev, currentProjectId: id };
      persist(next);
      return next;
    });
  }, [persist]);

  const addProject = useCallback((name: string): string => {
    const p = { ...createDefaultProject(), name };
    setData((prev) => {
      if (!prev) return prev;
      const next = {
        projects: [p, ...prev.projects],
        currentProjectId: p.id,
      };
      persist(next);
      return next;
    });
    return p.id;
  }, [persist]);

  const renameProject = useCallback((id: string, name: string) => {
    setData((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        projects: prev.projects.map((p) => (p.id === id ? { ...p, name } : p)),
      };
      persist(next);
      return next;
    });
  }, [persist]);

  const deleteProject = useCallback((id: string) => {
    setData((prev) => {
      if (!prev) return prev;
      let projects = prev.projects.filter((p) => p.id !== id);
      if (projects.length === 0) projects = [createDefaultProject()];
      const currentProjectId =
        prev.currentProjectId === id ? projects[0].id : prev.currentProjectId;
      const next = { projects, currentProjectId };
      persist(next);
      return next;
    });
  }, [persist]);

  const updateMessages = useCallback((messages: Message[]) => {
    setData((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === prev.currentProjectId ? { ...p, messages } : p,
        ),
      };
      persist(next);
      return next;
    });
  }, [persist]);

  const currentProject = data?.projects.find((p) => p.id === data.currentProjectId);

  return (
    <ProjectsContext.Provider
      value={{
        projects: data?.projects ?? [],
        currentProject,
        currentProjectId: data?.currentProjectId ?? '',
        isReady: data !== null,
        switchProject,
        addProject,
        renameProject,
        deleteProject,
        updateMessages,
      }}
    >
      {children}
    </ProjectsContext.Provider>
  );
}

export const useProjects = () => useContext(ProjectsContext);
