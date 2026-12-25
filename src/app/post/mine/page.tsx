'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

/** Old link: "My posts" now lives in each dashboard's Posts tab. */
export default function MyPostsPage() {
    const { user, isLoading } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (isLoading) return;
        if (!user) router.replace('/auth');
        else router.replace(user.role === 'TEACHER' ? '/teacher/dashboard?tab=posts' : '/student/dashboard?tab=posts');
    }, [user, isLoading, router]);

    return null;
}
