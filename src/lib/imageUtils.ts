/**
 * Client-side image compression for iPhone camera & photo-library uploads.
 * Resizes large photos to a crisp max dimension (default 1600px) and outputs JPEG
 * so uploads stay fast over cellular while preserving fabric texture and labels.
 */
export async function prepareUploadImage(
  file: File,
  maxDimension = 1600,
  quality = 0.88,
): Promise<{ blob: Blob; contentType: string; ext: string }> {
  // If browser cannot decode (e.g. unsupported HEIC on some desktop browsers), upload raw
  try {
    const dataUrl = await readFileAsDataUrl(file);
    const img = await loadImage(dataUrl);

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Image compression failed"))),
        "image/jpeg",
        quality,
      );
    });

    return { blob, contentType: "image/jpeg", ext: "jpg" };
  } catch {
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    return {
      blob: file,
      contentType: file.type || "image/jpeg",
      ext: ["jpg", "jpeg", "png", "webp", "heic", "heif"].includes(ext) ? ext : "jpg",
    };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image"));
    img.src = src;
  });
}

export async function shareOrDownloadImage(url: string, filename: string): Promise<void> {
  const res = await fetch(url);
  const blob = await res.blob();
  const file = new File([blob], filename, { type: blob.type || "image/jpeg" });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: filename,
      });
      return;
    } catch {
      // User cancelled share sheet; do not force fallback download
      return;
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
