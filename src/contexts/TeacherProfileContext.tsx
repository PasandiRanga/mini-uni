'use client';

import React, { createContext, useCallback, useContext, useState, ReactNode } from 'react';
import TeacherProfilePanel from '@/components/teacher/TeacherProfilePanel';

interface TeacherProfileContextType {
  /** Open the teacher profile drawer for a teacher's user id. Pass the name to
   *  show it instantly while the full profile loads. */
  openTeacherProfile: (teacherId: string, teacherName?: string) => void;
  closeTeacherProfile: () => void;
}

const TeacherProfileContext = createContext<TeacherProfileContextType | undefined>(undefined);

export const TeacherProfileProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [teacherName, setTeacherName] = useState<string | undefined>(undefined);

  const openTeacherProfile = useCallback((id: string, name?: string) => {
    setTeacherName(name);
    setTeacherId(id);
  }, []);

  const closeTeacherProfile = useCallback(() => setTeacherId(null), []);

  return (
    <TeacherProfileContext.Provider value={{ openTeacherProfile, closeTeacherProfile }}>
      {children}
      <TeacherProfilePanel
        teacherId={teacherId}
        teacherName={teacherName}
        onOpenChange={(open) => { if (!open) setTeacherId(null); }}
      />
    </TeacherProfileContext.Provider>
  );
};

export const useTeacherProfile = (): TeacherProfileContextType => {
  const ctx = useContext(TeacherProfileContext);
  if (!ctx) throw new Error('useTeacherProfile must be used within a TeacherProfileProvider');
  return ctx;
};
