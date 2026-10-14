import { useCallback, useRef, useState } from "react";
import { ImagePlus, LoaderCircle, RefreshCw, Sparkles, Wand2, X } from "lucide-react";
import { downscaleImageBlob, blobToBase64 } from "../lib/imageUtils";

export interface AngleShot {
  label: string;
  dataUrl: string;
}

interface Props {
  /** Send the reference photo + the rendered angle shots to AI Chat for a verify/correct pass. */
  onUseInChat?: (text: string, images: { base64: string; mimeType: string; label: string }[], previewUrls: string[]) => void;
  /** Generate a first-pass model from the photo, then return real renders of it from 6 angles.
   *  `name` is the user-typed object label (e.g. "spur gear") — passed through so the backend
   *  can match it against the local reference-folder library, and may be empty. */
  onGenerateAndCapture: (image: { base64: string; mimeType: string }, name: string, signal?: AbortSignal) => Promise<AngleShot[]>;
  /** Generate a reference photo from a text description via an AI image model, so it can be
   *  fed into the same photo-to-3D pipeline as an upload. Undefined hides the "Generate Image" mode. */
  onGenerateImage?: (name: string, signal?: AbortSignal) => Promise<{ base64: string; mimeType: string }>;
}

/** "data:image/png;base64,AAAA..." -> { base64: "AAAA...", mimeType: "image/png" } */
function splitDataUrl(dataUrl: string): { base64: string; mimeType: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) return { base64: "", mimeType: "image/png" };
  return { mimeType: match[1]!, base64: match[2]! };
}

export function ImageAnglesPanel({ onUseInChat, onGenerateAndCapture, onGenerateImage }: Props) {
  const [mode, setMode] = useState<"upload" | "generate">("upload");
  const [name, setName] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageData, setImageData] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [shots, setShots] = useState<AngleShot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Generating model and rendering 6 angles…");
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Model generation + 6-angle capture — shared by both the upload and the
  // generate-image mode once a photo (real or AI-generated) is in hand.
  const runGenerate = useCallback(async (base64: string, mimeType: string, signal: AbortSignal) => {
    setBusyLabel("Generating model and rendering 6 angles…");
    const result = await onGenerateAndCapture({ base64, mimeType }, name.trim(), signal);
    if (result.length === 0) throw new Error("Model rendered but the 6-angle capture returned nothing.");
    setShots(result);
  }, [onGenerateAndCapture, name]);

  const onCancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const onFilePicked = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setShots(null);
    try {
      // Downscale before upload — a full-resolution phone photo is prone to a
      // raw connection failure ("fetch failed") on the heavier generation call.
      const downscaled = await downscaleImageBlob(file);
      const objectUrl = URL.createObjectURL(downscaled);
      setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return objectUrl; });
      const base64 = await blobToBase64(downscaled);
      setImageData({ base64, mimeType: downscaled.type, name: file.name });
      await runGenerate(base64, downscaled.type, controller.signal);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return null; });
        setImageData(null);
      } else {
        setError((e as Error).message);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }, [runGenerate]);

  const onGenerateImageClick = useCallback(async () => {
    if (!onGenerateImage) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setBusyLabel("Generating reference image…");
    setError(null);
    setShots(null);
    try {
      const img = await onGenerateImage(name.trim(), controller.signal);
      setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return `data:${img.mimeType};base64,${img.base64}`; });
      setImageData({ base64: img.base64, mimeType: img.mimeType, name: name.trim() || "generated reference" });
      await runGenerate(img.base64, img.mimeType, controller.signal);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return null; });
        setImageData(null);
      } else {
        setError((e as Error).message);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }, [onGenerateImage, name, runGenerate]);

  const onInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void onFilePicked(file);
    e.target.value = "";
  }, [onFilePicked]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) void onFilePicked(file);
  }, [onFilePicked]);

  const handleUseInChat = useCallback(() => {
    if (!shots || !imageData || !previewUrl || !onUseInChat) return;
    const prompt =
`You are an expert 3D reconstruction and multi-view geometry system.

The uploaded images are multiple real photographs (or accurately generated multi-view images) of the SAME physical object captured from different viewpoints.

Every image represents the same object.

Do NOT treat the images as different objects.

Do NOT regenerate individual views independently.

Your task is to combine all provided images into ONE geometrically accurate and internally consistent 3D representation.

==================================================================
GROUND TRUTH
==================================================================

ALL uploaded images are equally important.

Every visible feature appearing in any image belongs to the same object unless another image clearly disproves it.

Use all images simultaneously.

Never prioritize one image while ignoring the others.

If two images overlap, they must describe identical geometry.

==================================================================
PRIMARY OBJECTIVE
==================================================================

Reconstruct one single object whose geometry satisfies every provided viewpoint simultaneously.

The reconstructed object must be consistent with every uploaded image.

Every feature visible in one image must appear in the correct position when viewed from all other images.

==================================================================
MULTI-VIEW FUSION
==================================================================

Merge all viewpoints into one unified object.

Do not average geometry.

Do not duplicate geometry.

Do not create multiple versions of the same feature.

Do not create disconnected parts.

Do not create floating geometry.

Align all visible features using their geometric relationships across images.

Preserve all mutually consistent observations.

==================================================================
GEOMETRY PRESERVATION
==================================================================

Preserve exactly:

• Overall dimensions
• Overall proportions
• Shape
• Surface topology
• Thickness
• Curvature
• Wall thickness
• Hole diameter
• Hole depth (when observable)
• Slot geometry
• Grooves
• Bosses
• Mounting features
• Chamfers
• Fillets
• Threads (if visible)
• Logos
• Labels
• Engravings
• Surface defects
• Scratches
• Manufacturing marks
• Every visible detail

Never redesign the object.

Never simplify the object.

Never smooth geometry.

Never exaggerate details.

Never remove observed features.

Never invent decorative features.

==================================================================
FEATURE MATCHING
==================================================================

Before reconstructing, compare every image against every other image.

Verify:

1. Part count

Every visible component must exist exactly once.

2. Feature count

Count holes.

Count ribs.

Count spokes.

Count teeth.

Count grooves.

Count mounting points.

Do not estimate.

Count explicitly whenever visible.

3. Feature position

Every feature must occupy one consistent location in 3D.

No mirrored placement.

No duplicated placement.

No shifted placement.

4. Proportions

Maintain identical relative dimensions across every view.

5. Surface continuity

Connect surfaces only when supported by multiple images.

Avoid impossible intersections.

6. Symmetry

Infer symmetry only when supported by multiple viewpoints.

Do not assume symmetry unless justified.

==================================================================
CONFLICT RESOLUTION
==================================================================

If two images appear inconsistent:

First check whether the difference is caused by:

• Perspective

• Lens distortion

• Lighting

• Reflection

• Partial occlusion

Do not change geometry unless multiple images support the change.

When uncertainty remains:

Choose the simplest geometry satisfying every available observation.

Never hallucinate unsupported geometry.

==================================================================
HIDDEN SURFACES
==================================================================

Do not invent unseen regions.

Infer hidden geometry only when:

• supported by multiple views

• implied by symmetry

• implied by manufacturing logic

If hidden geometry cannot be determined confidently, leave it minimal and physically plausible.

==================================================================
SELF VERIFICATION
==================================================================

Before producing the final model, verify:

□ Every uploaded image matches the reconstructed geometry.

□ Every visible feature exists.

□ No extra feature has been added.

□ No visible feature has disappeared.

□ Hole count matches.

□ Slot count matches.

□ Rib count matches.

□ Mounting features match.

□ Dimensions remain consistent.

□ Surface transitions remain continuous.

□ Materials remain consistent.

□ Texture placement remains consistent.

□ Logos remain correctly positioned.

□ Labels remain correctly positioned.

□ No duplicated geometry exists.

□ No floating geometry exists.

□ No self-intersections exist.

□ No impossible geometry exists.

==================================================================
NEGATIVE CONSTRAINTS
==================================================================

Never produce:

• Hallucinated geometry

• Missing parts

• Extra parts

• Duplicate parts

• Incorrect symmetry

• Incorrect scale

• Incorrect proportions

• Warped surfaces

• Deformed geometry

• Floating components

• Self-intersections

• Inconsistent topology

• Different materials

• Different textures

• Different colors

• Artificial embellishments

• Decorative modifications

• Stylization

• Cartoon appearance

• Artistic interpretation

==================================================================
FINAL OBJECTIVE
==================================================================

Produce ONE unified 3D object that simultaneously satisfies every uploaded image.

The resulting geometry should appear exactly as if all uploaded images were captured by calibrated cameras observing the same real object.

Prioritize geometric accuracy, feature consistency, and physical correctness over visual aesthetics.

If any feature cannot be reconstructed confidently, preserve only the geometry directly supported by the uploaded images and clearly identify the uncertain regions instead of hallucinating details.`;
    const images = [
      { base64: imageData.base64, mimeType: imageData.mimeType, label: "reference photo" },
      ...shots.map((s) => {
        const { base64, mimeType } = splitDataUrl(s.dataUrl);
        return { base64, mimeType, label: `rendered ${s.label.toLowerCase()} view` };
      }),
    ];
    const previewUrls = [previewUrl, ...shots.map((s) => s.dataUrl)];
    onUseInChat(prompt, images, previewUrls);
  }, [shots, imageData, previewUrl, onUseInChat]);

  return (
    <div className="angles-panel">
      {onGenerateImage && (
        <div className="angles-mode-toggle">
          <button
            className={`btn angles-mode-btn${mode === "upload" ? " active" : ""}`}
            disabled={busy}
            onClick={() => setMode("upload")}
          >
            <ImagePlus size={12} /> Upload Photo
          </button>
          <button
            className={`btn angles-mode-btn${mode === "generate" ? " active" : ""}`}
            disabled={busy}
            onClick={() => setMode("generate")}
          >
            <Wand2 size={12} /> Generate Image
          </button>
        </div>
      )}

      <input
        type="text"
        className="angles-name-input"
        placeholder="What is this object? (e.g. spur gear, ball bearing) — checked against the reference library"
        value={name}
        disabled={busy}
        onChange={(e) => setName(e.target.value)}
      />

      {mode === "upload" ? (
        <div
          className="angles-dropzone"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
        >
          {previewUrl ? (
            <img src={previewUrl} alt="Reference" className="angles-preview" />
          ) : (
            <>
              <ImagePlus size={22} />
              <p>Click or drop a photo</p>
              <p className="angles-dropzone-sub">Generates a model, then renders it from 6 real angles</p>
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="angles-file-input"
            onChange={onInputChange}
          />
        </div>
      ) : (
        <div className="angles-dropzone angles-generate-zone">
          {previewUrl ? (
            <img src={previewUrl} alt="AI-generated reference" className="angles-preview" />
          ) : (
            <>
              <Wand2 size={22} />
              <p>Describe the object above, then generate a reference photo</p>
            </>
          )}
        </div>
      )}

      {mode === "generate" && !busy && !shots && (
        <button className="btn angles-generate-btn" disabled={!name.trim()} onClick={onGenerateImageClick}>
          <Wand2 size={12} /> Generate Image
        </button>
      )}

      {mode === "upload" && previewUrl && (
        <button className="btn angles-reanalyze" disabled={busy} onClick={() => fileRef.current?.click()}>
          <RefreshCw size={12} /> Choose a different photo
        </button>
      )}

      {busy && (
        <div className="angles-status">
          <LoaderCircle size={14} className="spin" /> {busyLabel}
          <button className="btn angles-cancel" onClick={onCancel}>
            <X size={12} /> Cancel
          </button>
        </div>
      )}

      {error && <div className="angles-error">⚠ {error}</div>}

      {shots && !busy && (
        <>
          <p className="angles-overall">Real renders of the generated model — not AI-invented, so these are exactly what was built.</p>
          <div className="angles-grid angles-grid-shots">
            {shots.map((shot) => (
              <div key={shot.label} className="angles-card angles-shot-card">
                <div className="angles-card-label">{shot.label}</div>
                <img src={shot.dataUrl} alt={shot.label} className="angles-shot-img" />
              </div>
            ))}
          </div>
          {onUseInChat && (
            <button className="btn angles-use-btn" onClick={handleUseInChat}>
              <Sparkles size={12} /> Use in AI Chat
            </button>
          )}
        </>
      )}
    </div>
  );
}
