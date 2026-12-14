"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, LoaderCircle, Trash2, X } from "lucide-react";
import { saveExerciseSetupPhotoAction } from "@/actions/workouts";
import { PhotoLightbox } from "@/components/photo-lightbox";

function compressImage(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 1200;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function ExerciseSetupPhoto({
  workoutId,
  exerciseId,
  exerciseName,
  photo,
  onChange,
}: {
  workoutId: number;
  exerciseId: number;
  exerciseName: string;
  photo: string | null;
  onChange: (photo: string | null) => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState(false);
  const [preview, setPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function stopLive() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setLive(false);
  }

  useEffect(() => () => stopLive(), []);
  useEffect(() => {
    if (!live || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    void videoRef.current.play().catch(() => {});
  }, [live]);

  function close() {
    stopLive();
    setOpen(false);
    setError(null);
  }

  async function persist(next: string | null) {
    setPending(true);
    setError(null);
    try {
      const result = await saveExerciseSetupPhotoAction(workoutId, exerciseId, next);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      onChange(result.photo);
      stopLive();
    } catch {
      setError("Nie udało się zapisać zdjęcia.");
    } finally {
      setPending(false);
    }
  }

  async function fromBlob(file: Blob | null) {
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      const data = await compressImage(file);
      await persist(data);
    } catch {
      setError("Nie udało się odczytać zdjęcia.");
      setPending(false);
    }
  }

  async function startCamera() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setLive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      cameraRef.current?.click();
    }
  }

  function snap() {
    const video = videoRef.current;
    if (!video || video.videoWidth < 2) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    canvas.toBlob((blob) => void fromBlob(blob), "image/jpeg", 0.9);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl ring-1 transition ${
          photo
            ? "bg-black/40 ring-lime-400/40 hover:ring-lime-300"
            : "bg-white/[.04] text-slate-400 ring-white/10 hover:text-white"
        }`}
        aria-label={photo ? "Pokaż ustawienie sprzętu" : "Dodaj zdjęcie ustawienia sprzętu"}
        title={photo ? "Ustawienie sprzętu" : "Zrób zdjęcie ustawienia"}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" className="size-10 object-cover" />
        ) : (
          <Camera size={18} />
        )}
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[70] grid place-items-end bg-black/70 p-3 sm:place-items-center"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-label="Ustawienie sprzętu"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111820] p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Ustawienie sprzętu</p>
                <h3 className="font-extrabold text-white">{exerciseName}</h3>
                <p className="mt-1 text-xs text-slate-500">Zdjęcie zostaje przy ćwiczeniu — zobaczysz je przy następnym treningu.</p>
              </div>
              <button type="button" onClick={close} className="grid size-9 place-items-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Zamknij">
                <X size={18} />
              </button>
            </div>

            {live ? (
              <div className="space-y-3">
                <video ref={videoRef} autoPlay playsInline muted className="aspect-[3/4] w-full rounded-xl bg-black object-cover" />
                <div className="flex gap-2">
                  <button type="button" className="button-primary flex-1" onClick={snap} disabled={pending}>
                    {pending ? <LoaderCircle className="animate-spin" size={16} /> : <Camera size={16} />} Zrób zdjęcie
                  </button>
                  <button type="button" className="button-secondary" onClick={stopLive} disabled={pending}>
                    Anuluj
                  </button>
                </div>
              </div>
            ) : photo ? (
              <button type="button" className="mb-4 block w-full overflow-hidden rounded-xl border border-white/[.08]" onClick={() => setPreview(true)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo} alt={`Ustawienie: ${exerciseName}`} className="max-h-72 w-full object-contain bg-black/30" />
              </button>
            ) : (
              <p className="mb-4 rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-500">
                Brak zdjęcia ustawienia. Zrób je aparatem — pin, siedzisko, uchwyty.
              </p>
            )}

            {error ? <p className="mb-3 text-sm text-rose-300">{error}</p> : null}

            {!live ? (
              <div className="flex flex-col gap-2">
                <button type="button" className="button-primary justify-center" onClick={() => void startCamera()} disabled={pending}>
                  {pending ? <LoaderCircle className="animate-spin" size={16} /> : <Camera size={16} />} Zrób zdjęcie
                </button>
                <button type="button" className="button-secondary justify-center" onClick={() => galleryRef.current?.click()} disabled={pending}>
                  <ImagePlus size={16} /> Z galerii
                </button>
                {photo ? (
                  <button
                    type="button"
                    className="inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/10"
                    onClick={() => void persist(null)}
                    disabled={pending}
                  >
                    <Trash2 size={14} /> Usuń zdjęcie
                  </button>
                ) : null}
              </div>
            ) : null}

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(event) => {
                void fromBlob(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                void fromBlob(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
          </div>
        </div>
      ) : null}

      {preview && photo ? (
        <PhotoLightbox src={photo} note={`Ustawienie: ${exerciseName}`} alt={`Ustawienie sprzętu: ${exerciseName}`} onClose={() => setPreview(false)} />
      ) : null}
    </>
  );
}
