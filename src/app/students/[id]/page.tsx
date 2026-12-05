'use client';

import StudentProfile from '@/views/StudentProfile';
import { useParams } from 'next/navigation';

export default function StudentProfilePage() {
    const params = useParams();
    if (!params) return null;
    return <StudentProfile id={params.id as string} />;
}
