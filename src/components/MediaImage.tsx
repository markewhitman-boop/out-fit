import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { getSignedMediaUrl } from "../lib/supabase";

interface MediaImageProps {
  path: string | null | undefined;
  alt: string;
  className?: string;
  fallbackText?: string;
}

export function MediaImage({ path, alt, className = "", fallbackText }: MediaImageProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));

  useEffect(() => {
    let active = true;
    if (!path) {
      setUrl(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    getSignedMediaUrl(path).then((signed) => {
      if (!active) return;
      setUrl(signed);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [path]);

  if (loading) {
    return (
      <div
        className={`animate-pulse bg-[#EFEAE2] ${className}`}
        aria-label={`Loading ${alt}`}
      />
    );
  }

  if (!url) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F3EFE8] text-[#8C8378] ${className}`}
      >
        <ImageOff className="h-6 w-6 opacity-60" />
        {fallbackText && <span className="mt-1 text-xs">{fallbackText}</span>}
      </div>
    );
  }

  return <img src={url} alt={alt} className={className} loading="lazy" />;
}
