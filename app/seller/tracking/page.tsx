"use client";
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function SellerTrackingRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/seller/attendance');
  }, [router]);

  return null;
}
