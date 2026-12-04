'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useCreatePostModal } from '@/contexts/CreatePostModalContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import Footer from '@/components/layout/Footer';
import { useToast } from '@/hooks/use-toast';
import { applyPostChange, emitPostChanged, onPostChanged } from '@/lib/postEvents';

// A post can be edited or deleted only while at least one time is still ahead.
// Once every slot has started the class is in the past and locked (bookings,
// payments and settlements stay on record). Mirrors the server CLASS_IN_PAST
// guard and the teacher dashboard. A post with no slots yet stays editable.
const canEditPost = (p: any) =>
  !(p.timeSlots?.length) || p.timeSlots.some((s: any) => new Date(s.startTime).getTime() > Date.now());

const MyPosts: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { openCreatePost } = useCreatePostModal();
  const [posts, setPosts] = useState<any[]>([]);
  const { toast } = useToast();

  useEffect(() => {
    if (!isAuthenticated) return;
    const load = async () => {
      try {
        const res = await fetch(`/api/posts/mine`);
        if (res.ok) setPosts(await res.json());
      } catch (e) { console.error(e); }
    };
    load();
    // Apply create/edit/delete instantly instead of refetching.
    return onPostChanged((c) => setPosts((prev) => applyPostChange(prev, c)));
  }, [isAuthenticated]);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this post?')) return;
    const prev = posts;
    setPosts(p => p.filter(x => x.id !== id)); // optimistic
    try {
      const res = await fetch(`/api/posts/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      emitPostChanged({ action: 'deleted', id });
      toast({ title: 'Deleted', description: 'Post removed' });
    } catch (e) {
      setPosts(prev); // rollback
      toast({ title: 'Error', description: (e as Error).message || 'Failed' });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <DashboardLayout>
        <main className="container mx-auto p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="type-title">My <span className="font-serif font-semibold">posts</span></h2>
            <Button onClick={() => openCreatePost()}>Create Post</Button>
          </div>
          <div className="space-y-4">
            {posts.length === 0 && <div className="bg-card p-4 rounded">You have no posts yet.</div>}
            {posts.map(p => (
              <div key={p.id} className="bg-card p-4 rounded flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-medium">{p.title}</h3>
                    <Badge className="text-sm">{p.type === 'STUDENT_REQUEST' ? 'Looking for a Teacher' : 'Offering a Class'}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{p.subject} {p.grade ? `• ${p.grade}` : ''}</p>
                  <p className="mt-2 text-sm">{p.description?.slice(0, 200)}</p>
                </div>
                <div className="flex flex-col gap-2">
                  {canEditPost(p) ? (
                    <>
                      <Button variant="ghost" onClick={() => openCreatePost(p.id, p)}>Edit</Button>
                      <Button variant="destructive" onClick={() => handleDelete(p.id)}>Delete</Button>
                    </>
                  ) : (
                    <>
                      <Badge variant="outline" className="text-xs">Past</Badge>
                      <Button variant="outline" onClick={() => openCreatePost(null, p)}>Run again</Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </main>
      </DashboardLayout>
      <Footer />
    </div>
  );
};

export default MyPosts;
