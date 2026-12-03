import { Suspense } from "react";

import { LibraryPage } from "@/components/library/library-page";
import { Skeleton } from "@/components/ui/skeleton";

function LibraryFallback() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-64 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export default function LibraryRoute() {
  return (
    <Suspense fallback={<LibraryFallback />}>
      <LibraryPage />
    </Suspense>
  );
}
