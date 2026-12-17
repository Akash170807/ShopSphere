import { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductImageProps {
  src?: string;
  alt: string;
  categoryName?: string;
  className?: string;
}

export function ProductImage({
  src,
  alt,
  categoryName,
  className = 'w-full h-full object-cover',
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 select-none ${className}`}
      >
        <Package className="w-6 h-6 mb-1 opacity-70" />
        <span className="text-[11px] font-medium px-2 text-center truncate max-w-full">
          {categoryName || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
