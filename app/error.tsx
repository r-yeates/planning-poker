'use client';

import { useEffect } from 'react';
import Link from 'next/link';

/** Shown in place of a page that crashed while rendering. */
export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error('Page crashed:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div role="alert" className="panel w-full max-w-sm p-8 text-center">
        <h1 className="mb-1 text-2xl font-bold text-ink">Something went wrong</h1>
        <p className="text-sm text-muted">Reload the page to try again. If you were in a room, you are still in it.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button onClick={() => window.location.reload()} className="btn btn-primary focus-ring">Reload</button>
          <Link href="/" className="btn btn-outline focus-ring">Back to home</Link>
        </div>
      </div>
    </div>
  );
}
