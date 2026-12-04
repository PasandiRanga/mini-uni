'use client';
import React from 'react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import Footer from '@/components/layout/Footer';
import MyPostsList from '@/components/post/MyPostsList';

const MyPosts: React.FC = () => {
  return (
    <div className="min-h-screen bg-background">
      <DashboardLayout>
        <main className="container mx-auto p-6">
          <MyPostsList />
        </main>
      </DashboardLayout>
      <Footer />
    </div>
  );
};

export default MyPosts;
