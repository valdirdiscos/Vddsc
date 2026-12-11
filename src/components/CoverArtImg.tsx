import React, { useEffect, useState } from 'react';

interface CoverArtImgProps {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
  fallback: React.ReactNode;
}

export const CoverArtImg: React.FC<CoverArtImgProps> = ({
  src,
  alt,
  className,
  loading = 'lazy',
  decoding = 'async',
  referrerPolicy = 'no-referrer',
  fallback,
}) => {
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [cleanSrc]);

  if (!cleanSrc || hasError) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      className={className}
      loading={loading}
      decoding={decoding}
      referrerPolicy={referrerPolicy}
      onError={() => setHasError(true)}
    />
  );
};
